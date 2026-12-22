/**
 * Insurance claims in the clinic panel: the clinic's invoices with an insurance
 * share, on the same columns the doctor portal uses (migration 088), so the
 * front desk and the doctor see the same claims.
 */
import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin } from '@/lib/auth/api-auth';
import type { AdminUser } from '@/lib/auth/types';
import { createAdminClient } from '@/lib/supabase/server';
import { clinicToday } from '@/lib/clinic/today';
import {
  DEFAULT_TERMS_DAYS,
  MAX_INSURERS,
  claimStatus,
  daysBetween,
  type InvoiceClaimStatus,
  type ShareInput,
} from '@triaji/shared/lib/billing/insurance-claim';

type Supabase = ReturnType<typeof createAdminClient>;

const CLAIM_ROLES = ['clinic_owner', 'clinic_billing', 'platform_admin'];
const round2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export const isUuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** The signed-in owner or billing clerk with their clinic, or the refusal to send back. */
export async function claimsAccess(
  request: NextRequest,
): Promise<{ admin: AdminUser; tenantId: string; supabase: Supabase } | NextResponse> {
  const auth = await authenticateAdmin(request);
  if (auth instanceof NextResponse) return auth;
  const { admin } = auth;
  if (!CLAIM_ROLES.includes(admin.role)) {
    return NextResponse.json({ error: 'مالكش صلاحية على مطالبات التأمين.' }, { status: 403 });
  }
  if (!admin.tenant_id) return NextResponse.json({ error: 'لا يوجد عيادة مرتبطة بحسابك' }, { status: 400 });
  return { admin, tenantId: admin.tenant_id, supabase: createAdminClient() };
}

export interface ClinicClaim {
  id: string;
  invoice_number: string;
  invoice_date: string;
  invoice_status: string;
  patient_name: string;
  doctor_id: string;
  doctor_name: string;
  insurer_id: string | null;
  insurer_name: string | null;
  coverage_pct: number | null;
  claim_ref: string | null;
  submitted_on: string | null;
  subtotal: number;
  discount: number;
  /** The insurer's share; 0 when the invoice has no claim yet. */
  covered: number;
  patient_paid: number;
  paid: number;
  rejected: number;
  reject_reason: string | null;
  outstanding: number;
  status: InvoiceClaimStatus | null;
  overdue: boolean;
}

export const CLAIM_COLUMNS =
  'id, invoice_number, invoice_date, status, patient_name_ar, doctor_id, subtotal_egp, discount_egp, insurance_covered, insurance_rejected_egp, insurance_reject_reason, insurer_id, insurance_claim_ref, insurance_submitted_on, doctors:doctors(name_ar), doctor_insurers(name, coverage_pct, payment_terms_days)';

const one = <T,>(v: unknown): T | null => ((Array.isArray(v) ? v[0] : v) as T) ?? null;

/** Sum of a table's amounts per invoice, read in chunks. Throws on a failed read. */
async function sums(supabase: Supabase, table: string, ids: string[]): Promise<Map<string, number>> {
  const totals = new Map<string, number>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase.from(table).select('invoice_id, amount_egp').in('invoice_id', ids.slice(i, i + 200));
    if (error) throw new Error(error.message);
    for (const r of data ?? []) {
      const id = r.invoice_id as string;
      totals.set(id, round2((totals.get(id) ?? 0) + num(r.amount_egp)));
    }
  }
  return totals;
}

/** Invoice rows (CLAIM_COLUMNS) with what the patient and the insurer paid on each. */
export async function toClaims(supabase: Supabase, rows: Record<string, unknown>[]): Promise<ClinicClaim[]> {
  const ids = rows.map((r) => r.id as string);
  const [byPatient, byInsurer] = await Promise.all([
    sums(supabase, 'clinic_invoice_payments', ids),
    sums(supabase, 'doctor_insurer_allocations', ids),
  ]);
  const today = clinicToday();
  return rows.map((r) => {
    const id = r.id as string;
    const insurer = one<{ name: string; coverage_pct: unknown; payment_terms_days: number | null }>(r.doctor_insurers);
    const covered = num(r.insurance_covered);
    const rejected = num(r.insurance_rejected_egp);
    const paid = byInsurer.get(id) ?? 0;
    const outstanding = round2(Math.max(0, covered - paid - rejected));
    const base = {
      insurer_id: (r.insurer_id as string | null) ?? null,
      submitted_on: (r.insurance_submitted_on as string | null) ?? null,
      paid,
      rejected,
      outstanding,
    };
    return {
      ...base,
      id,
      invoice_number: r.invoice_number as string,
      invoice_date: r.invoice_date as string,
      invoice_status: r.status as string,
      patient_name: (r.patient_name_ar as string | null) ?? '',
      doctor_id: r.doctor_id as string,
      doctor_name: one<{ name_ar: string }>(r.doctors)?.name_ar ?? '',
      insurer_name: insurer?.name ?? null,
      coverage_pct: insurer?.coverage_pct == null ? null : num(insurer.coverage_pct),
      claim_ref: (r.insurance_claim_ref as string | null) ?? null,
      reject_reason: (r.insurance_reject_reason as string | null) ?? null,
      subtotal: num(r.subtotal_egp),
      discount: num(r.discount_egp),
      covered,
      patient_paid: byPatient.get(id) ?? 0,
      status: covered > 0 ? claimStatus(base) : null,
      overdue:
        outstanding > 0 &&
        daysBetween(r.invoice_date as string, today) > (insurer?.payment_terms_days ?? DEFAULT_TERMS_DAYS),
    };
  });
}

export const shareInput = (c: ClinicClaim): ShareInput => ({
  subtotal: c.subtotal,
  discount: c.discount,
  patientPaid: c.patient_paid,
  insurerSettled: round2(c.paid + c.rejected),
});

export interface InsurerChoice {
  name: string;
  provider_code: string | null;
}

/** Reads the insurer picked or typed on the form; null when none was given. */
export function parseInsurerChoice(v: unknown): InsurerChoice | null {
  const o = (v ?? {}) as Record<string, unknown>;
  const name = typeof o.name === 'string' ? o.name.trim().replace(/\s+/g, ' ').slice(0, 120) : '';
  if (!name) return null;
  return { name, provider_code: typeof o.provider_code === 'string' && o.provider_code ? o.provider_code.slice(0, 40) : null };
}

/**
 * The doctor's own entry for an insurer. Insurers are kept per doctor, so one
 * the doctor has not used yet is added to their list the first time.
 */
export async function insurerFor(
  supabase: Supabase,
  doctorId: string,
  choice: InsurerChoice,
): Promise<{ id: string } | { error: string }> {
  const find = async () => {
    const { data, error } = await supabase.from('doctor_insurers').select('id, name, provider_code').eq('doctor_id', doctorId);
    if (error) throw new Error(error.message);
    const list = (data ?? []) as { id: string; name: string; provider_code: string | null }[];
    const match =
      list.find((i) => i.name.toLowerCase() === choice.name.toLowerCase()) ??
      list.find((i) => choice.provider_code && i.provider_code === choice.provider_code);
    return { match, count: list.length };
  };
  const { match, count } = await find();
  if (match) return { id: match.id };
  if (count >= MAX_INSURERS) return { error: `الحد الأقصى ${MAX_INSURERS} شركة تأمين للدكتور` };

  let code: string | null = null;
  if (choice.provider_code) {
    const { data } = await supabase.from('insurance_providers').select('code').eq('code', choice.provider_code).maybeSingle();
    code = (data?.code as string | undefined) ?? null;
  }
  const { data, error } = await supabase
    .from('doctor_insurers')
    .insert({ doctor_id: doctorId, name: choice.name, provider_code: code })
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

/** 'YYYY-MM-DD' up to today, null for "not sent yet", or undefined when invalid. */
export function parseSentDate(v: unknown): string | null | undefined {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
  const d = new Date(`${v}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) return undefined;
  return v <= clinicToday() ? v : undefined;
}

export function claimsFailure(where: string, err: unknown): NextResponse {
  console.error(`[clinic-claims] ${where} failed:`, err instanceof Error ? err.message : err);
  return NextResponse.json({ error: 'حصل خطأ، حاول تاني.' }, { status: 500 });
}
