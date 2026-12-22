/**
 * Why a booking was cancelled. The code is stored in
 * bookings.cancellation_reason; a fixed list keeps reasons countable.
 */

export interface CancelReason {
  code: string;
  ar: string;
  en: string;
}

/** Offered to the patient when they cancel their own appointment. */
export const PATIENT_CANCEL_REASONS: readonly CancelReason[] = [
  { code: 'cannot_attend', ar: 'مش هقدر أحضر في الميعاد ده', en: "I can't make this time" },
  { code: 'want_other_time', ar: 'عايز ميعاد تاني', en: 'I want a different time' },
  { code: 'feeling_better', ar: 'حالتي اتحسنت', en: 'I feel better' },
  { code: 'booked_elsewhere', ar: 'حجزت عند دكتور تاني', en: 'I booked with another doctor' },
  { code: 'other', ar: 'سبب تاني', en: 'Another reason' },
];

/** Offered to clinic staff when they cancel a booking. */
export const CLINIC_CANCEL_REASONS: readonly CancelReason[] = [
  { code: 'patient_request', ar: 'بطلب من المريض', en: 'Patient asked to cancel' },
  { code: 'doctor_unavailable', ar: 'الدكتور مش متاح', en: 'Doctor unavailable' },
  { code: 'clinic_closed', ar: 'العيادة مغلقة', en: 'Clinic closed' },
  { code: 'duplicate_booking', ar: 'حجز مكرر', en: 'Duplicate booking' },
  { code: 'other', ar: 'سبب تاني', en: 'Another reason' },
];

/** Stored by the expiry job, with cancelled_by 'system'. Never offered to a person. */
export const PAYMENT_EXPIRED_REASON: CancelReason = {
  code: 'payment_expired',
  ar: 'انتهت مدة الدفع',
  en: 'Payment expired',
};

const ALL_REASONS = [...PATIENT_CANCEL_REASONS, ...CLINIC_CANCEL_REASONS, PAYMENT_EXPIRED_REASON];

export function isCancelReason(list: readonly CancelReason[], code: unknown): code is string {
  return typeof code === 'string' && list.some((r) => r.code === code);
}

/** Human label for a stored reason code; the code itself when unknown, '' when empty. */
export function cancelReasonLabel(code: string | null | undefined, lang: 'ar' | 'en'): string {
  if (!code) return '';
  return ALL_REASONS.find((r) => r.code === code)?.[lang] ?? code;
}

export type CancelledBy = 'patient' | 'clinic' | 'doctor' | 'system';

export const CANCELLED_BY_LABEL: Record<CancelledBy, { ar: string; en: string }> = {
  patient: { ar: 'المريض', en: 'Patient' },
  clinic: { ar: 'العيادة', en: 'Clinic' },
  doctor: { ar: 'الدكتور', en: 'Doctor' },
  system: { ar: 'النظام', en: 'System' },
};

/** Free-text note that goes with a reason: trimmed and capped. */
export function cleanCancelNote(note: unknown): string | null {
  if (typeof note !== 'string') return null;
  const trimmed = note.trim().slice(0, 300);
  return trimmed || null;
}
