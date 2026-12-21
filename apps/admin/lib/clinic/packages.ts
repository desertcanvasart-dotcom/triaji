import type { createAdminClient } from '@/lib/supabase/server';
import { clinicToday } from '@/lib/clinic/today';

type Supabase = ReturnType<typeof createAdminClient>;

export interface ClinicPackage {
  id: string;
  name: string;
  description: string | null;
  sessions_count: number;
  price_egp: number;
  validity_days: number | null;
  is_active: boolean;
}

/** A package a patient bought, with what is left on it. */
export interface PatientPackage {
  id: string;
  name: string;
  patient_phone: string;
  patient_name: string;
  sessions_total: number;
  sessions_used: number;
  sessions_left: number;
  price_egp: number;
  expires_on: string | null;
  expired: boolean;
  status: string;
  invoice_id: string | null;
  sold_at: string;
}

export const PACKAGE_COLUMNS = 'id, name, description, sessions_count, price_egp, validity_days, is_active';
export const PATIENT_PACKAGE_COLUMNS =
  'id, name, patient_phone, patient_name, sessions_total, sessions_used, price_egp, expires_on, status, invoice_id, sold_at';

export function toPatientPackage(r: Record<string, unknown>): PatientPackage {
  const total = Number(r.sessions_total);
  const used = Number(r.sessions_used);
  const expiresOn = (r.expires_on as string | null) ?? null;
  return {
    id: r.id as string,
    name: r.name as string,
    patient_phone: r.patient_phone as string,
    patient_name: r.patient_name as string,
    sessions_total: total,
    sessions_used: used,
    sessions_left: Math.max(0, total - used),
    price_egp: Number(r.price_egp),
    expires_on: expiresOn,
    expired: expiresOn != null && expiresOn < clinicToday(),
    status: r.status as string,
    invoice_id: (r.invoice_id as string | null) ?? null,
    sold_at: r.sold_at as string,
  };
}

/** Can a session still be drawn from it? */
export const usable = (p: PatientPackage) => p.status === 'active' && !p.expired && p.sessions_left > 0;

/** The clinic's sold packages for these phones (all statuses), newest first. */
export async function patientPackages(supabase: Supabase, tenantId: string, phones: string[]): Promise<PatientPackage[]> {
  if (phones.length === 0) return [];
  const { data } = await supabase
    .from('clinic_patient_packages')
    .select(PATIENT_PACKAGE_COLUMNS)
    .eq('tenant_id', tenantId)
    .in('patient_phone', phones)
    .order('sold_at', { ascending: false });
  return (data ?? []).map((r) => toPatientPackage(r as Record<string, unknown>));
}

export function cleanPackageInput(body: Record<string, unknown>):
  | { ok: true; value: { name: string; description: string | null; sessions_count: number; price_egp: number; validity_days: number | null } }
  | { ok: false; error: string } {
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : '';
  const description = typeof body.description === 'string' && body.description.trim() ? body.description.trim().slice(0, 500) : null;
  const sessions = Number(body.sessions_count);
  const price = Math.round(Number(body.price_egp) * 100) / 100;
  const validity = body.validity_days == null || body.validity_days === '' ? null : Number(body.validity_days);
  if (!name) return { ok: false, error: 'اكتب اسم الباقة.' };
  if (!Number.isInteger(sessions) || sessions < 1 || sessions > 200) return { ok: false, error: 'عدد الجلسات لازم يكون من 1 إلى 200.' };
  if (!Number.isFinite(price) || price < 0 || price > 1_000_000) return { ok: false, error: 'اكتب السعر صح.' };
  if (validity != null && (!Number.isInteger(validity) || validity < 1 || validity > 3650)) {
    return { ok: false, error: 'مدة الصلاحية بالأيام لازم تكون رقم صحيح.' };
  }
  return { ok: true, value: { name, description, sessions_count: sessions, price_egp: price, validity_days: validity } };
}
