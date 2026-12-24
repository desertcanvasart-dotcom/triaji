/**
 * The clinic's insurance companies. Insurers are kept per doctor (migration
 * 088), so the clinic's list is every name its doctors have, and saving a
 * company here writes it to all of the clinic's doctors.
 *
 * A company's contract (migration 109) is a discount off the doctors' prices
 * and, per visit type, an agreed price that replaces the doctor's own.
 */
import { MAX_INSURERS } from '@triaji/shared/lib/billing/insurance-claim';
import { parseAgreedPrices, parseDiscountPct } from '@triaji/shared/lib/billing/insurer-pricing';
import { createAdminClient } from '@/lib/supabase/server';
import { CLAIM_COLUMNS, parseInsurerChoice, toClaims } from '@/lib/clinic/claims';

type Supabase = ReturnType<typeof createAdminClient>;

export interface ClinicInsurer {
  /** The name as the doctors have it; also what an edit is addressed by. */
  id: string;
  name: string;
  provider_code: string | null;
  coverage_pct: number | null;
  /** The doctors don't all have the same share for this company. */
  coverage_differs: boolean;
  payment_terms_days: number | null;
  /** Contract discount off the doctors' prices. */
  discount_pct: number | null;
  /** Agreed price per visit type id (each visit type belongs to one doctor). */
  prices: Record<string, number>;
  phone: string | null;
  notes: string | null;
  active: boolean;
  /** How many of the clinic's doctors have this company on their list. */
  doctors: number;
  outstanding: number;
}

export interface ClinicInsurersData {
  insurers: ClinicInsurer[];
  /** Platform insurer names the clinic does not have yet. */
  suggestions: string[];
  doctors: number;
  /** Every visit type of the clinic's doctors, to fix a price for. */
  visit_types: ClinicVisitType[];
}

export interface ClinicVisitType {
  id: string;
  doctor_id: string;
  doctor_name: string;
  name: string;
  price_egp: number | null;
}

interface InsurerRow {
  id: string;
  doctor_id: string;
  name: string;
  provider_code: string | null;
  coverage_pct: unknown;
  payment_terms_days: number | null;
  discount_pct: unknown;
  phone: string | null;
  notes: string | null;
  active: boolean | null;
}

const BASE_COLUMNS = 'id, doctor_id, name, provider_code, coverage_pct, payment_terms_days, phone, notes, active';
const COLUMNS = `${BASE_COLUMNS}, discount_pct`;

/** True when a query failed only because migration 109 is not applied yet; the companies still work without a contract. */
const contractMissing = (error: { message?: string } | null | undefined) =>
  !!error && /discount_pct|doctor_insurer_prices/.test(error.message ?? '');
const withoutContract = ({ discount_pct: _discount, ...rest }: Record<string, unknown>) => rest;
const key = (name: string) => name.trim().toLowerCase();
const round2 = (n: number) => Math.round(n * 100) / 100;

async function clinicDoctors(supabase: Supabase, tenantId: string): Promise<{ id: string; name_ar: string }[]> {
  const { data, error } = await supabase.from('doctors').select('id, name_ar').eq('tenant_id', tenantId);
  if (error) throw new Error(error.message);
  return (data ?? []).map((d) => ({ id: d.id as string, name_ar: (d.name_ar as string | null) ?? '' }));
}

async function visitTypes(supabase: Supabase, doctors: { id: string; name_ar: string }[]): Promise<ClinicVisitType[]> {
  if (doctors.length === 0) return [];
  const { data, error } = await supabase
    .from('doctor_visit_types')
    .select('id, doctor_id, name, price_egp')
    .in('doctor_id', doctors.map((d) => d.id))
    .order('name', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((t) => ({
    id: t.id as string,
    doctor_id: t.doctor_id as string,
    doctor_name: doctors.find((d) => d.id === t.doctor_id)?.name_ar ?? '',
    name: t.name as string,
    price_egp: t.price_egp == null ? null : Number(t.price_egp),
  }));
}

/** Agreed prices of the given insurer rows: row id → visit type id → price. */
async function agreedPrices(supabase: Supabase, insurerIds: string[]): Promise<Map<string, Record<string, number>>> {
  const out = new Map<string, Record<string, number>>();
  if (insurerIds.length === 0) return out;
  const { data, error } = await supabase.from('doctor_insurer_prices').select('insurer_id, visit_type_id, price_egp').in('insurer_id', insurerIds);
  if (contractMissing(error)) return out;
  if (error) throw new Error(error.message);
  for (const r of data ?? []) {
    const id = r.insurer_id as string;
    out.set(id, { ...(out.get(id) ?? {}), [r.visit_type_id as string]: Number(r.price_egp) });
  }
  return out;
}

async function insurerRows(supabase: Supabase, doctors: string[]): Promise<InsurerRow[]> {
  if (doctors.length === 0) return [];
  const read = (columns: string) => supabase.from('doctor_insurers').select(columns).in('doctor_id', doctors).order('name', { ascending: true });
  let { data, error } = await read(COLUMNS);
  if (contractMissing(error)) ({ data, error } = await read(BASE_COLUMNS));
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as InsurerRow[];
}

async function platformProviders(supabase: Supabase): Promise<{ code: string; name_ar: string }[]> {
  const { data } = await supabase
    .from('insurance_providers')
    .select('code, name_ar')
    .eq('is_active', true)
    .neq('code', 'no_insurance')
    .order('sort_order', { ascending: true });
  return (data ?? []) as { code: string; name_ar: string }[];
}

/** What each company still owes the clinic, by lower-cased name. */
async function owedByName(supabase: Supabase, tenantId: string): Promise<Map<string, number>> {
  const owed = new Map<string, number>();
  const PAGE = 1000;
  for (let from = 0; from < 5000; from += PAGE) {
    const { data, error } = await supabase
      .from('clinic_invoices')
      .select(CLAIM_COLUMNS)
      .eq('tenant_id', tenantId)
      .gt('insurance_covered', 0)
      .in('status', ['issued', 'paid'])
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    for (const c of await toClaims(supabase, (data ?? []) as Record<string, unknown>[])) {
      if (c.insurer_name && c.outstanding > 0) owed.set(key(c.insurer_name), round2((owed.get(key(c.insurer_name)) ?? 0) + c.outstanding));
    }
    if ((data ?? []).length < PAGE) break;
  }
  return owed;
}

export async function listClinicInsurers(supabase: Supabase, tenantId: string): Promise<ClinicInsurersData> {
  const doctors = await clinicDoctors(supabase, tenantId);
  const [rows, providers, owed, types] = await Promise.all([
    insurerRows(supabase, doctors.map((d) => d.id)),
    platformProviders(supabase),
    owedByName(supabase, tenantId),
    visitTypes(supabase, doctors),
  ]);
  const agreed = await agreedPrices(supabase, rows.map((r) => r.id));

  const groups = new Map<string, InsurerRow[]>();
  for (const r of rows) groups.set(key(r.name), [...(groups.get(key(r.name)) ?? []), r]);

  const insurers = [...groups.entries()].map(([k, group]): ClinicInsurer => {
    const first = <T,>(pick: (r: InsurerRow) => T | null | undefined) => group.map(pick).find((v) => v != null && v !== '') ?? null;
    const shares = new Set(group.map((r) => (r.coverage_pct == null ? null : Number(r.coverage_pct))));
    const share = first((r) => r.coverage_pct);
    const discount = first((r) => r.discount_pct);
    return {
      id: group[0]!.name,
      name: group[0]!.name,
      provider_code: first((r) => r.provider_code),
      coverage_pct: share == null ? null : Number(share),
      coverage_differs: shares.size > 1,
      payment_terms_days: first((r) => r.payment_terms_days),
      discount_pct: discount == null ? null : Number(discount),
      prices: Object.assign({}, ...group.map((r) => agreed.get(r.id) ?? {})) as Record<string, number>,
      phone: first((r) => r.phone),
      notes: first((r) => r.notes),
      active: group.some((r) => r.active !== false),
      doctors: new Set(group.map((r) => r.doctor_id)).size,
      outstanding: owed.get(k) ?? 0,
    };
  });
  insurers.sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'ar'));

  return {
    insurers,
    suggestions: providers.map((p) => p.name_ar).filter((n) => !groups.has(key(n))),
    doctors: doctors.length,
    visit_types: types,
  };
}

export type SaveResult = { ok: true } | { error: string; status: number };
const bad = (error: string, status = 400): SaveResult => ({ error, status });

/**
 * Adds a company for the whole clinic, or changes one ({ was } is its name
 * before the change). Every doctor of the clinic ends up with the same entry.
 */
export async function saveClinicInsurer(supabase: Supabase, tenantId: string, body: Record<string, unknown>): Promise<SaveResult> {
  const choice = parseInsurerChoice({ name: body.name });
  if (!choice) return bad('اكتب اسم الشركة.');
  const optional = (v: unknown) => (v === '' || v == null ? null : Number(v));
  const coverage = optional(body.coverage_pct);
  if (coverage !== null && !(coverage > 0 && coverage <= 100)) return bad('نسبة التغطية من 1 لـ 100.');
  const terms = optional(body.payment_terms_days);
  if (terms !== null && !(Number.isInteger(terms) && terms >= 0 && terms <= 365)) return bad('مدة السداد من 0 لـ 365 يوم.');
  const discount = parseDiscountPct(body.discount_pct);
  if (Number.isNaN(discount)) return bad('نسبة الخصم من 1 لـ 100.');
  const prices = parseAgreedPrices(body.prices);
  if (!prices) return bad('السعر المتفق عليه لازم يكون رقم موجب.');
  const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
  const values = {
    name: choice.name,
    coverage_pct: coverage,
    payment_terms_days: terms,
    discount_pct: discount,
    phone: text(body.phone, 40),
    notes: text(body.notes, 500),
    active: body.active !== false,
  };

  const clinic = await clinicDoctors(supabase, tenantId);
  const doctors = clinic.map((d) => d.id);
  if (doctors.length === 0) return bad('ضيف دكتور للعيادة الأول، وبعدين ضيف شركات التأمين.');
  const rows = await insurerRows(supabase, doctors);
  const named = (name: string) => rows.filter((r) => key(r.name) === key(name));

  const was = typeof body.was === 'string' && body.was.trim() ? body.was : null;
  const current = was ? named(was) : [];
  if (was && current.length === 0) return bad('شركة التأمين دي مش موجودة.', 404);
  if ((!was || key(was) !== key(choice.name)) && named(choice.name).length > 0) {
    return bad('الشركة دي موجودة عندك بالفعل.', 409);
  }

  const have = new Set(current.map((r) => r.doctor_id));
  const missing = doctors.filter((d) => !have.has(d));
  const full = missing.filter((d) => rows.filter((r) => r.doctor_id === d).length >= MAX_INSURERS);
  if (full.length > 0) return bad(`فيه دكتور عنده الحد الأقصى ${MAX_INSURERS} شركة تأمين.`);

  if (current.length > 0) {
    const save = (row: Record<string, unknown>) => supabase.from('doctor_insurers').update(row).in('id', current.map((r) => r.id));
    let { error } = await save(values);
    if (contractMissing(error)) ({ error } = await save(withoutContract(values)));
    if (error?.code === '23505') return bad('الشركة دي موجودة عندك بالفعل.', 409);
    if (error) throw new Error(error.message);
  }
  if (missing.length > 0) {
    const code =
      current.find((r) => r.provider_code)?.provider_code ??
      (await platformProviders(supabase)).find((p) => key(p.name_ar) === key(choice.name))?.code ??
      null;
    const add = (row: Record<string, unknown>) =>
      supabase.from('doctor_insurers').insert(missing.map((doctor_id) => ({ ...row, doctor_id, provider_code: code })));
    let { error } = await add(values);
    if (contractMissing(error)) ({ error } = await add(withoutContract(values)));
    if (error?.code === '23505') return bad('الشركة دي موجودة عندك بالفعل.', 409);
    if (error) throw new Error(error.message);
  }

  // Agreed prices: each visit type belongs to one doctor, so its price goes on that doctor's entry.
  if (Object.keys(prices).length > 0) {
    const entry = new Map((await insurerRows(supabase, doctors)).filter((r) => key(r.name) === key(choice.name)).map((r) => [r.doctor_id, r.id]));
    const types = (await visitTypes(supabase, clinic)).filter((t) => t.id in prices && entry.has(t.doctor_id));
    const set = types.filter((t) => prices[t.id] != null).map((t) => ({ insurer_id: entry.get(t.doctor_id)!, visit_type_id: t.id, price_egp: prices[t.id] }));
    if (set.length > 0) {
      const { error } = await supabase.from('doctor_insurer_prices').upsert(set, { onConflict: 'insurer_id,visit_type_id' });
      if (contractMissing(error)) return { ok: true };
      if (error) throw new Error(error.message);
    }
    for (const t of types.filter((t) => prices[t.id] == null)) {
      const { error } = await supabase.from('doctor_insurer_prices').delete().eq('insurer_id', entry.get(t.doctor_id)!).eq('visit_type_id', t.id);
      if (error && !contractMissing(error)) throw new Error(error.message);
    }
  }
  return { ok: true };
}
