/**
 * Invoices of a lab or a pharmacy (migration 100). Both work the same way, so
 * the routes under /api/admin/lab/invoices and /api/admin/pharmacy/invoices
 * only say which one they are.
 */
import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin } from '@/lib/auth/api-auth';
import type { AdminUser } from '@/lib/auth/types';
import { createAdminClient } from '@/lib/supabase/server';
import { clinicToday } from '@/lib/clinic/today';
import { INVOICE_PROBLEMS, checkInvoice } from '@triaji/shared/lib/billing/provider-invoice';

export type ProviderKind = 'lab' | 'pharmacy';
export type CollectMethod = 'cash' | 'card' | 'bank_transfer';

/** Who may see and make invoices — the same roles as the «الفواتير» menu item. */
const ROLES: Record<ProviderKind, string[]> = {
  lab: ['lab_owner', 'lab_billing', 'platform_admin'],
  pharmacy: ['pharmacy_owner', 'pharmacy_billing', 'platform_admin'],
};
export const canBill = (kind: ProviderKind, role: string) => ROLES[kind].includes(role);

const METHODS: CollectMethod[] = ['cash', 'card', 'bank_transfer'];
const COLUMNS =
  'id, routing_id, invoice_number, invoice_date, status, patient_name_ar, line_items, subtotal_egp, discount_egp, insurance_covered, patient_pays_egp, payment_method, paid_at, collected_by_name, notes_ar';
export const TABLE = { lab: 'lab_invoices', pharmacy: 'pharmacy_invoices' } as const;
const MAX_LIST = 1000;

type Supabase = ReturnType<typeof createAdminClient>;
type Row = Record<string, unknown>;

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const round2 = (n: number) => Math.round(n * 100) / 100;
const one = (v: unknown): Row | null => ((Array.isArray(v) ? v[0] : v) as Row | undefined) ?? null;
const list = (v: unknown): Row[] => (Array.isArray(v) ? (v as Row[]) : []);
const isUuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export interface ProviderInvoice {
  id: string;
  invoice_number: string;
  invoice_date: string;
  status: 'draft' | 'issued' | 'paid' | 'cancelled';
  patient_name: string;
  items: string;
  subtotal: number;
  insurance: number;
  patient_pays: number;
  payment_method: string | null;
  paid_on: string | null;
}

const toInvoice = (r: Row): ProviderInvoice => ({
  id: r.id as string,
  invoice_number: r.invoice_number as string,
  invoice_date: r.invoice_date as string,
  status: r.status as ProviderInvoice['status'],
  patient_name: r.patient_name_ar as string,
  items: list(r.line_items).map((l) => l.description).filter(Boolean).join('، '),
  subtotal: num(r.subtotal_egp),
  insurance: num(r.insurance_covered),
  patient_pays: num(r.patient_pays_egp),
  payment_method: (r.payment_method as string | null) ?? null,
  paid_on: r.paid_at ? clinicToday(new Date(r.paid_at as string)) : null,
});

export async function access(
  request: NextRequest,
  kind: ProviderKind,
): Promise<{ admin: AdminUser; tenantId: string; db: Supabase } | NextResponse> {
  const auth = await authenticateAdmin(request);
  if (auth instanceof NextResponse) return auth;
  const { admin } = auth;
  if (!canBill(kind, admin.role)) return bad('مالكش صلاحية على الفواتير.', 403);
  if (!admin.tenant_id) return bad(kind === 'lab' ? 'لا يوجد معمل مرتبط بحسابك' : 'لا توجد صيدلية مرتبطة بحسابك');
  return { admin, tenantId: admin.tenant_id, db: createAdminClient() };
}

export function failure(kind: ProviderKind, where: string, err: unknown): NextResponse {
  console.error(`[${kind}-invoices] ${where} failed:`, err instanceof Error ? err.message : err);
  return bad('حصل خطأ، حاول تاني.', 500);
}

/**
 * GET ?date=YYYY-MM-DD — that day's invoices, what was collected that day (an
 * older invoice paid that day counts), and every invoice still unpaid.
 */
export async function listInvoices(request: NextRequest, kind: ProviderKind): Promise<NextResponse> {
  const a = await access(request, kind);
  if (a instanceof NextResponse) return a;
  const date = request.nextUrl.searchParams.get('date') ?? clinicToday();
  const at = Date.parse(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(at)) return bad('التاريخ غير صحيح.');
  const table = () => a.db.from(TABLE[kind]).select(COLUMNS).eq('tenant_id', a.tenantId);

  try {
    const [day, unpaid, paid] = await Promise.all([
      table().eq('invoice_date', date).order('created_at', { ascending: false }).limit(MAX_LIST),
      table().eq('status', 'issued').order('invoice_date', { ascending: true }).limit(MAX_LIST),
      // A little wider than the day in UTC; the Cairo day is picked below.
      table()
        .eq('status', 'paid')
        .gte('paid_at', new Date(at - 86_400_000).toISOString())
        .lte('paid_at', new Date(at + 2 * 86_400_000).toISOString())
        .limit(MAX_LIST),
    ]);
    const error = day.error ?? unpaid.error ?? paid.error;
    if (error) throw new Error(error.message);

    const byMethod = new Map<string, { count: number; total: number }>();
    for (const inv of ((paid.data ?? []) as Row[]).map(toInvoice)) {
      if (inv.paid_on !== date || inv.patient_pays <= 0) continue;
      const m = byMethod.get(inv.payment_method ?? 'online') ?? { count: 0, total: 0 };
      byMethod.set(inv.payment_method ?? 'online', { count: m.count + 1, total: round2(m.total + inv.patient_pays) });
    }
    return NextResponse.json({
      invoices: ((day.data ?? []) as Row[]).map(toInvoice),
      unpaid: ((unpaid.data ?? []) as Row[]).map(toInvoice),
      collected: [...byMethod].map(([method, v]) => ({ method, ...v })),
    });
  } catch (err) {
    return failure(kind, 'list', err);
  }
}

export interface InvoiceOrder {
  id: string;
  patient_name: string;
  doctor_name: string | null;
  date: string;
  lines: { description: string; unit_price_egp: number | null }[];
}
export interface InvoiceOptions {
  orders: InvoiceOrder[];
  prices: { name: string; price: number | null }[];
}

const key = (v: unknown) => String(v ?? '').trim().toLowerCase();

/** GET /options — the price list, and orders (or prescriptions) with no invoice yet. */
export async function invoiceOptions(request: NextRequest, kind: ProviderKind): Promise<NextResponse> {
  const a = await access(request, kind);
  if (a instanceof NextResponse) return a;
  const lab = kind === 'lab';
  try {
    const [catalog, orders] = await Promise.all([
      lab
        ? a.db
            .from('lab_services')
            .select('name_ar, name_en, price_egp, urgent_price_egp')
            .eq('tenant_id', a.tenantId)
            .eq('is_active', true)
            .order('sort_order')
            .limit(MAX_LIST)
        : a.db
            .from('pharmacy_medications')
            .select('name_ar:drug_name_ar, name_en:drug_name_en, strength, price_egp')
            .eq('tenant_id', a.tenantId)
            .eq('is_active', true)
            .order('sort_order')
            .limit(MAX_LIST),
      lab
        ? a.db
            .from('lab_order_routing')
            .select(
              'id, created_at, is_urgent, patients:patient_id(name_ar), doctors:doctor_id(name_ar), health_records!lab_order_routing_health_record_id_fkey(lab_order_items(test_name_ar, test_name_en, urgency, sort_order), imaging_order_items(modality_ar, body_region_ar, urgency, sort_order))',
            )
            .eq('lab_tenant_id', a.tenantId)
            .neq('status', 'cancelled')
            .order('created_at', { ascending: false })
            .limit(200)
        : a.db
            .from('prescription_routing')
            .select(
              'id, created_at, patients:patient_id(name_ar), doctors:doctor_id(name_ar), health_records(prescription_items(drug_name_ar, drug_name_en, sort_order))',
            )
            .eq('pharmacy_tenant_id', a.tenantId)
            .neq('status', 'cancelled')
            .order('created_at', { ascending: false })
            .limit(200),
    ]);
    const error = catalog.error ?? orders.error;
    if (error) throw new Error(error.message);

    const rows = (orders.data ?? []) as unknown as Row[];
    const billed = new Set<string>();
    if (rows.length > 0) {
      const { data, error: billedError } = await a.db
        .from(TABLE[kind])
        .select('routing_id')
        .eq('tenant_id', a.tenantId)
        .neq('status', 'cancelled')
        .in('routing_id', rows.map((r) => r.id as string));
      if (billedError) throw new Error(billedError.message);
      for (const r of data ?? []) billed.add(r.routing_id as string);
    }

    const services = (catalog.data ?? []) as unknown as Row[];
    const label = (s: Row) => [s.name_ar, s.strength].filter(Boolean).join(' ');
    // A name on the list twice (two strengths) has no single price: leave it to the desk.
    const priceOf = (urgent: boolean, ...names: unknown[]): number | null => {
      const wanted = names.map(key).filter(Boolean);
      const hits = services.filter((s) => wanted.some((n) => n === key(s.name_ar) || n === key(s.name_en) || n === key(label(s))));
      if (hits.length !== 1) return null;
      const s = hits[0]!;
      const price = urgent && s.urgent_price_egp != null ? s.urgent_price_egp : s.price_egp;
      return price == null ? null : num(price);
    };
    const sorted = (v: unknown) => list(v).sort((x, y) => num(x.sort_order) - num(y.sort_order));

    const result: InvoiceOptions = {
      orders: rows
        .filter((r) => !billed.has(r.id as string))
        .map((r) => {
          const record = one(r.health_records);
          const urgent = (i: Row) => r.is_urgent === true || (i.urgency != null && i.urgency !== 'routine');
          const lines = lab
            ? [
                ...sorted(record?.lab_order_items).map((i) => ({
                  description: String(i.test_name_ar),
                  unit_price_egp: priceOf(urgent(i), i.test_name_ar, i.test_name_en),
                })),
                ...sorted(record?.imaging_order_items).map((i) => {
                  const name = `${i.modality_ar} ${i.body_region_ar}`;
                  return { description: name, unit_price_egp: priceOf(urgent(i), name) };
                }),
              ]
            : sorted(record?.prescription_items).map((i) => ({
                description: String(i.drug_name_ar),
                unit_price_egp: priceOf(false, i.drug_name_ar, i.drug_name_en),
              }));
          return {
            id: r.id as string,
            patient_name: (one(r.patients)?.name_ar as string | undefined) ?? '',
            doctor_name: (one(r.doctors)?.name_ar as string | undefined) ?? null,
            date: clinicToday(new Date(r.created_at as string)),
            lines,
          };
        }),
      prices: services.map((s) => ({ name: label(s), price: s.price_egp == null ? null : num(s.price_egp) })),
    };
    return NextResponse.json(result);
  } catch (err) {
    return failure(kind, 'options', err);
  }
}

/**
 * POST — issue an invoice. { patient_name?, routing_id?, lines, discount_egp,
 * insurance_covered, notes, collect: 'cash' | 'card' | 'bank_transfer' | null }
 * With `routing_id` the patient and doctor come from the order itself.
 */
export async function createInvoice(request: NextRequest, kind: ProviderKind): Promise<NextResponse> {
  const a = await access(request, kind);
  if (a instanceof NextResponse) return a;
  try {
    const body = (await request.json().catch(() => ({}))) as Row;
    const checked = checkInvoice({ lines: body.lines, discount: body.discount_egp, insurance: body.insurance_covered });
    if (!checked.ok) return bad(INVOICE_PROBLEMS[checked.problem]);
    const collect = body.collect ?? null;
    if (collect !== null && !METHODS.includes(collect as CollectMethod)) return bad('اختار طريقة الدفع.');

    let patientName = typeof body.patient_name === 'string' ? body.patient_name.trim().slice(0, 120) : '';
    let order: Row | null = null;
    if (body.routing_id != null) {
      if (!isUuid(body.routing_id)) return bad('الطلب ده مش موجود.', 404);
      const lab = kind === 'lab';
      const { data, error } = await a.db
        .from(lab ? 'lab_order_routing' : 'prescription_routing')
        .select('id, patient_id, doctor_id, patients:patient_id(name_ar)')
        .eq('id', body.routing_id)
        .eq(lab ? 'lab_tenant_id' : 'pharmacy_tenant_id', a.tenantId)
        .neq('status', 'cancelled')
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return bad('الطلب ده مش موجود أو ملغي.', 404);
      order = data as unknown as Row;
      patientName = (one(order.patients)?.name_ar as string | undefined)?.trim() || patientName;
    }
    if (!patientName) return bad('اكتب اسم المريض.');

    // Nothing left for the patient to pay means nothing to collect.
    const settled = checked.totals.patientPays === 0;
    const paid = settled || collect !== null;
    const row = {
      tenant_id: a.tenantId,
      routing_id: (order?.id as string | undefined) ?? null,
      patient_id: (order?.patient_id as string | undefined) ?? null,
      doctor_id: (order?.doctor_id as string | undefined) ?? null,
      patient_name_ar: patientName,
      invoice_date: clinicToday(),
      line_items: checked.lines,
      subtotal_egp: checked.totals.subtotal,
      discount_egp: checked.discount,
      insurance_covered: checked.insurance,
      patient_pays_egp: checked.totals.patientPays,
      status: paid ? 'paid' : 'issued',
      payment_method: settled ? (checked.insurance > 0 ? 'insurance' : null) : collect,
      paid_at: paid ? new Date().toISOString() : null,
      collected_by_name: paid && !settled ? (a.admin.name ?? null) : null,
      notes_ar: typeof body.notes === 'string' ? body.notes.trim().slice(0, 1000) || null : null,
      created_by: a.admin.id,
    };

    for (let attempt = 0; attempt < 5; attempt++) {
      const { data: number, error: numberError } = await a.db.rpc('next_provider_invoice_number', {
        p_kind: kind,
        p_tenant_id: a.tenantId,
      });
      if (numberError) throw new Error(numberError.message);
      const { data, error } = await a.db.from(TABLE[kind]).insert({ ...row, invoice_number: number }).select(COLUMNS).single();
      if (!error) return NextResponse.json({ invoice: toInvoice(data as Row) }, { status: 201 });
      if (error.code !== '23505') throw new Error(error.message);
      if (error.message.includes('one_per_order')) return bad('الطلب ده اتعمل له فاتورة قبل كده.', 409);
      // Another desk took this number a moment ago: ask for the next one.
    }
    throw new Error('no free invoice number');
  } catch (err) {
    return failure(kind, 'create', err);
  }
}

/** PATCH /[id] — { action: 'collect', method } or { action: 'cancel' }; unpaid invoices only. */
export async function updateInvoice(request: NextRequest, kind: ProviderKind, id: string): Promise<NextResponse> {
  const a = await access(request, kind);
  if (a instanceof NextResponse) return a;
  if (!isUuid(id)) return bad('الفاتورة دي مش موجودة.', 404);
  try {
    const body = (await request.json().catch(() => ({}))) as Row;
    let update: Row;
    if (body.action === 'collect') {
      if (!METHODS.includes(body.method as CollectMethod)) return bad('اختار طريقة الدفع.');
      update = {
        status: 'paid',
        payment_method: body.method,
        paid_at: new Date().toISOString(),
        collected_by_name: a.admin.name ?? null,
      };
    } else if (body.action === 'cancel') {
      update = { status: 'cancelled' };
    } else {
      return bad('الطلب غير مفهوم.');
    }

    // Only while it is still unpaid, so a double click or a second desk can't act twice.
    // Money the insurer paid on it has to be undone first.
    const { data, error } = await a.db
      .from(TABLE[kind])
      .update(update)
      .eq('id', id)
      .eq('tenant_id', a.tenantId)
      .eq('status', 'issued')
      .lte('insurance_paid_egp', body.action === 'cancel' ? 0 : 1e9)
      .select(COLUMNS)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (data) return NextResponse.json({ invoice: toInvoice(data as Row) });

    const { data: now } = await a.db.from(TABLE[kind]).select('status').eq('id', id).eq('tenant_id', a.tenantId).maybeSingle();
    if (!now) return bad('الفاتورة دي مش موجودة.', 404);
    if (now.status === 'issued') return bad('شركة التأمين سددت على الفاتورة دي — امسح السداد من صفحة التأمين الأول.', 409);
    return bad(now.status === 'paid' ? 'الفاتورة دي اتحصّلت قبل كده.' : 'الفاتورة دي ملغية.', 409);
  } catch (err) {
    return failure(kind, 'update', err);
  }
}
