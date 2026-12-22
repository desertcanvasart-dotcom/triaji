/** Shapes shared by the day-view API and screen. */

import type { PanelPlace } from './places';

export type DayRowStatus =
  | 'booked' // has an appointment today, not arrived yet
  | 'waiting'
  | 'called'
  | 'completed'
  | 'no_show'
  | 'cancelled'
  | 'left'
  | 'skipped';

export interface DayRowInvoice {
  id: string;
  invoice_number: string | null;
  status: string;
  /** What the patient owes on this invoice. */
  amount_egp: number;
  /** What has been paid on it so far, over one or more payments. */
  paid_egp: number;
  remaining_egp: number;
  payment_method: string | null;
}

export interface DayRow {
  key: string;
  queue_entry_id: string | null;
  booking_id: string | null;
  /** Booking status, when the row comes from an appointment. */
  booking_status: string | null;
  /** The patient still has to pay online for this booking. */
  awaiting_payment: boolean;
  appointment_datetime: string | null;
  queue_number: number | null;
  patient_id: string | null;
  patient_name: string;
  patient_phone: string | null;
  /** "HH:MM" clinic time: the appointment time, or the arrival time for a walk-in. */
  time: string;
  source: 'walk_in' | 'booking';
  status: DayRowStatus;
  visit_type_id: string | null;
  visit_type_name: string | null;
  /** What this visit is expected to cost: the visit type's price, else the doctor's fee. */
  expected_egp: number | null;
  invoice: DayRowInvoice | null;
  /** Left unpaid on this patient's other visits at this clinic (matched by phone). */
  balance_before_egp: number;
  /** Set when this visit was drawn from a package instead of being charged. */
  package_session: { id: string; name: string; number: number; total: number } | null;
  /** The patient's packages that still have sessions to use. */
  packages: Array<{ id: string; name: string; sessions_left: number; sessions_total: number; expires_on: string | null }>;
  prior_no_shows: number;
  cancelled_by: string | null;
  cancellation_reason: string | null;
  /** The clinic the visit is at, for a doctor with several; else null. */
  location_id: string | null;
}

export interface DaySummary {
  total: number;
  booked: number;
  waiting: number;
  in_progress: number;
  completed: number;
  cancelled: number;
  /** Money actually taken today for this doctor, part payments included. */
  collected_egp: number;
  /** Left unpaid on today's invoices. */
  remaining_egp: number;
  /** Finished visits not paid in full yet. */
  unpaid_completed: number;
}

export interface DayResponse {
  date: string;
  rows: DayRow[];
  summary: DaySummary;
  can: { queue: boolean; collect: boolean; appointments: boolean };
  /** The doctor's clinics here, main first; empty when there is only one. */
  places: PanelPlace[];
  /** The clinic these rows and totals are for; null = all of them. */
  location_id: string | null;
  /** Waiting now at each clinic, whichever one is shown. */
  waiting_by_place: Record<string, number>;
}

/**
 * Roles that may take money on the day view. Wider than /api/admin/invoices on
 * purpose: in a small clinic the receptionist takes the fee at the desk. They
 * can collect a visit here, but still cannot open the billing page, edit or
 * cancel invoices, or see the reports.
 */
export const COLLECT_ROLES = ['clinic_owner', 'clinic_billing', 'clinic_receptionist', 'platform_admin'];
/** Roles that may run the queue (mirrors /api/admin/queue). */
export const QUEUE_ROLES = ['clinic_owner', 'clinic_receptionist', 'clinic_doctor', 'platform_admin'];
/** Roles that may cancel or mark a no-show on an appointment (mirrors /clinic/appointments). */
export const APPOINTMENT_ROLES = ['clinic_owner', 'clinic_receptionist', 'platform_admin'];

export const PAYMENT_METHODS: ReadonlyArray<{ code: string; ar: string }> = [
  { code: 'cash', ar: 'نقدي' },
  { code: 'card', ar: 'بطاقة' },
  { code: 'bank_transfer', ar: 'تحويل' },
];

const ORDER: Record<DayRowStatus, number> = {
  called: 0,
  waiting: 1,
  booked: 2,
  completed: 3,
  skipped: 4,
  left: 4,
  no_show: 5,
  cancelled: 6,
};

/** Who is with the doctor first, then the waiting line, then who is still due, then the finished. */
export function sortDayRows(rows: DayRow[]): DayRow[] {
  return [...rows].sort((a, b) => {
    const byStatus = ORDER[a.status] - ORDER[b.status];
    if (byStatus !== 0) return byStatus;
    if (a.status === 'waiting' || a.status === 'called') {
      return (a.queue_number ?? 0) - (b.queue_number ?? 0);
    }
    return a.time.localeCompare(b.time);
  });
}
