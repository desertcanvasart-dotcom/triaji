import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorAccount, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { isAt, onlyAt, reportPlaces } from '@/lib/doctor/work-place';

export const dynamic = 'force-dynamic';

/**
 * GET /api/doctor/reports/details — the row-by-row reports under التقارير.
 * Doctor only (like the reports page).
 *
 *   kind=visits       one row per invoice in the range (invoice_date): patient,
 *                     visit type, status, billed, due from the patient, collected
 *                     so far, insurance share and insurer. Filters: q (patient
 *                     name or invoice number), status, insurer (id).
 *   kind=collections  one row per patient payment in the range (payment_date),
 *                     with who took it, plus a total per person.
 *
 * location=<id> narrows either one to one of the doctor's clinics.
 * format=csv returns the same rows as a CSV file (UTF-8 with BOM, for Excel).
 */

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 366;
const PAGE = 1000;
const MAX_ROWS = 10_000;
const STATUSES = ['draft', 'issued', 'paid', 'cancelled'] as const;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const T = {
  unauthorized: { ar: 'سجّل دخولك الأول', en: 'Please sign in' },
  range: { ar: 'اختار فترة صحيحة (لحد سنة)', en: 'Choose a valid range (up to a year)' },
  clinic: { ar: 'العيادة دي مش موجودة', en: 'That clinic was not found' },
  failed: { ar: 'حصل خطأ، حاول تاني', en: 'Something went wrong, please try again' },
} as const;

const STATUS_AR: Record<string, string> = { draft: 'مسودة', issued: 'مستحقة', paid: 'مدفوعة', cancelled: 'ملغية' };
const STATUS_EN: Record<string, string> = { draft: 'Draft', issued: 'Due', paid: 'Paid', cancelled: 'Cancelled' };
const METHOD_AR: Record<string, string> = {
  cash: 'كاش',
  card: 'فيزا',
  insurance: 'تأمين',
  bank_transfer: 'تحويل بنكي',
  partial_insurance: 'تأمين جزئي',
};
const METHOD_EN: Record<string, string> = {
  cash: 'Cash',
  card: 'Card',
  insurance: 'Insurance',
  bank_transfer: 'Bank transfer',
  partial_insurance: 'Part insurance',
};

const num = (v: unknown): number => {
  const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : 0;
  return Number.isFinite(n) ? n : 0;
};
const round = (n: number): number => Math.round(n * 100) / 100;
const one = <X,>(v: X | X[] | null | undefined): X | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

type Row = Record<string, unknown>;
type Page = PromiseLike<{ data: unknown; error: { message: string } | null }>;

async function fetchAll(page: (from: number, to: number) => Page): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const batch = (data as Row[] | null) ?? [];
    rows.push(...batch);
    if (batch.length < PAGE) break;
  }
  return rows;
}

function csv(header: string[], rows: (string | number | null)[][]): string {
  const cell = (v: string | number | null) => {
    const s = v === null || v === undefined ? '' : String(v);
    // A leading = + - @ would be read as a formula by Excel.
    const safe = /^[=+\-@]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return '\uFEFF' + [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

function csvResponse(name: string, body: string): NextResponse {
  return new NextResponse(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${name}"`,
      'Cache-Control': 'no-store',
    },
  });
}

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const locale = sp.get('locale') === 'en' ? 'en' : 'ar';
  try {
    const account = await authenticateDoctorAccount(request, { requireVerified: true });
    if (!account) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });

    const from = sp.get('from') ?? '';
    const to = sp.get('to') ?? '';
    if (!DAY_RE.test(from) || !DAY_RE.test(to)) return NextResponse.json({ error: T.range[locale] }, { status: 400 });
    const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;
    if (days < 1 || days > MAX_DAYS) return NextResponse.json({ error: T.range[locale] }, { status: 400 });

    const kind = sp.get('kind') === 'collections' ? 'collections' : 'visits';
    const asCsv = sp.get('format') === 'csv';
    if (!account.doctor_id) return NextResponse.json(kind === 'visits' ? { rows: [], totals: null } : { rows: [], by_collector: [] });
    const doctorId = account.doctor_id;
    const supabase = getDoctorServiceClient();
    const picked = await reportPlaces(supabase, doctorId, sp.get('location'));
    if (!picked) return NextResponse.json({ error: T.clinic[locale] }, { status: 400 });
    const { at, places } = picked;
    // The clinic column: only when there is more than one to tell apart.
    const several = places.length > 1;
    const mainPlace = places.find((p) => p.is_main) ?? null;
    const placeName = (id: unknown): string | null => {
      if (!several) return null;
      const p = places.find((x) => x.id === id) ?? mainPlace;
      return p ? (locale === 'en' ? p.name_en || p.name_ar : p.name_ar) : null;
    };

    if (kind === 'collections') {
      const allPayments = await fetchAll((a, b) =>
        supabase
          .from('clinic_invoice_payments')
          .select(
            'id, amount_egp, payment_method, payment_date, paid_at, collected_by_name, clinic_invoices!inner(doctor_id, status, invoice_number, patient_name_ar, location_id)'
          )
          .eq('clinic_invoices.doctor_id', doctorId)
          .neq('clinic_invoices.status', 'cancelled')
          .gte('payment_date', from)
          .lte('payment_date', to)
          .order('paid_at', { ascending: false })
          .range(a, b)
      );
      const payments = allPayments.filter((p) =>
        isAt((one(p['clinic_invoices'] as Row | Row[] | null)?.['location_id'] as string | null) ?? null, at)
      );
      const unknownName = locale === 'ar' ? 'مش مسجّل' : 'Not recorded';
      const rows = payments.map((p) => {
        const inv = one(p['clinic_invoices'] as Row | Row[] | null);
        return {
          id: p['id'] as string,
          payment_date: p['payment_date'] as string,
          amount_egp: round(num(p['amount_egp'])),
          method: (p['payment_method'] as string | null) ?? 'cash',
          collected_by: ((p['collected_by_name'] as string | null) ?? '').trim() || null,
          patient_name: (inv?.['patient_name_ar'] as string | null) ?? null,
          invoice_number: (inv?.['invoice_number'] as string | null) ?? null,
          clinic: placeName(inv?.['location_id']),
        };
      });
      const byPerson = new Map<string, { name: string | null; count: number; total_egp: number }>();
      for (const r of rows) {
        const key = r.collected_by ?? '';
        const cur = byPerson.get(key) ?? { name: r.collected_by, count: 0, total_egp: 0 };
        cur.count += 1;
        cur.total_egp = round(cur.total_egp + r.amount_egp);
        byPerson.set(key, cur);
      }
      const by_collector = [...byPerson.values()].sort((x, y) => y.total_egp - x.total_egp);

      if (asCsv) {
        const M = locale === 'ar' ? METHOD_AR : METHOD_EN;
        const header =
          locale === 'ar'
            ? ['التاريخ', 'المريض', 'رقم الفاتورة', 'المبلغ (ج.م)', 'طريقة الدفع', 'حصّلها']
            : ['Date', 'Patient', 'Invoice', 'Amount (EGP)', 'Method', 'Taken by'];
        return csvResponse(
          `collections-${from}-to-${to}.csv`,
          csv(
            several ? [...header, locale === 'ar' ? 'العيادة' : 'Clinic'] : header,
            rows.map((r) => [
              r.payment_date,
              r.patient_name,
              r.invoice_number,
              r.amount_egp,
              M[r.method] ?? r.method,
              r.collected_by ?? unknownName,
              ...(several ? [r.clinic] : []),
            ])
          )
        );
      }
      return NextResponse.json({ rows, by_collector });
    }

    // kind = visits
    const status = sp.get('status') ?? '';
    const insurer = sp.get('insurer') ?? '';
    const q = (sp.get('q') ?? '').trim().slice(0, 60).replace(/[%,().*]/g, ' ').trim();

    const invoices = await fetchAll((a, b) => {
      let query = supabase
        .from('clinic_invoices')
        .select(
          'id, invoice_date, invoice_number, patient_name_ar, status, subtotal_egp, discount_egp, insurance_covered, patient_pays_egp, visit_type_id, insurer_id, location_id'
        )
        .eq('doctor_id', doctorId)
        .gte('invoice_date', from)
        .lte('invoice_date', to);
      if ((STATUSES as readonly string[]).includes(status)) query = query.eq('status', status);
      if (UUID_RE.test(insurer)) query = query.eq('insurer_id', insurer);
      if (q) query = query.or(`patient_name_ar.ilike.*${q}*,invoice_number.ilike.*${q}*`);
      return onlyAt(query, at).order('invoice_date', { ascending: false }).order('invoice_number', { ascending: false }).range(a, b);
    });

    const ids = invoices.map((i) => i['id'] as string);
    const typeIds = [...new Set(invoices.map((i) => i['visit_type_id'] as string | null).filter(Boolean))] as string[];
    const insurerIds = [...new Set(invoices.map((i) => i['insurer_id'] as string | null).filter(Boolean))] as string[];

    const paid = new Map<string, number>();
    for (let i = 0; i < ids.length; i += 200) {
      const chunk = ids.slice(i, i + 200);
      const { data, error } = await supabase
        .from('clinic_invoice_payments')
        .select('invoice_id, amount_egp')
        .in('invoice_id', chunk);
      if (error) throw new Error(error.message);
      for (const p of data ?? []) paid.set(p.invoice_id as string, (paid.get(p.invoice_id as string) ?? 0) + num(p.amount_egp));
    }
    const [typesRes, insurersRes, allInsurersRes] = await Promise.all([
      typeIds.length
        ? supabase.from('doctor_visit_types').select('id, name').in('id', typeIds)
        : Promise.resolve({ data: [] as Row[], error: null }),
      insurerIds.length
        ? supabase.from('doctor_insurers').select('id, name').in('id', insurerIds)
        : Promise.resolve({ data: [] as Row[], error: null }),
      // For the insurer filter: the doctor's whole list (missing before migration 088).
      supabase.from('doctor_insurers').select('id, name').eq('doctor_id', doctorId).order('name'),
    ]);
    const typeName = new Map((typesRes.data ?? []).map((r) => [r['id'] as string, r['name'] as string]));
    const insurerName = new Map((insurersRes.data ?? []).map((r) => [r['id'] as string, r['name'] as string]));

    const rows = invoices.map((i) => {
      const id = i['id'] as string;
      const due = round(num(i['patient_pays_egp']));
      const collected = round(paid.get(id) ?? 0);
      const cancelled = i['status'] === 'cancelled';
      return {
        id,
        invoice_date: i['invoice_date'] as string,
        invoice_number: i['invoice_number'] as string,
        patient_name: (i['patient_name_ar'] as string | null) ?? null,
        visit_type: typeName.get(i['visit_type_id'] as string) ?? null,
        status: i['status'] as string,
        billed_egp: round(num(i['subtotal_egp']) - num(i['discount_egp'])),
        due_egp: due,
        collected_egp: collected,
        remaining_egp: cancelled ? 0 : round(Math.max(0, due - collected)),
        insurance_egp: round(num(i['insurance_covered'])),
        insurer: insurerName.get(i['insurer_id'] as string) ?? null,
        clinic: placeName(i['location_id']),
      };
    });
    const live = rows.filter((r) => r.status !== 'cancelled');
    const totals = {
      count: live.length,
      billed_egp: round(live.reduce((s, r) => s + r.billed_egp, 0)),
      due_egp: round(live.reduce((s, r) => s + r.due_egp, 0)),
      collected_egp: round(live.reduce((s, r) => s + r.collected_egp, 0)),
      remaining_egp: round(live.reduce((s, r) => s + r.remaining_egp, 0)),
      insurance_egp: round(live.reduce((s, r) => s + r.insurance_egp, 0)),
    };

    if (asCsv) {
      const S = locale === 'ar' ? STATUS_AR : STATUS_EN;
      const header =
        locale === 'ar'
          ? ['التاريخ', 'رقم الفاتورة', 'المريض', 'نوع الكشف', 'الحالة', 'الإجمالي بعد الخصم', 'المطلوب من المريض', 'المُحصّل', 'الباقي', 'حصة التأمين', 'شركة التأمين']
          : ['Date', 'Invoice', 'Patient', 'Visit type', 'Status', 'Billed after discount', 'Due from patient', 'Collected', 'Remaining', 'Insurance share', 'Insurer'];
      return csvResponse(
        `visits-${from}-to-${to}.csv`,
        csv(
          several ? [...header, locale === 'ar' ? 'العيادة' : 'Clinic'] : header,
          rows.map((r) => [
            r.invoice_date,
            r.invoice_number,
            r.patient_name,
            r.visit_type,
            S[r.status] ?? r.status,
            r.billed_egp,
            r.due_egp,
            r.collected_egp,
            r.remaining_egp,
            r.insurance_egp,
            r.insurer,
            ...(several ? [r.clinic] : []),
          ])
        )
      );
    }
    return NextResponse.json({
      rows,
      totals,
      insurers: allInsurersRes.error ? [] : (allInsurersRes.data ?? []).map((r) => ({ id: r['id'] as string, name: r['name'] as string })),
    });
  } catch (err) {
    console.error('[doctor/reports/details] failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}
