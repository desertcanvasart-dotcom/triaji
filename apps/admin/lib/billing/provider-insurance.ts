/**
 * Insurance of a lab or a pharmacy (migration 101): its insurers, the claims on
 * its invoices, and what each insurer paid or rejected. Same rules as the
 * clinic's claims, except that an invoice here is paid in one go and the
 * insurer list belongs to the place, not to a doctor.
 */
import { NextRequest, NextResponse } from 'next/server';
import type { createAdminClient } from '@/lib/supabase/server';
import { clinicToday } from '@/lib/clinic/today';
import { isUuid, parseInsurerChoice, parseSentDate, type InsurerChoice } from '@/lib/clinic/claims';
import {
  DEFAULT_TERMS_DAYS,
  MAX_INSURERS,
  claimStatus,
  daysBetween,
  patientSide,
  shareLimits,
  type InvoiceClaimStatus,
} from '@triaji/shared/lib/billing/insurance-claim';
import { TABLE, access, failure, type ProviderKind } from './provider-invoices';

type Db = ReturnType<typeof createAdminClient>;
type Row = Record<string, unknown>;

const PAGE = 1000;
const MAX_CLAIMS = 5000;
const MAX_IDS = 200;
const MAX_PAYMENTS = 200;
const COLUMNS =
  'id, invoice_number, invoice_date, status, patient_name_ar, subtotal_egp, discount_egp, patient_pays_egp, insurance_covered, insurance_paid_egp, insurance_rejected_egp, insurance_reject_reason, insurer_id, insurance_claim_ref, insurance_submitted_on, provider_insurers(name, payment_terms_days)';
const INSURER_COLUMNS = 'id, name, provider_code, coverage_pct, payment_terms_days, phone, notes, active';

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const round2 = (n: number) => Math.round(n * 100) / 100;
const one = (v: unknown): Row | null => ((Array.isArray(v) ? v[0] : v) as Row | undefined) ?? null;
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) || null : null);

export interface ProviderClaim {
  id: string;
  invoice_number: string;
  invoice_date: string;
  patient_name: string;
  /** Invoice total after discount, and the most the insurer can take of it. */
  net: number;
  max: number;
  /** The patient already paid their part, so the split is fixed. */
  locked: boolean;
  insurer_id: string | null;
  insurer_name: string | null;
  claim_ref: string | null;
  submitted_on: string | null;
  covered: number;
  paid: number;
  rejected: number;
  reject_reason: string | null;
  outstanding: number;
  status: InvoiceClaimStatus | null;
  overdue: boolean;
}

export interface ProviderInsurer {
  id: string;
  name: string;
  provider_code: string | null;
  coverage_pct: number | null;
  payment_terms_days: number | null;
  phone: string | null;
  notes: string | null;
  active: boolean;
}

export interface InsurerPayment {
  id: string;
  insurer_name: string;
  payment_date: string;
  amount: number;
  reference: string | null;
  notes: string | null;
  by: string | null;
  claims: { invoice_number: string; amount: number }[];
}

export interface InsuranceData {
  claims: ProviderClaim[];
  insurers: ProviderInsurer[];
  payments: InsurerPayment[];
  /** Well-known insurers not on the list yet. */
  suggestions: string[];
}

const patientPaid = (r: Row) => (r.status === 'paid' ? num(r.patient_pays_egp) : 0);
const share = (r: Row) => ({
  subtotal: num(r.subtotal_egp),
  discount: num(r.discount_egp),
  patientPaid: patientPaid(r),
  insurerSettled: round2(num(r.insurance_paid_egp) + num(r.insurance_rejected_egp)),
});

function toClaim(r: Row, today: string): ProviderClaim {
  const insurer = one(r.provider_insurers);
  const covered = num(r.insurance_covered);
  const paid = num(r.insurance_paid_egp);
  const rejected = num(r.insurance_rejected_egp);
  const outstanding = round2(covered - paid - rejected);
  const base = {
    insurer_id: (r.insurer_id as string | null) ?? null,
    submitted_on: (r.insurance_submitted_on as string | null) ?? null,
    paid,
    rejected,
    outstanding,
  };
  return {
    ...base,
    id: r.id as string,
    invoice_number: r.invoice_number as string,
    invoice_date: r.invoice_date as string,
    patient_name: r.patient_name_ar as string,
    net: round2(num(r.subtotal_egp) - num(r.discount_egp)),
    max: shareLimits(share(r)).max,
    locked: patientPaid(r) > 0,
    insurer_name: (insurer?.name as string | undefined) ?? null,
    claim_ref: (r.insurance_claim_ref as string | null) ?? null,
    covered,
    reject_reason: (r.insurance_reject_reason as string | null) ?? null,
    status: covered > 0 ? claimStatus(base) : null,
    overdue:
      outstanding > 0 &&
      daysBetween(r.invoice_date as string, today) > ((insurer?.payment_terms_days as number | null) ?? DEFAULT_TERMS_DAYS),
  };
}

const toInsurer = (r: Row): ProviderInsurer => ({
  ...(r as unknown as ProviderInsurer),
  coverage_pct: r.coverage_pct == null ? null : num(r.coverage_pct),
});

/**
 * GET — everything the page shows. With ?q= only the invoices a new claim can
 * be made on: not paid, not cancelled, no insurance share yet.
 */
export async function getInsurance(request: NextRequest, kind: ProviderKind): Promise<NextResponse> {
  const a = await access(request, kind);
  if (a instanceof NextResponse) return a;
  const today = clinicToday();
  try {
    const search = request.nextUrl.searchParams.get('q');
    if (search !== null) {
      // Characters with a meaning in a PostgREST filter can't be part of a search.
      const q = search.replace(/[,()%*\\"]/g, ' ').trim().slice(0, 60);
      let query = a.db.from(TABLE[kind]).select(COLUMNS).eq('tenant_id', a.tenantId).eq('status', 'issued').eq('insurance_covered', 0);
      if (q) query = query.or(`patient_name_ar.ilike.%${q}%,invoice_number.ilike.%${q}%`);
      const { data, error } = await query.order('created_at', { ascending: false }).limit(30);
      if (error) throw new Error(error.message);
      return NextResponse.json({ invoices: ((data ?? []) as Row[]).map((r) => toClaim(r, today)) });
    }

    const claims = async () => {
      const rows: Row[] = [];
      for (let from = 0; from < MAX_CLAIMS; from += PAGE) {
        const { data, error } = await a.db
          .from(TABLE[kind])
          .select(COLUMNS)
          .eq('tenant_id', a.tenantId)
          .gt('insurance_covered', 0)
          .in('status', ['issued', 'paid'])
          .order('invoice_date', { ascending: false })
          .order('id', { ascending: true })
          .range(from, from + PAGE - 1);
        if (error) throw new Error(error.message);
        rows.push(...((data ?? []) as Row[]));
        if ((data ?? []).length < PAGE) break;
      }
      return rows;
    };
    const [rows, insurers, payments, known] = await Promise.all([
      claims(),
      a.db.from('provider_insurers').select(INSURER_COLUMNS).eq('tenant_id', a.tenantId).order('name'),
      a.db
        .from('provider_insurer_payments')
        .select(
          `id, payment_date, amount_egp, reference, notes, created_by_name, provider_insurers(name), provider_insurer_allocations(amount_egp, ${TABLE[kind]}(invoice_number))`,
        )
        .eq('tenant_id', a.tenantId)
        .order('payment_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(MAX_PAYMENTS),
      a.db.from('insurance_providers').select('code, name_ar').eq('is_active', true).neq('code', 'no_insurance').order('sort_order'),
    ]);
    const error = insurers.error ?? payments.error ?? known.error;
    if (error) throw new Error(error.message);

    const list = ((insurers.data ?? []) as Row[]).map(toInsurer);
    const names = new Set(list.map((i) => i.name.toLowerCase()));
    const codes = new Set(list.map((i) => i.provider_code));
    const result: InsuranceData = {
      claims: rows.map((r) => toClaim(r, today)),
      insurers: list,
      payments: ((payments.data ?? []) as unknown as Row[]).map((p) => ({
        id: p.id as string,
        insurer_name: (one(p.provider_insurers)?.name as string | undefined) ?? '—',
        payment_date: p.payment_date as string,
        amount: num(p.amount_egp),
        reference: (p.reference as string | null) ?? null,
        notes: (p.notes as string | null) ?? null,
        by: (p.created_by_name as string | null) ?? null,
        claims: ((p.provider_insurer_allocations ?? []) as Row[]).map((x) => ({
          invoice_number: (one(x[TABLE[kind]])?.invoice_number as string | undefined) ?? '—',
          amount: num(x.amount_egp),
        })),
      })),
      suggestions: ((known.data ?? []) as { code: string; name_ar: string }[])
        .filter((k) => !names.has(k.name_ar.toLowerCase()) && !codes.has(k.code))
        .map((k) => k.name_ar),
    };
    return NextResponse.json(result);
  } catch (err) {
    return failure(kind, 'insurance', err);
  }
}

/** This place's own entry for an insurer; a new name is added to the list. */
async function insurerFor(db: Db, tenantId: string, choice: InsurerChoice): Promise<{ id: string } | { error: string }> {
  const find = async () => {
    const { data, error } = await db.from('provider_insurers').select('id, name').eq('tenant_id', tenantId);
    if (error) throw new Error(error.message);
    const list = (data ?? []) as { id: string; name: string }[];
    return { match: list.find((i) => i.name.toLowerCase() === choice.name.toLowerCase()), count: list.length };
  };
  const { match, count } = await find();
  if (match) return { id: match.id };
  if (count >= MAX_INSURERS) return { error: `الحد الأقصى ${MAX_INSURERS} شركة تأمين.` };
  const { data, error } = await db
    .from('provider_insurers')
    .insert({ tenant_id: tenantId, name: choice.name, provider_code: await knownCode(db, choice.name) })
    .select('id')
    .single();
  if (error?.code === '23505') {
    // Someone added it a moment ago.
    const again = await find();
    if (again.match) return { id: again.match.id };
  }
  if (error || !data) throw new Error(error?.message ?? 'insurer insert failed');
  return { id: data.id as string };
}

async function knownCode(db: Db, name: string): Promise<string | null> {
  const { data } = await db.from('insurance_providers').select('code').eq('name_ar', name).limit(1).maybeSingle();
  return (data?.code as string | undefined) ?? null;
}

interface Ctx {
  db: Db;
  tenantId: string;
  kind: ProviderKind;
  by: string | null;
  body: Row;
}

/** Make or change the claim on one invoice: insurer, share, claim number, day sent. */
async function saveClaim({ db, tenantId, kind, body }: Ctx): Promise<NextResponse> {
  if (!isUuid(body.invoice_id)) return bad('اختار الفاتورة.');
  const choice = parseInsurerChoice({ name: body.insurer });
  if (!choice) return bad('اختار شركة التأمين.');
  const sent = parseSentDate(body.submitted_on);
  if (sent === undefined) return bad('تاريخ الإرسال غير صحيح.');
  const covered = round2(Number(body.covered_egp));
  if (!Number.isFinite(covered) || covered <= 0) return bad('اكتب المبلغ اللي على شركة التأمين.');

  const { data, error } = await db
    .from(TABLE[kind])
    .select(COLUMNS)
    .eq('id', body.invoice_id)
    .eq('tenant_id', tenantId)
    .in('status', ['issued', 'paid'])
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return bad('الفاتورة دي مش موجودة أو ملغية.', 404);
  const row = data as Row;
  const before = num(row.insurance_covered);
  const limits = shareLimits(share(row));
  if (patientPaid(row) > 0 && covered !== before) return bad('المريض دفع نصيبه خلاص — مبلغ التأمين ما ينفعش يتغيّر.', 409);
  if (covered > limits.max) return bad(`أقصى مبلغ ممكن على التأمين ${limits.max} ج.م.`);
  if (covered < limits.min) return bad(`شركة التأمين سددت أو رفضت ${limits.min} ج.م — المبلغ ما ينفعش يقل عن كده.`);

  const insurer = await insurerFor(db, tenantId, choice);
  if ('error' in insurer) return bad(insurer.error);
  if (num(row.insurance_paid_egp) > 0 && insurer.id !== row.insurer_id) {
    return bad('المطالبة دي عليها تحصيلات من الشركة — ما ينفعش تتغيّر الشركة.', 409);
  }

  const side = patientSide(share(row), covered);
  const status = side.settled ? 'paid' : 'issued';
  const { data: saved, error: saveError } = await db
    .from(TABLE[kind])
    .update({
      insurance_covered: covered,
      patient_pays_egp: side.patientPays,
      insurer_id: insurer.id,
      insurance_claim_ref: text(body.claim_ref, 60),
      insurance_submitted_on: sent,
      ...(status === row.status
        ? {}
        : status === 'paid'
          ? { status, paid_at: new Date().toISOString(), payment_method: 'insurance' }
          : { status, paid_at: null, payment_method: null }),
    })
    // Only if nobody changed the invoice since it was read.
    .eq('id', body.invoice_id)
    .eq('tenant_id', tenantId)
    .eq('status', row.status as string)
    .eq('insurance_covered', before)
    .eq('insurance_paid_egp', num(row.insurance_paid_egp))
    .eq('insurance_rejected_egp', num(row.insurance_rejected_egp))
    .select('id')
    .maybeSingle();
  if (saveError) throw new Error(saveError.message);
  if (!saved) return bad('الفاتورة اتغيّرت دلوقتي — افتحها تاني وراجع المبلغ.', 409);
  return NextResponse.json({ ok: true });
}

/** Mark many claims as sent; `insurer` fills in those that have none. */
async function sendClaims({ db, tenantId, kind, body }: Ctx): Promise<NextResponse> {
  const ids = Array.isArray(body.ids) ? [...new Set(body.ids.filter(isUuid))] : [];
  if (ids.length === 0) return bad('اختار فاتورة واحدة على الأقل.');
  if (ids.length > MAX_IDS) return bad(`الحد الأقصى ${MAX_IDS} فاتورة في المرة.`);
  const sent = parseSentDate(body.submitted_on);
  if (!sent) return bad('تاريخ الإرسال غير صحيح.');
  const choice = parseInsurerChoice({ name: body.insurer });

  const update = (values: Row) =>
    db
      .from(TABLE[kind])
      .update(values)
      .in('id', ids)
      .eq('tenant_id', tenantId)
      .in('status', ['issued', 'paid'])
      .gt('insurance_covered', 0)
      .is('insurance_submitted_on', null);
  const ready = await update({ insurance_submitted_on: sent }).not('insurer_id', 'is', null).select('id');
  if (ready.error) throw new Error(ready.error.message);
  let updated = (ready.data ?? []).length;
  if (choice && updated < ids.length) {
    const insurer = await insurerFor(db, tenantId, choice);
    if ('error' in insurer) return bad(insurer.error);
    const rest = await update({ insurance_submitted_on: sent, insurer_id: insurer.id }).is('insurer_id', null).select('id');
    if (rest.error) throw new Error(rest.error.message);
    updated += (rest.data ?? []).length;
  }
  return NextResponse.json({ updated, skipped: ids.length - updated });
}

/** What the insurer refused to pay on one claim; 0 clears it. */
async function rejectClaim({ db, tenantId, kind, body }: Ctx): Promise<NextResponse> {
  if (!isUuid(body.invoice_id)) return bad('المطالبة دي مش موجودة.', 404);
  const amount = body.amount_egp === '' || body.amount_egp == null ? NaN : round2(Number(body.amount_egp));
  if (!Number.isFinite(amount) || amount < 0) return bad('اكتب المبلغ المرفوض.');
  const reason = text(body.reason, 200);
  if (amount > 0 && !reason) return bad('اكتب سبب الرفض.');
  const { data, error } = await db
    .from(TABLE[kind])
    .update({ insurance_rejected_egp: amount, insurance_reject_reason: amount > 0 ? reason : null })
    .eq('id', body.invoice_id)
    .eq('tenant_id', tenantId)
    .in('status', ['issued', 'paid'])
    .not('insurer_id', 'is', null)
    .select('id')
    .maybeSingle();
  // The table refuses paid + rejected above the insurer's share.
  if (error?.code === '23514') return bad('المبلغ المرفوض أكبر من المتبقي على الشركة.');
  if (error) throw new Error(error.message);
  if (!data) return bad('المطالبة دي مش موجودة أو من غير شركة.', 404);
  return NextResponse.json({ ok: true });
}

/** Money received from one insurer, split over its claims. */
async function recordPayment({ db, tenantId, kind, by, body }: Ctx): Promise<NextResponse> {
  if (!isUuid(body.insurer_id)) return bad('اختار شركة التأمين.');
  const date = parseSentDate(body.payment_date);
  if (!date) return bad('تاريخ السداد غير صحيح.');
  const raw = Array.isArray(body.allocations) ? (body.allocations as Row[]) : [];
  if (raw.length === 0) return bad('اختار مطالبة واحدة على الأقل.');
  if (raw.length > MAX_IDS) return bad(`الحد الأقصى ${MAX_IDS} مطالبة في المرة.`);
  const allocations = raw.map((x) => ({ invoice_id: x?.invoice_id, amount_egp: round2(Number(x?.amount_egp)) }));
  if (allocations.some((x) => !isUuid(x.invoice_id) || !(x.amount_egp > 0) || x.amount_egp > 1e7)) return bad('راجع مبالغ المطالبات.');
  if (new Set(allocations.map((x) => x.invoice_id)).size !== allocations.length) return bad('فيه مطالبة متكررة.');

  const { error } = await db.rpc('record_provider_insurer_payment', {
    p_kind: kind,
    p_tenant_id: tenantId,
    p_insurer_id: body.insurer_id,
    p_date: date,
    p_reference: text(body.reference, 80),
    p_notes: text(body.notes, 500),
    p_by: by,
    p_allocations: allocations,
  });
  if (error?.message.includes('insurer_not_found')) return bad('شركة التأمين دي مش موجودة.', 404);
  if (error?.message.includes('claim_not_open')) return bad('فيه مطالبة المتبقي عليها أقل من المبلغ — حدّث الصفحة وراجع.', 409);
  if (error) throw new Error(error.message);
  return NextResponse.json({ ok: true }, { status: 201 });
}

async function deletePayment({ db, tenantId, body }: Ctx): Promise<NextResponse> {
  if (!isUuid(body.payment_id)) return bad('السداد ده مش موجود.', 404);
  const { error } = await db.rpc('delete_provider_insurer_payment', { p_tenant_id: tenantId, p_payment_id: body.payment_id });
  if (error?.message.includes('payment_not_found')) return bad('السداد ده مش موجود.', 404);
  if (error) throw new Error(error.message);
  return NextResponse.json({ ok: true });
}

/** Add an insurer, or change one (`id`). */
async function saveInsurer({ db, tenantId, body }: Ctx): Promise<NextResponse> {
  const choice = parseInsurerChoice({ name: body.name });
  if (!choice) return bad('اكتب اسم الشركة.');
  const optional = (v: unknown) => (v === '' || v == null ? null : Number(v));
  const coverage = optional(body.coverage_pct);
  if (coverage !== null && !(coverage > 0 && coverage <= 100)) return bad('نسبة التغطية من 1 لـ 100.');
  const terms = optional(body.payment_terms_days);
  if (terms !== null && !(Number.isInteger(terms) && terms >= 0 && terms <= 365)) return bad('مدة السداد من 0 لـ 365 يوم.');
  const values = {
    name: choice.name,
    coverage_pct: coverage,
    payment_terms_days: terms,
    phone: text(body.phone, 40),
    notes: text(body.notes, 500),
    active: body.active !== false,
  };

  let error: { code?: string; message: string } | null;
  if (body.id != null) {
    if (!isUuid(body.id)) return bad('شركة التأمين دي مش موجودة.', 404);
    const res = await db.from('provider_insurers').update(values).eq('id', body.id).eq('tenant_id', tenantId).select('id').maybeSingle();
    if (!res.error && !res.data) return bad('شركة التأمين دي مش موجودة.', 404);
    error = res.error;
  } else {
    const { count, error: countError } = await db
      .from('provider_insurers')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', tenantId);
    if (countError) throw new Error(countError.message);
    if ((count ?? 0) >= MAX_INSURERS) return bad(`الحد الأقصى ${MAX_INSURERS} شركة تأمين.`);
    error = (await db.from('provider_insurers').insert({ ...values, tenant_id: tenantId, provider_code: await knownCode(db, choice.name) })).error;
  }
  if (error?.code === '23505') return bad('الشركة دي موجودة عندك بالفعل.', 409);
  if (error) throw new Error(error.message);
  return NextResponse.json({ ok: true });
}

const ACTIONS: Record<string, (ctx: Ctx) => Promise<NextResponse>> = {
  claim: saveClaim,
  send: sendClaims,
  reject: rejectClaim,
  payment: recordPayment,
  delete_payment: deletePayment,
  insurer: saveInsurer,
};

/** POST — { action, ... }; see the function of each action. */
export async function postInsurance(request: NextRequest, kind: ProviderKind): Promise<NextResponse> {
  const a = await access(request, kind);
  if (a instanceof NextResponse) return a;
  try {
    const body = ((await request.json().catch(() => null)) ?? {}) as Row;
    const action = typeof body.action === 'string' && Object.hasOwn(ACTIONS, body.action) ? ACTIONS[body.action]! : null;
    if (!action) return bad('الطلب غير مفهوم.');
    return await action({ db: a.db, tenantId: a.tenantId, kind, by: a.admin.name ?? null, body });
  } catch (err) {
    return failure(kind, 'insurance save', err);
  }
}
