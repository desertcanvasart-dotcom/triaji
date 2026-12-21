/**
 * Custom exam fields (migration 078) — shared shapes and validation for the
 * /api/doctor/exam-fields and /api/doctor/consultation/[bookingId]/fields routes.
 */

export const EXAM_FIELD_TYPES = ['text', 'long_text', 'number', 'select', 'boolean', 'file'] as const;
export type ExamFieldType = (typeof EXAM_FIELD_TYPES)[number];

export const MAX_EXAM_FIELDS = 30;
export const MAX_OPTIONS = 20;

export interface ExamField {
  id: string;
  label: string;
  field_type: ExamFieldType;
  options: string[];
  unit: string | null;
  is_required: boolean;
  sort_order: number;
  is_active: boolean;
}

export const EXAM_FIELD_COLUMNS = 'id, label, field_type, options, unit, is_required, sort_order, is_active';

function str(v: unknown, max: number): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

/**
 * Writable columns from a request body. `partial` (PATCH) only returns the keys
 * present; otherwise label and type are required. Returns an error key instead
 * when the input can't be accepted.
 */
export function fieldFromBody(
  body: Record<string, unknown>,
  partial: boolean
): { ok: true; fields: Record<string, unknown> } | { ok: false; error: 'label' | 'type' | 'options' } {
  const out: Record<string, unknown> = {};

  if (!partial || 'label' in body) {
    const label = str(body.label, 80);
    if (!label) return { ok: false, error: 'label' };
    out.label = label;
  }

  let type: ExamFieldType | undefined;
  if (!partial || 'field_type' in body) {
    if (!EXAM_FIELD_TYPES.includes(body.field_type as ExamFieldType)) return { ok: false, error: 'type' };
    type = body.field_type as ExamFieldType;
    out.field_type = type;
  }

  if ('options' in body || type === 'select') {
    const options = Array.isArray(body.options)
      ? Array.from(new Set(body.options.map((o) => str(o, 60)).filter(Boolean))).slice(0, MAX_OPTIONS)
      : [];
    if (type === 'select' && options.length < 2) return { ok: false, error: 'options' };
    out.options = options;
  }

  if ('unit' in body) out.unit = str(body.unit, 20) || null;
  if ('is_required' in body) out.is_required = body.is_required === true;
  if ('is_active' in body) out.is_active = body.is_active === true;
  if ('sort_order' in body && Number.isInteger(body.sort_order)) out.sort_order = body.sort_order;

  return { ok: true, fields: out };
}

/** Normalise a value for a field, or null when it should be cleared / is invalid. */
export function normaliseValue(field: ExamField, raw: unknown): { value: string | null; invalid: boolean } {
  if (raw === null || raw === undefined || raw === '') return { value: null, invalid: false };

  switch (field.field_type) {
    case 'number': {
      const n = typeof raw === 'number' ? raw : parseFloat(String(raw).replace(',', '.'));
      return Number.isFinite(n) ? { value: String(n), invalid: false } : { value: null, invalid: true };
    }
    case 'boolean':
      if (raw === true || raw === 'true') return { value: 'true', invalid: false };
      if (raw === false || raw === 'false') return { value: 'false', invalid: false };
      return { value: null, invalid: true };
    case 'select': {
      const v = String(raw);
      return field.options.includes(v) ? { value: v, invalid: false } : { value: null, invalid: true };
    }
    case 'file':
      // Files are uploaded through their own route, never set as a plain value.
      return { value: null, invalid: true };
    case 'long_text':
      return { value: String(raw).slice(0, 4000), invalid: false };
    default:
      return { value: String(raw).trim().slice(0, 500) || null, invalid: false };
  }
}

/**
 * A visit's filled-in fields as printable "label / value" pairs, in the
 * doctor's own order: yes/no spelled out, the unit appended. Used by the
 * consultation summary PDF. `supabase` is a service-role client and the caller
 * has already checked the booking belongs to this doctor.
 */
export async function printableFieldValues(
  supabase: unknown,
  doctorAccountId: string,
  bookingId: string
): Promise<{ label: string; value: string }[]> {
  interface Q extends PromiseLike<{ data: unknown }> {
    select(c: string): Q;
    eq(c: string, v: unknown): Q;
    order(c: string, o: { ascending: boolean }): Q;
  }
  const db = supabase as { from(t: string): Q };
  const [fieldsRes, valuesRes] = await Promise.all([
    db
      .from('doctor_exam_fields')
      .select(EXAM_FIELD_COLUMNS)
      .eq('doctor_account_id', doctorAccountId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    db.from('exam_field_values').select('field_id, value').eq('booking_id', bookingId),
  ]);
  const values = new Map(
    ((valuesRes.data as { field_id: string; value: string }[] | null) ?? []).map((v) => [v.field_id, v.value])
  );
  const out: { label: string; value: string }[] = [];
  for (const field of (fieldsRes.data as ExamField[] | null) ?? []) {
    const raw = values.get(field.id);
    if (raw == null || raw === '') continue;
    if (field.field_type === 'file') continue; // attachments don't print
    let value = raw;
    if (field.field_type === 'boolean') value = raw === 'true' ? 'نعم' : 'لا';
    else if (field.unit) value = `${raw} ${field.unit}`;
    out.push({ label: field.label, value });
  }
  return out;
}

// ─── File fields (migration 084) ────────────────────────────────────────────

export const EXAM_FILE_MAX_BYTES = 10 * 1024 * 1024;
/** What a doctor attaches at an exam: scans, photos, reports. */
export const EXAM_FILE_TYPES: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export interface ExamFileValue {
  path: string;
  name: string;
  mime: string;
  size: number;
}

/** The stored value of a file field, or null when it is not one. */
export function parseFileValue(value: string | null | undefined): ExamFileValue | null {
  if (!value) return null;
  try {
    const v = JSON.parse(value) as Partial<ExamFileValue>;
    if (typeof v.path !== 'string' || !v.path.startsWith('exam-files/')) return null;
    return {
      path: v.path,
      name: typeof v.name === 'string' ? v.name : 'file',
      mime: typeof v.mime === 'string' ? v.mime : 'application/octet-stream',
      size: typeof v.size === 'number' ? v.size : 0,
    };
  } catch {
    return null;
  }
}

/** What the browser gets for a file field: the description, never the storage path. */
export function publicFileValue(value: string | null | undefined): string {
  const file = parseFileValue(value);
  return file ? JSON.stringify({ name: file.name, mime: file.mime, size: file.size }) : '';
}

/** The declared type is the browser's word; check the bytes really are one. */
export function fileLooksLike(ext: string, b: Buffer): boolean {
  if (ext === 'pdf') return b.subarray(0, 5).toString('latin1') === '%PDF-';
  if (ext === 'jpg') return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (ext === 'png') return b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (ext === 'webp') return b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP';
  return false;
}
