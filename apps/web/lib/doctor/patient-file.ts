import type { NextRequest } from 'next/server';
import { authenticateDoctorAccount, getDoctorServiceClient } from '@/lib/auth/doctor-account';

/**
 * The doctor's own file on a patient (migration 092), opened from a visit.
 * Clinic-side only: the patient's own profile is shown beside it, never changed.
 */

export const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;
export const MAX_LIST_ITEMS = 30;
export const MAX_ITEM_LENGTH = 80;
export const MAX_NOTES_LENGTH = 2000;
export const ATTACHMENT_PREFIX = 'patient-files';

/** Trim, drop empties and repeats (ignoring case), cap length and count. */
export function cleanList(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of v) {
    if (typeof raw !== 'string') return null;
    const item = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_ITEM_LENGTH);
    const key = item.toLowerCase();
    if (!item || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out.slice(0, MAX_LIST_ITEMS);
}

/** Egyptian national ID: 14 digits; Arabic-Indic digits are accepted and converted. */
export function cleanNationalId(v: unknown): string | null | undefined {
  if (v === null || v === '') return null;
  if (typeof v !== 'string') return undefined;
  const digits = v
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\s-]/g, '');
  return /^\d{14}$/.test(digits) ? digits : undefined;
}

/** The signed-in doctor and the visit's patient, if the visit is theirs. */
export async function visitContext(request: NextRequest, bookingId: string) {
  const account = await authenticateDoctorAccount(request, { requireVerified: true });
  if (!account || !account.doctor_id) return { account: null, booking: null };
  const { data: booking } = await getDoctorServiceClient()
    .from('bookings')
    .select('id, patient_id')
    .eq('id', bookingId)
    .eq('doctor_id', account.doctor_id)
    .maybeSingle();
  const ok = booking && booking.patient_id ? { id: booking.id as string, patient_id: booking.patient_id as string } : null;
  return { account, booking: ok };
}

/** A name to stamp on what the doctor changed. */
export function actorName(account: { name_ar?: string | null }): string | null {
  return account.name_ar ? String(account.name_ar).slice(0, 120) : null;
}
