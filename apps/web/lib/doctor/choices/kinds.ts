/**
 * What each ready-choice list is for. Shared by the form fields and
 * /api/doctor/choices, which refuses any other kind.
 */
export const CLINICAL_KINDS = [
  'diagnosis', 'drug', 'dose', 'frequency', 'duration', 'instructions', 'pharmacist_note',
  'allergy', 'condition', 'patient_note', 'file_title',
  'lab_test', 'lab_reason', 'lab_note', 'imaging_region', 'imaging_reason',
  'history', 'examination', 'plan', 'visit_note', 'field_name', 'field_unit',
] as const;

/** Front-desk lists: assistants read and add to these too, never the clinical ones. */
export const DESK_KINDS = [
  'complaint', 'since', 'booking_note', 'cancel_note', 'day_off', 'invoice_item', 'expense', 'visit_type', 'reject_reason', 'message',
] as const;

export type ChoiceKind = (typeof CLINICAL_KINDS)[number] | (typeof DESK_KINDS)[number] | `field:${string}`;

const FIELD_KIND = /^field:[0-9a-f-]{36}$/;

export const isDeskKind = (kind: string): boolean => (DESK_KINDS as readonly string[]).includes(kind);
export const isChoiceKind = (kind: string): kind is ChoiceKind =>
  isDeskKind(kind) || (CLINICAL_KINDS as readonly string[]).includes(kind) || FIELD_KIND.test(kind);

export interface Choice {
  ar: string;
  en: string;
  /** Other words that find it (trade names, abbreviations). Shown small beside it. */
  hint?: string;
  /** Set on the doctor's own choices. */
  id?: string;
}

export const MAX_CHOICE_LENGTH = 300;
