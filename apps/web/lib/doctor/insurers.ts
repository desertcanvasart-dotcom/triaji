/**
 * Insurer collections (migration 088): the doctor's insurer list, the claims
 * (invoices with an insurance share), what each insurer paid and rejected,
 * and the per-insurer report. Shared by the insurer API routes and reports.
 */

import { cairoToday, isDay } from '@/lib/doctor/expenses';

export { cairoToday, isDay };
export { isUuid } from '@/lib/doctor/expenses';

export const MAX_INSURERS = 100;
/** Most claims one listing reads; a practice bills far fewer per year. */
export const MAX_CLAIMS = 5000;
/** When an insurer has no payment terms, claims older than this count as overdue. */
export const DEFAULT_TERMS_DAYS = 60;

export const INS_T = {
  unauthorized: { ar: 'غير مصرح. يرجى تسجيل الدخول', en: 'Not signed in' },
  noProfile: { ar: 'حسابك لسه مش مربوط بملف طبيب', en: 'Your account is not linked to a doctor profile yet' },
  name: { ar: 'اكتب اسم شركة التأمين', en: 'Name the insurer' },
  coverage: { ar: 'نسبة التغطية لازم تكون بين 1 و 100', en: 'Coverage must be between 1 and 100%' },
  terms: { ar: 'مدة السداد لازم تكون بين 0 و 365 يوم', en: 'Payment terms must be 0 to 365 days' },
  provider: { ar: 'شركة التأمين دي مش في القايمة', en: 'That insurer is not on the platform list' },
  duplicate: { ar: 'فيه شركة تأمين بنفس الاسم', en: 'An insurer with this name already exists' },
  limit: { ar: `الحد الأقصى ${MAX_INSURERS} شركة تأمين`, en: `You can save up to ${MAX_INSURERS} insurers` },
  notFound: { ar: 'شركة التأمين دي مش موجودة', en: 'Insurer not found' },
  inUse: {
    ar: 'الشركة دي عليها مطالبات أو تحصيلات — أوقفها بدل ما تحذفها',
    en: 'This insurer has claims or payments — switch it off instead of deleting it',
  },
  claimNotFound: { ar: 'المطالبة دي مش موجودة', en: 'Claim not found' },
  hasPayments: {
    ar: 'المطالبة دي عليها تحصيلات — احذف التحصيل الأول قبل ما تغيّر الشركة',
    en: 'This claim has payments against it — delete the payment before changing the insurer',
  },
  amount: { ar: 'اكتب مبلغ صحيح', en: 'Enter a valid amount' },
  date: { ar: 'تاريخ غير صحيح', en: 'Invalid date' },
  range: { ar: 'اختار فترة صحيحة (سنة بحد أقصى)', en: 'Pick a valid range (one year at most)' },
  overAllocated: {
    ar: 'المبلغ على مطالبة أكبر من المتبقي عليها',
    en: 'An amount is more than what is left on that claim',
  },
  exceedsPayment: {
    ar: 'المبالغ الموزّعة أكبر من المبلغ المستلم',
    en: 'The amounts split across claims add up to more than was received',
  },
  overRejected: {
    ar: 'المرفوض مع المحصّل أكبر من حصة التأمين',
    en: 'Rejected plus collected is more than the insurer’s share',
  },
  noIds: { ar: 'اختار مطالبة واحدة على الأقل', en: 'Pick at least one claim' },
  notReady: { ar: 'تحصيلات التأمين لسه مش متفعّلة على السيرفر', en: 'Insurer collections are not switched on yet' },
  failed: { ar: 'حدث خطأ غير متوقع', en: 'Something went wrong, please try again' },
} as const;

export const round = (n: number) => Math.round(n * 100) / 100;

/** `from`/`to` from the query string (default: this month so far); null when invalid or over a year. */
export function parseRange(params: URLSearchParams, maxDays = 366): { from: string; to: string } | null {
  const today = cairoToday();
  const to = params.get('to') || today;
  const from = params.get('from') || `${today.slice(0, 8)}01`;
  if (!isDay(to) || !isDay(from)) return null;
  const days = daysBetween(from, to) + 1;
  return days >= 1 && days <= maxDays ? { from, to } : null;
}
export const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return Number.isFinite(n) ? n : 0;
};

/** True when the query failed only because migration 088 is not applied yet. */
export const insurersTableMissing = (error: { code?: string; message?: string } | null): boolean =>
  !!error &&
  (error.code === '42P01' ||
    error.code === '42703' ||
    error.code === 'PGRST205' ||
    error.code === 'PGRST204' ||
    /doctor_insurer|insurer_id|insurance_claim_ref|insurance_rejected/.test(error.message ?? ''));

/** Parses a money amount: a finite, non-negative number with two decimals, else NaN. */
export function parseMoney(v: unknown, max = 100_000_000): number {
  if (v == null || v === '') return NaN;
  const n = typeof v === 'number' ? v : parseFloat(String(v));
  return Number.isFinite(n) && n >= 0 && n <= max ? round(n) : NaN;
}

const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, max) : null);

/** Validates an insurer body; returns the clean row or the field at fault. */
export function parseInsurer(body: Record<string, unknown>) {
  const name = text(body.name, 120);
  if (!name) return { ok: false as const, field: 'name' as const };

  let coverage: number | null = null;
  if (body.coverage_pct != null && body.coverage_pct !== '') {
    coverage = parseMoney(body.coverage_pct, 100);
    if (!Number.isFinite(coverage) || coverage <= 0) return { ok: false as const, field: 'coverage' as const };
  }
  let terms: number | null = null;
  if (body.payment_terms_days != null && body.payment_terms_days !== '') {
    terms = Number(body.payment_terms_days);
    if (!Number.isInteger(terms) || terms < 0 || terms > 365) return { ok: false as const, field: 'terms' as const };
  }
  const providerCode = text(body.provider_code, 40);
  return {
    ok: true as const,
    value: {
      name,
      provider_code: providerCode,
      coverage_pct: coverage,
      payment_terms_days: terms,
      phone: text(body.phone, 30),
      email: text(body.email, 120),
      notes: text(body.notes, 500),
      active: body.active === false ? false : true,
    },
  };
}

// ─── Claims ────────────────────────────────────────────────────────────────

/**
 * unassigned — no insurer picked yet; pending — not sent to the insurer;
 * submitted — sent, nothing paid; partial — part paid; paid — nothing left,
 * something paid; rejected — nothing left, nothing paid, all rejected.
 */
export type ClaimStatus = 'unassigned' | 'pending' | 'submitted' | 'partial' | 'paid' | 'rejected';
export const CLAIM_STATUSES: ClaimStatus[] = ['unassigned', 'pending', 'submitted', 'partial', 'paid', 'rejected'];
export const OPEN_STATUSES: ClaimStatus[] = ['unassigned', 'pending', 'submitted', 'partial'];
export const isClaimStatus = (v: unknown): v is ClaimStatus => typeof v === 'string' && (CLAIM_STATUSES as string[]).includes(v);

export function claimStatus(c: { insurer_id: string | null; submitted_on: string | null; paid: number; rejected: number; outstanding: number }): ClaimStatus {
  if (c.outstanding <= 0.004) return c.paid > 0 ? 'paid' : 'rejected';
  if (!c.insurer_id) return 'unassigned';
  if (c.paid > 0) return 'partial';
  return c.submitted_on ? 'submitted' : 'pending';
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export const AGING_BUCKETS = [
  { key: 'd0_30', max: 30, ar: '٠–٣٠ يوم', en: '0–30 days' },
  { key: 'd31_60', max: 60, ar: '٣١–٦٠ يوم', en: '31–60 days' },
  { key: 'd61_90', max: 90, ar: '٦١–٩٠ يوم', en: '61–90 days' },
  { key: 'd90_plus', max: Infinity, ar: 'أكتر من ٩٠ يوم', en: 'Over 90 days' },
] as const;
export type AgingKey = (typeof AGING_BUCKETS)[number]['key'];
export const agingBucket = (days: number): AgingKey => AGING_BUCKETS.find((b) => days <= b.max)!.key;

export interface Claim {
  id: string;
  invoice_number: string;
  invoice_date: string;
  patient_name: string;
  insurer_id: string | null;
  insurer_name: string | null;
  claim_ref: string | null;
  submitted_on: string | null;
  covered: number;
  paid: number;
  rejected: number;
  reject_reason: string | null;
  outstanding: number;
  status: ClaimStatus;
  age_days: number;
  overdue: boolean;
  last_paid_on: string | null;
}

interface Db {
  // The service client; typed loosely because these tables are not in the generated types.
  from: (table: string) => any;
}

/**
 * Reads the doctor's claims (invoices with an insurance share, not cancelled)
 * with what was paid against each. `from`/`to` filter on the invoice date;
 * leave both out for every claim. Throws the PostgREST error so callers can
 * tell a missing migration from a real failure.
 */
export async function loadClaims(
  supabase: Db,
  doctorId: string,
  opts: { from?: string; to?: string; insurerId?: string } = {},
): Promise<Claim[]> {
  let q = supabase
    .from('clinic_invoices')
    .select(
      'id, invoice_number, invoice_date, patient_name_ar, insurance_covered, insurance_rejected_egp, insurance_reject_reason, insurer_id, insurance_claim_ref, insurance_submitted_on, doctor_insurers(name, payment_terms_days)',
    )
    .eq('doctor_id', doctorId)
    .gt('insurance_covered', 0)
    .neq('status', 'cancelled');
  if (opts.from) q = q.gte('invoice_date', opts.from);
  if (opts.to) q = q.lte('invoice_date', opts.to);
  if (opts.insurerId === 'none') q = q.is('insurer_id', null);
  else if (opts.insurerId) q = q.eq('insurer_id', opts.insurerId);
  const { data, error } = await q.order('invoice_date', { ascending: false }).order('invoice_number', { ascending: false }).limit(MAX_CLAIMS);
  if (error) throw error;
  const rows = (data ?? []) as Record<string, unknown>[];

  const paidBy = new Map<string, { sum: number; last: string | null }>();
  const ids = rows.map((r) => r.id as string);
  for (let i = 0; i < ids.length; i += 200) {
    const { data: allocs, error: allocError } = await supabase
      .from('doctor_insurer_allocations')
      .select('invoice_id, amount_egp, doctor_insurer_payments(payment_date)')
      .in('invoice_id', ids.slice(i, i + 200));
    if (allocError) throw allocError;
    for (const a of (allocs ?? []) as Record<string, unknown>[]) {
      const pay = (Array.isArray(a.doctor_insurer_payments) ? a.doctor_insurer_payments[0] : a.doctor_insurer_payments) as { payment_date?: string } | null;
      const s = paidBy.get(a.invoice_id as string) ?? { sum: 0, last: null };
      s.sum += num(a.amount_egp);
      if (pay?.payment_date && (!s.last || pay.payment_date > s.last)) s.last = pay.payment_date;
      paidBy.set(a.invoice_id as string, s);
    }
  }

  const today = cairoToday();
  return rows.map((r) => {
    const ins = (Array.isArray(r.doctor_insurers) ? r.doctor_insurers[0] : r.doctor_insurers) as { name?: string; payment_terms_days?: number | null } | null;
    const covered = num(r.insurance_covered);
    const rejected = num(r.insurance_rejected_egp);
    const p = paidBy.get(r.id as string);
    const paid = round(p?.sum ?? 0);
    const outstanding = round(Math.max(0, covered - paid - rejected));
    const base = {
      insurer_id: (r.insurer_id as string | null) ?? null,
      submitted_on: (r.insurance_submitted_on as string | null) ?? null,
      paid,
      rejected,
      outstanding,
    };
    const age = Math.max(0, daysBetween(r.invoice_date as string, today));
    const terms = ins?.payment_terms_days ?? DEFAULT_TERMS_DAYS;
    return {
      id: r.id as string,
      invoice_number: r.invoice_number as string,
      invoice_date: r.invoice_date as string,
      patient_name: (r.patient_name_ar as string | null) ?? '',
      insurer_name: ins?.name ?? null,
      claim_ref: (r.insurance_claim_ref as string | null) ?? null,
      covered,
      reject_reason: (r.insurance_reject_reason as string | null) ?? null,
      status: claimStatus(base),
      age_days: age,
      overdue: outstanding > 0 && age > terms,
      last_paid_on: p?.last ?? null,
      ...base,
    };
  });
}

export function claimTotals(claims: Claim[]) {
  const t = { claims: claims.length, covered_egp: 0, paid_egp: 0, rejected_egp: 0, outstanding_egp: 0, overdue_egp: 0 };
  for (const c of claims) {
    t.covered_egp += c.covered;
    t.paid_egp += c.paid;
    t.rejected_egp += c.rejected;
    t.outstanding_egp += c.outstanding;
    if (c.overdue) t.overdue_egp += c.outstanding;
  }
  for (const k of ['covered_egp', 'paid_egp', 'rejected_egp', 'outstanding_egp', 'overdue_egp'] as const) t[k] = round(t[k]);
  return t;
}

// ─── Per-insurer report ────────────────────────────────────────────────────

export interface InsurerReportRow {
  insurer_id: string | null;
  name: string | null;
  claims: number;
  claimed_egp: number;
  collected_egp: number;
  rejected_egp: number;
  outstanding_egp: number;
  overdue_egp: number;
  collection_rate: number | null;
  avg_days_to_pay: number | null;
  received_egp: number;
  aging: Record<AgingKey, number>;
}

const emptyAging = (): Record<AgingKey, number> => ({ d0_30: 0, d31_60: 0, d61_90: 0, d90_plus: 0 });

/**
 * One row per insurer. Claimed / collected / rejected / outstanding cover the
 * claims dated in the period (`periodClaims`). Aging and overdue cover every
 * claim still open today (`openClaims`), whatever its date. `received` is the
 * money that arrived from each insurer during the period.
 */
export function buildInsurerReport(
  periodClaims: Claim[],
  openClaims: Claim[],
  received: { insurer_id: string; amount_egp: number }[],
  insurers: { id: string; name: string }[],
): { rows: InsurerReportRow[]; totals: Omit<InsurerReportRow, 'insurer_id' | 'name' | 'avg_days_to_pay'> & { avg_days_to_pay: number | null } } {
  const byId = new Map<string, InsurerReportRow & { days: number[] }>();
  const row = (id: string | null, name: string | null) => {
    const key = id ?? 'none';
    let r = byId.get(key);
    if (!r) {
      r = {
        insurer_id: id,
        name,
        claims: 0,
        claimed_egp: 0,
        collected_egp: 0,
        rejected_egp: 0,
        outstanding_egp: 0,
        overdue_egp: 0,
        collection_rate: null,
        avg_days_to_pay: null,
        received_egp: 0,
        aging: emptyAging(),
        days: [],
      };
      byId.set(key, r);
    }
    return r;
  };
  const nameOf = new Map(insurers.map((i) => [i.id, i.name]));

  for (const c of periodClaims) {
    const r = row(c.insurer_id, c.insurer_name);
    r.claims++;
    r.claimed_egp += c.covered;
    r.collected_egp += c.paid;
    r.rejected_egp += c.rejected;
    r.outstanding_egp += c.outstanding;
    if (c.status === 'paid' && c.last_paid_on) r.days.push(Math.max(0, daysBetween(c.invoice_date, c.last_paid_on)));
  }
  for (const c of openClaims) {
    if (c.outstanding <= 0) continue;
    const r = row(c.insurer_id, c.insurer_name);
    r.aging[agingBucket(c.age_days)] += c.outstanding;
    if (c.overdue) r.overdue_egp += c.outstanding;
  }
  for (const p of received) {
    row(p.insurer_id, nameOf.get(p.insurer_id) ?? null).received_egp += p.amount_egp;
  }

  const allDays: number[] = [];
  const rows = [...byId.values()].map(({ days, ...r }) => {
    allDays.push(...days);
    const decided = r.collected_egp + r.rejected_egp;
    return {
      ...r,
      claimed_egp: round(r.claimed_egp),
      collected_egp: round(r.collected_egp),
      rejected_egp: round(r.rejected_egp),
      outstanding_egp: round(r.outstanding_egp),
      overdue_egp: round(r.overdue_egp),
      received_egp: round(r.received_egp),
      aging: Object.fromEntries(Object.entries(r.aging).map(([k, v]) => [k, round(v)])) as Record<AgingKey, number>,
      // Of what the insurer has decided on, the share it paid.
      collection_rate: decided > 0 ? round(r.collected_egp / decided) : null,
      avg_days_to_pay: days.length ? Math.round(days.reduce((a, b) => a + b, 0) / days.length) : null,
    };
  });
  rows.sort((a, b) => b.claimed_egp + b.outstanding_egp - (a.claimed_egp + a.outstanding_egp));

  const sum = (k: 'claims' | 'claimed_egp' | 'collected_egp' | 'rejected_egp' | 'outstanding_egp' | 'overdue_egp' | 'received_egp') =>
    round(rows.reduce((a, r) => a + r[k], 0));
  const aging = emptyAging();
  for (const r of rows) for (const k of Object.keys(aging) as AgingKey[]) aging[k] = round(aging[k] + r.aging[k]);
  const collected = sum('collected_egp');
  const decided = collected + sum('rejected_egp');
  return {
    rows,
    totals: {
      claims: sum('claims'),
      claimed_egp: sum('claimed_egp'),
      collected_egp: collected,
      rejected_egp: sum('rejected_egp'),
      outstanding_egp: sum('outstanding_egp'),
      overdue_egp: sum('overdue_egp'),
      received_egp: sum('received_egp'),
      collection_rate: decided > 0 ? round(collected / decided) : null,
      avg_days_to_pay: allDays.length ? Math.round(allDays.reduce((a, b) => a + b, 0) / allDays.length) : null,
      aging,
    },
  };
}
