import { NextRequest, NextResponse } from 'next/server';
import {
  CLAIM_COLUMNS,
  claimsAccess,
  claimsFailure,
  insurerFor,
  isUuid,
  parseInsurerChoice,
  parseSentDate,
  shareInput,
  toClaims,
} from '@/lib/clinic/claims';
import { patientSide, shareLimits } from '@triaji/shared/lib/billing/insurance-claim';

export const dynamic = 'force-dynamic';

const PAGE = 1000;
const MAX_CLAIMS = 5000;

/** GET /api/admin/invoices/claims — every invoice of this clinic with an insurance share. */
export async function GET(request: NextRequest) {
  const access = await claimsAccess(request);
  if (access instanceof NextResponse) return access;
  const { supabase, tenantId } = access;
  try {
    const rows: Record<string, unknown>[] = [];
    for (let from = 0; from < MAX_CLAIMS; from += PAGE) {
      const { data, error } = await supabase
        .from('clinic_invoices')
        .select(CLAIM_COLUMNS)
        .eq('tenant_id', tenantId)
        .gt('insurance_covered', 0)
        .in('status', ['issued', 'paid'])
        .order('invoice_date', { ascending: false })
        .order('id', { ascending: true })
        .range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      rows.push(...((data ?? []) as Record<string, unknown>[]));
      if ((data ?? []).length < PAGE) break;
    }
    return NextResponse.json({ claims: await toClaims(supabase, rows) });
  } catch (err) {
    return claimsFailure('list', err);
  }
}

/**
 * POST /api/admin/invoices/claims — make (or change) the claim on one invoice.
 * { invoice_id, covered_egp, insurer: { name, provider_code? }, claim_ref?, submitted_on? }
 *
 * The share moves from the patient to the insurer. It can't touch money the
 * patient already paid, nor go below what the insurer already paid or rejected.
 */
export async function POST(request: NextRequest) {
  const access = await claimsAccess(request);
  if (access instanceof NextResponse) return access;
  const { supabase, tenantId } = access;
  const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    if (!isUuid(body.invoice_id)) return bad('اختار الفاتورة.');
    const choice = parseInsurerChoice(body.insurer);
    if (!choice) return bad('اختار شركة التأمين.');
    const sent = parseSentDate(body.submitted_on);
    if (sent === undefined) return bad('تاريخ الإرسال غير صحيح.');
    const covered = Math.round(Number(body.covered_egp) * 100) / 100;
    if (!Number.isFinite(covered) || covered <= 0) return bad('اكتب المبلغ اللي على شركة التأمين.');

    const { data: row, error } = await supabase
      .from('clinic_invoices')
      .select(CLAIM_COLUMNS)
      .eq('id', body.invoice_id)
      .eq('tenant_id', tenantId)
      .in('status', ['issued', 'paid'])
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) return bad('الفاتورة دي مش موجودة أو ملغية.', 404);
    const invoice = (await toClaims(supabase, [row as Record<string, unknown>]))[0]!;

    const limits = shareLimits(shareInput(invoice));
    if (covered > limits.max) return bad(`أقصى مبلغ ممكن على التأمين ${limits.max} ج.م (الباقي بعد اللي المريض دفعه).`);
    if (covered < limits.min) return bad(`شركة التأمين سددت أو رفضت ${limits.min} ج.م — المبلغ ما ينفعش يقل عن كده.`);

    const insurer = await insurerFor(supabase, invoice.doctor_id, choice);
    if ('error' in insurer) return bad(insurer.error);
    if (invoice.paid > 0 && insurer.id !== invoice.insurer_id) {
      return bad('المطالبة دي عليها تحصيلات من الشركة — ما ينفعش تتغيّر الشركة.', 409);
    }

    const side = patientSide(shareInput(invoice), covered);
    const status = side.settled ? 'paid' : 'issued';
    const update: Record<string, unknown> = {
      insurance_covered: covered,
      patient_pays_egp: side.patientPays,
      insurer_id: insurer.id,
      insurance_claim_ref: typeof body.claim_ref === 'string' ? body.claim_ref.trim().slice(0, 60) || null : null,
      insurance_submitted_on: sent,
    };
    if (status !== invoice.invoice_status) {
      update.status = status;
      update.paid_at = status === 'paid' ? new Date().toISOString() : null;
      if (status === 'paid' && invoice.patient_paid === 0) update.payment_method = 'insurance';
    }

    // Only if nobody changed the invoice since it was read.
    const { data: saved, error: saveError } = await supabase
      .from('clinic_invoices')
      .update(update)
      .eq('id', invoice.id)
      .eq('tenant_id', tenantId)
      .eq('status', invoice.invoice_status)
      .eq('insurance_covered', invoice.covered)
      .eq('subtotal_egp', invoice.subtotal)
      .eq('discount_egp', invoice.discount)
      .select(CLAIM_COLUMNS)
      .maybeSingle();
    if (saveError) throw new Error(saveError.message);
    if (!saved) return bad('الفاتورة اتغيّرت دلوقتي — افتحها تاني وراجع المبلغ.', 409);
    const claim = (await toClaims(supabase, [saved as Record<string, unknown>]))[0]!;

    // The patient or the insurer paid while this was saving: put the claim back.
    const patientOver = claim.patient_paid > side.patientPays;
    const insurerOver =
      claim.paid !== invoice.paid && (claim.paid + claim.rejected > covered || insurer.id !== invoice.insurer_id);
    if (patientOver || insurerOver) {
      const before = patientSide(shareInput(claim), invoice.covered);
      await supabase
        .from('clinic_invoices')
        .update({
          insurance_covered: invoice.covered,
          patient_pays_egp: before.patientPays,
          insurer_id: invoice.insurer_id,
          insurance_claim_ref: invoice.claim_ref,
          insurance_submitted_on: invoice.submitted_on,
          status: before.settled ? 'paid' : 'issued',
          paid_at: before.settled ? new Date().toISOString() : null,
        })
        .eq('id', invoice.id)
        .eq('tenant_id', tenantId);
      return bad('اتسجّلت دفعة على الفاتورة دلوقتي — افتحها تاني وراجع المبلغ.', 409);
    }
    return NextResponse.json({ claim });
  } catch (err) {
    return claimsFailure('save', err);
  }
}
