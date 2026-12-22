/**
 * A printable receipt for one clinic invoice (clinic_invoices, migration 034,
 * with its payments from migration 082). Shared by the doctor portal and the
 * clinic panel so both print the same figures.
 *
 * `supabase` is a service-role client; the caller has already decided the
 * signed-in user may see this doctor's / clinic's invoices and passes that
 * scope in — an invoice outside it is simply "not found".
 */

export interface ReceiptLine {
  description: string;
  qty: number;
  unit_price_egp: number;
  total_egp: number;
}

export interface ReceiptPayment {
  amount_egp: number;
  method: string | null;
  date: string;
}

export interface Receipt {
  id: string;
  invoice_number: string;
  invoice_date: string;
  status: 'draft' | 'issued' | 'paid' | 'cancelled';
  patient_name: string;
  patient_phone: string | null;
  doctor_name: string | null;
  clinic_name: string | null;
  clinic_address: string | null;
  clinic_phone: string | null;
  clinic_logo_url: string | null;
  visit_type: string | null;
  lines: ReceiptLine[];
  subtotal_egp: number;
  discount_egp: number;
  discount_reason: string | null;
  insurance_egp: number;
  patient_pays_egp: number;
  paid_egp: number;
  remaining_egp: number;
  payments: ReceiptPayment[];
  notes: string | null;
}

type Row = Record<string, unknown>;

interface Query extends PromiseLike<{ data: unknown }> {
  select(columns: string): Query;
  eq(column: string, value: unknown): Query;
  order(column: string, opts: { ascending: boolean }): Query;
  maybeSingle(): PromiseLike<{ data: unknown }>;
}
interface Client {
  from(table: string): Query;
}

const num = (v: unknown): number => {
  const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : 0;
  return Number.isFinite(n) ? n : 0;
};
const round = (n: number): number => Math.round(n * 100) / 100;
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const one = (v: unknown): Row | null => ((Array.isArray(v) ? v[0] : v) as Row | null | undefined) ?? null;

function receiptLines(items: unknown): ReceiptLine[] {
  return (Array.isArray(items) ? (items as Row[]) : []).map((l) => {
    const qty = Math.max(1, Math.floor(num(l.qty ?? l.quantity ?? 1)));
    const unit = num(l.unit_price_egp ?? l.unit_price ?? l.price);
    return {
      description: text(l.description) ?? text(l.name) ?? '—',
      qty,
      unit_price_egp: unit,
      total_egp: round(l.total_egp != null ? num(l.total_egp) : qty * unit),
    };
  });
}

export async function loadReceipt(
  supabase: unknown,
  invoiceId: string,
  scope: { doctorId?: string; tenantId?: string }
): Promise<Receipt | null> {
  if (!/^[0-9a-f-]{36}$/i.test(invoiceId)) return null;
  if (!scope.doctorId && !scope.tenantId) return null;
  const db = supabase as Client;

  let query = db
    .from('clinic_invoices')
    .select(
      'id, tenant_id, invoice_number, invoice_date, status, patient_id, patient_name_ar, doctor_id, line_items, subtotal_egp, discount_egp, discount_reason, insurance_covered, patient_pays_egp, notes_ar, visit_type_id'
    )
    .eq('id', invoiceId);
  if (scope.doctorId) query = query.eq('doctor_id', scope.doctorId);
  if (scope.tenantId) query = query.eq('tenant_id', scope.tenantId);
  const inv = (await query.maybeSingle()).data as Row | null;
  if (!inv) return null;

  const [tenantRes, doctorRes, patientRes, typeRes, paymentsRes] = await Promise.all([
    db.from('tenants').select('name_ar, address_ar, phone, logo_url').eq('id', inv.tenant_id).maybeSingle(),
    inv.doctor_id
      ? db.from('doctors').select('name_ar, title_ar').eq('id', inv.doctor_id).maybeSingle()
      : Promise.resolve({ data: null }),
    inv.patient_id
      ? db.from('patients').select('phone_number').eq('id', inv.patient_id).maybeSingle()
      : Promise.resolve({ data: null }),
    inv.visit_type_id
      ? db.from('doctor_visit_types').select('name').eq('id', inv.visit_type_id).maybeSingle()
      : Promise.resolve({ data: null }),
    db
      .from('clinic_invoice_payments')
      .select('amount_egp, payment_method, payment_date')
      .eq('invoice_id', invoiceId)
      .order('paid_at', { ascending: true }),
  ]);
  const tenant = one(tenantRes.data);
  const doctor = one(doctorRes.data);
  const patient = one(patientRes.data);

  const lines = receiptLines(inv.line_items);

  const payments: ReceiptPayment[] = ((paymentsRes.data as Row[] | null) ?? []).map((p) => ({
    amount_egp: num(p.amount_egp),
    method: text(p.payment_method),
    date: String(p.payment_date ?? ''),
  }));
  const patientPays = num(inv.patient_pays_egp);
  const paid = round(payments.reduce((s, p) => s + p.amount_egp, 0));
  const status = inv.status as Receipt['status'];

  const doctorName = doctor ? [text(doctor.title_ar) ?? 'د.', text(doctor.name_ar)].filter(Boolean).join(' ') : null;

  return {
    id: inv.id as string,
    invoice_number: text(inv.invoice_number) ?? (inv.id as string).slice(0, 8),
    invoice_date: String(inv.invoice_date ?? ''),
    status,
    patient_name: text(inv.patient_name_ar) ?? '—',
    patient_phone: text(patient?.phone_number),
    doctor_name: doctorName,
    clinic_name: text(tenant?.name_ar),
    clinic_address: text(tenant?.address_ar),
    clinic_phone: text(tenant?.phone),
    clinic_logo_url: text(tenant?.logo_url),
    visit_type: text(one(typeRes.data)?.name),
    lines,
    subtotal_egp: num(inv.subtotal_egp),
    discount_egp: num(inv.discount_egp),
    discount_reason: text(inv.discount_reason),
    insurance_egp: num(inv.insurance_covered),
    patient_pays_egp: patientPays,
    paid_egp: paid,
    remaining_egp: status === 'cancelled' ? 0 : round(Math.max(0, patientPays - paid)),
    payments,
    notes: text(inv.notes_ar),
  };
}

/** The same receipt for a lab's or a pharmacy's invoice (migration 100): paid in one go, no visit type. */
export async function loadProviderReceipt(
  supabase: unknown,
  kind: 'lab' | 'pharmacy',
  invoiceId: string,
  tenantId: string
): Promise<Receipt | null> {
  if (!/^[0-9a-f-]{36}$/i.test(invoiceId)) return null;
  const db = supabase as Client;
  const inv = (
    await db
      .from(kind === 'lab' ? 'lab_invoices' : 'pharmacy_invoices')
      .select(
        'id, invoice_number, invoice_date, status, patient_id, patient_name_ar, doctor_id, line_items, subtotal_egp, discount_egp, insurance_covered, patient_pays_egp, notes_ar'
      )
      .eq('id', invoiceId)
      .eq('tenant_id', tenantId)
      .maybeSingle()
  ).data as Row | null;
  if (!inv) return null;

  const nobody = Promise.resolve({ data: null as unknown });
  const [tenantRes, doctorRes, patientRes] = await Promise.all([
    db.from('tenants').select('name_ar, address_ar, phone, logo_url').eq('id', tenantId).maybeSingle(),
    inv.doctor_id ? db.from('doctors').select('name_ar, title_ar').eq('id', inv.doctor_id).maybeSingle() : nobody,
    inv.patient_id ? db.from('patients').select('phone_number').eq('id', inv.patient_id).maybeSingle() : nobody,
  ]);
  const tenant = one(tenantRes.data);
  const doctor = one(doctorRes.data);
  const status = inv.status as Receipt['status'];
  const patientPays = num(inv.patient_pays_egp);
  const paid = status === 'paid' ? patientPays : 0;

  return {
    id: inv.id as string,
    invoice_number: text(inv.invoice_number) ?? (inv.id as string).slice(0, 8),
    invoice_date: String(inv.invoice_date ?? ''),
    status,
    patient_name: text(inv.patient_name_ar) ?? '—',
    patient_phone: text(one(patientRes.data)?.phone_number),
    doctor_name: doctor ? [text(doctor.title_ar) ?? 'د.', text(doctor.name_ar)].filter(Boolean).join(' ') : null,
    clinic_name: text(tenant?.name_ar),
    clinic_address: text(tenant?.address_ar),
    clinic_phone: text(tenant?.phone),
    clinic_logo_url: text(tenant?.logo_url),
    visit_type: null,
    lines: receiptLines(inv.line_items),
    subtotal_egp: num(inv.subtotal_egp),
    discount_egp: num(inv.discount_egp),
    discount_reason: null,
    insurance_egp: num(inv.insurance_covered),
    patient_pays_egp: patientPays,
    paid_egp: paid,
    remaining_egp: status === 'cancelled' ? 0 : round(patientPays - paid),
    payments: [],
    notes: text(inv.notes_ar),
  };
}

const LABELS = {
  receipt:     { ar: 'إيصال', en: 'Receipt' },
  number:      { ar: 'رقم الفاتورة', en: 'Invoice no.' },
  date:        { ar: 'التاريخ', en: 'Date' },
  patient:     { ar: 'المريض', en: 'Patient' },
  phone:       { ar: 'التليفون', en: 'Phone' },
  doctor:      { ar: 'الطبيب', en: 'Doctor' },
  visitType:   { ar: 'نوع الكشف', en: 'Visit type' },
  item:        { ar: 'البند', en: 'Item' },
  qty:         { ar: 'العدد', en: 'Qty' },
  price:       { ar: 'السعر', en: 'Price' },
  total:       { ar: 'الإجمالي', en: 'Total' },
  subtotal:    { ar: 'المجموع', en: 'Subtotal' },
  discount:    { ar: 'خصم', en: 'Discount' },
  insurance:   { ar: 'على التأمين', en: 'Covered by insurance' },
  patientPays: { ar: 'المطلوب من المريض', en: 'Patient pays' },
  paid:        { ar: 'المدفوع', en: 'Paid' },
  remaining:   { ar: 'الباقي', en: 'Balance due' },
  payments:    { ar: 'الدفعات', en: 'Payments' },
  notes:       { ar: 'ملاحظات', en: 'Notes' },
  egp:         { ar: 'ج.م', en: 'EGP' },
  print:       { ar: 'طباعة', en: 'Print' },
  back:        { ar: 'رجوع', en: 'Back' },
  thanks:      { ar: 'مع تمنياتنا بالشفاء العاجل', en: 'Wishing you a speedy recovery' },
  notFound:    { ar: 'الفاتورة دي مش موجودة', en: 'That invoice was not found' },
} as const;

const STATUS = {
  draft:     { ar: 'مسودة', en: 'Draft' },
  issued:    { ar: 'غير مدفوعة', en: 'Unpaid' },
  paid:      { ar: 'مدفوعة', en: 'Paid' },
  cancelled: { ar: 'ملغاة', en: 'Cancelled' },
} as const;

const METHODS: Record<string, { ar: string; en: string }> = {
  cash: { ar: 'كاش', en: 'Cash' },
  card: { ar: 'فيزا', en: 'Card' },
  insurance: { ar: 'تأمين', en: 'Insurance' },
  bank_transfer: { ar: 'تحويل بنكي', en: 'Bank transfer' },
  partial_insurance: { ar: 'تأمين جزئي', en: 'Part insurance' },
};

export type ReceiptLang = 'ar' | 'en';
export type ReceiptLabel = keyof typeof LABELS;

export const receiptLabel = (key: ReceiptLabel, lang: ReceiptLang): string => LABELS[key][lang];
export const receiptStatus = (status: Receipt['status'], lang: ReceiptLang): string => STATUS[status]?.[lang] ?? status;
export const receiptMethod = (method: string | null, lang: ReceiptLang): string =>
  method ? (METHODS[method]?.[lang] ?? method) : '—';
export const receiptMoney = (amount: number, lang: ReceiptLang): string =>
  `${amount.toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US', { maximumFractionDigits: 2 })} ${LABELS.egp[lang]}`;
/** invoice_date / payment_date are plain calendar days. */
export const receiptDate = (day: string, lang: ReceiptLang): string =>
  /^\d{4}-\d{2}-\d{2}/.test(day)
    ? new Date(`${day.slice(0, 10)}T00:00:00Z`).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-GB', {
        timeZone: 'UTC',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : day;
