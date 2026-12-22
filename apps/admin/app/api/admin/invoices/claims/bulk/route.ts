import { NextRequest, NextResponse } from 'next/server';
import {
  CLAIM_COLUMNS,
  claimsAccess,
  claimsFailure,
  insurerFor,
  isUuid,
  parseInsurerChoice,
  parseSentDate,
  toClaims,
} from '@/lib/clinic/claims';

export const dynamic = 'force-dynamic';

const MAX_IDS = 200;

/**
 * POST /api/admin/invoices/claims/bulk — send many invoices to the insurer at once.
 * { ids, submitted_on, insurer?: { name, provider_code? } }
 *
 * `insurer` fills in invoices that have none; one already chosen is kept.
 * Amounts are not touched. Invoices already sent, or left without an insurer,
 * are skipped and counted.
 */
export async function POST(request: NextRequest) {
  const access = await claimsAccess(request);
  if (access instanceof NextResponse) return access;
  const { supabase, tenantId } = access;

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const ids = Array.isArray(body.ids) ? [...new Set(body.ids.filter(isUuid))] : [];
    if (ids.length === 0) return NextResponse.json({ error: 'اختار فاتورة واحدة على الأقل.' }, { status: 400 });
    if (ids.length > MAX_IDS) return NextResponse.json({ error: `الحد الأقصى ${MAX_IDS} فاتورة في المرة.` }, { status: 400 });
    const sent = parseSentDate(body.submitted_on);
    if (!sent) return NextResponse.json({ error: 'تاريخ الإرسال غير صحيح.' }, { status: 400 });
    const choice = parseInsurerChoice(body.insurer);

    const { data: rows, error } = await supabase
      .from('clinic_invoices')
      .select(CLAIM_COLUMNS)
      .in('id', ids)
      .eq('tenant_id', tenantId)
      .in('status', ['issued', 'paid'])
      .gt('insurance_covered', 0);
    if (error) throw new Error(error.message);
    const claims = (await toClaims(supabase, (rows ?? []) as Record<string, unknown>[])).filter(
      (c) => c.status === 'pending' || c.status === 'unassigned',
    );

    const ready = claims.filter((c) => c.insurer_id).map((c) => c.id);
    const byDoctor = new Map<string, string[]>();
    if (choice) {
      for (const c of claims.filter((x) => !x.insurer_id)) {
        byDoctor.set(c.doctor_id, [...(byDoctor.get(c.doctor_id) ?? []), c.id]);
      }
    }

    let updated = 0;
    if (ready.length > 0) {
      const { data, error: e } = await supabase
        .from('clinic_invoices')
        .update({ insurance_submitted_on: sent })
        .in('id', ready)
        .eq('tenant_id', tenantId)
        .not('insurer_id', 'is', null)
        .is('insurance_submitted_on', null)
        .select('id');
      if (e) throw new Error(e.message);
      updated += (data ?? []).length;
    }
    for (const [doctorId, list] of byDoctor) {
      const insurer = await insurerFor(supabase, doctorId, choice!);
      if ('error' in insurer) continue;
      const { data, error: e } = await supabase
        .from('clinic_invoices')
        .update({ insurer_id: insurer.id, insurance_submitted_on: sent })
        .in('id', list)
        .eq('tenant_id', tenantId)
        .is('insurer_id', null)
        .select('id');
      if (e) throw new Error(e.message);
      updated += (data ?? []).length;
    }
    return NextResponse.json({ updated, skipped: ids.length - updated });
  } catch (err) {
    return claimsFailure('bulk', err);
  }
}
