import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin, requireClinicAccess } from '@/lib/auth/api-auth';
import { createAdminClient } from '@/lib/supabase/server';
import { clinicToday } from '@/lib/clinic/today';
import { COLLECT_ROLES, PAYMENT_METHODS } from '@/lib/clinic/day';
import { PACKAGE_COLUMNS, PATIENT_PACKAGE_COLUMNS, patientPackages, toPatientPackage } from '@/lib/clinic/packages';
import { recordPayment, round2, validMoney } from '@/lib/clinic/payments';
import { normalizePatientPhone } from '@triaji/shared/constants/phone';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/day/packages?phone=…
 * What the desk needs to sell or use a package: the packages on sale, and the
 * ones this patient already bought.
 */
export async function GET(request: NextRequest) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;
  const { admin } = authResult;
  const clinicCheck = requireClinicAccess(admin);
  if (clinicCheck) return clinicCheck;
  const tenantId = admin.tenant_id;
  if (!tenantId) return NextResponse.json({ error: 'Tenant ID required' }, { status: 400 });

  const raw = request.nextUrl.searchParams.get('phone') ?? '';
  const phone = normalizePatientPhone(raw) ?? raw.trim();

  const supabase = createAdminClient();
  const [{ data: catalogue }, owned] = await Promise.all([
    supabase
      .from('clinic_packages')
      .select(PACKAGE_COLUMNS)
      .eq('tenant_id', tenantId)
      .eq('is_active', true)
      .order('created_at', { ascending: true }),
    phone ? patientPackages(supabase, tenantId, [phone]) : Promise.resolve([]),
  ]);

  return NextResponse.json({
    catalogue: (catalogue ?? []).map((p) => ({ ...p, price_egp: Number(p.price_egp) })),
    packages: owned,
  });
}

/**
 * POST /api/admin/day/packages
 * { package_id, patient_phone, patient_name, patient_id?, doctor_id, amount_egp?, payment_method? }
 * Sell a package to a patient: one invoice for its price (payable in parts,
 * `amount_egp` being what is paid now, possibly nothing) and the patient's
 * copy of the package with all its sessions unused.
 */
export async function POST(request: NextRequest) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;
  const { admin } = authResult;
  const clinicCheck = requireClinicAccess(admin);
  if (clinicCheck) return clinicCheck;
  if (!COLLECT_ROLES.includes(admin.role)) {
    return NextResponse.json({ error: 'حسابك مش مسموح له ببيع الباقات.' }, { status: 403 });
  }
  const tenantId = admin.tenant_id;
  if (!tenantId) return NextResponse.json({ error: 'Tenant ID required' }, { status: 400 });

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const packageId = typeof body.package_id === 'string' ? body.package_id : '';
  const doctorId = typeof body.doctor_id === 'string' ? body.doctor_id : '';
  const phone = normalizePatientPhone(body.patient_phone);
  const name = typeof body.patient_name === 'string' ? body.patient_name.trim().slice(0, 120) : '';
  const patientId = typeof body.patient_id === 'string' ? body.patient_id : null;
  const amount = body.amount_egp == null || body.amount_egp === '' ? 0 : round2(Number(body.amount_egp));
  const method = typeof body.payment_method === 'string' ? body.payment_method : 'cash';

  if (!packageId || !doctorId) return NextResponse.json({ error: 'package_id and doctor_id are required' }, { status: 400 });
  if (!phone) return NextResponse.json({ error: 'رقم هاتف المريض مطلوب ولازم يكون صحيح.' }, { status: 400 });
  if (!name) return NextResponse.json({ error: 'اسم المريض مطلوب.' }, { status: 400 });
  if (amount !== 0 && !validMoney(amount)) return NextResponse.json({ error: 'اكتب مبلغ صحيح.' }, { status: 400 });
  if (!PAYMENT_METHODS.some((m) => m.code === method)) {
    return NextResponse.json({ error: 'طريقة الدفع غير معروفة.' }, { status: 400 });
  }

  const supabase = createAdminClient();
  const [{ data: pkg }, { data: doctor }] = await Promise.all([
    supabase.from('clinic_packages').select(PACKAGE_COLUMNS).eq('id', packageId).eq('tenant_id', tenantId).maybeSingle(),
    supabase.from('doctors').select('id').eq('id', doctorId).eq('tenant_id', tenantId).maybeSingle(),
  ]);
  if (!pkg || !pkg.is_active) return NextResponse.json({ error: 'الباقة غير متاحة.' }, { status: 404 });
  if (!doctor) return NextResponse.json({ error: 'Doctor not found' }, { status: 404 });

  const price = Number(pkg.price_egp);
  if (amount > price) return NextResponse.json({ error: 'المدفوع أكبر من سعر الباقة.' }, { status: 400 });

  const today = clinicToday();
  let expiresOn: string | null = null;
  if (pkg.validity_days) {
    const [y, m, d] = today.split('-').map(Number) as [number, number, number];
    expiresOn = new Date(Date.UTC(y, m - 1, d + Number(pkg.validity_days))).toISOString().slice(0, 10);
  }

  const { data: invoiceNumber, error: rpcError } = await supabase.rpc('next_invoice_number', { p_tenant_id: tenantId });
  if (rpcError) {
    return NextResponse.json({ error: `Failed to generate invoice number: ${rpcError.message}` }, { status: 500 });
  }

  // A free package (price 0) has nothing to collect: its invoice is paid at once.
  const { data: invoice, error: invoiceError } = await supabase
    .from('clinic_invoices')
    .insert({
      tenant_id: tenantId,
      patient_name_ar: name,
      patient_id: patientId,
      doctor_id: doctorId,
      invoice_number: invoiceNumber,
      line_items: [{ description: `باقة: ${pkg.name} (${pkg.sessions_count} جلسة)`, qty: 1, unit_price_egp: price }],
      subtotal_egp: price,
      discount_egp: 0,
      insurance_covered: 0,
      patient_pays_egp: price,
      status: price === 0 ? 'paid' : 'issued',
      paid_at: price === 0 ? new Date().toISOString() : null,
      created_by: admin.id,
      invoice_date: today,
    })
    .select('id, invoice_number, status, patient_pays_egp')
    .single();
  if (invoiceError || !invoice) {
    return NextResponse.json({ error: invoiceError?.message ?? 'تعذّر إنشاء الفاتورة.' }, { status: 500 });
  }

  const { data: sold, error: soldError } = await supabase
    .from('clinic_patient_packages')
    .insert({
      tenant_id: tenantId,
      package_id: pkg.id,
      invoice_id: invoice.id,
      patient_id: patientId,
      patient_phone: phone,
      patient_name: name,
      name: pkg.name,
      sessions_total: pkg.sessions_count,
      price_egp: price,
      expires_on: expiresOn,
      sold_by: admin.id,
      sold_by_name: admin.name ?? null,
    })
    .select(PATIENT_PACKAGE_COLUMNS)
    .single();
  if (soldError || !sold) {
    // Do not leave an invoice for a package the patient never got.
    await supabase.from('clinic_invoices').update({ status: 'cancelled' }).eq('id', invoice.id);
    return NextResponse.json({ error: soldError?.message ?? 'تعذّر بيع الباقة.' }, { status: 500 });
  }

  let payment: unknown = null;
  if (amount > 0) {
    const result = await recordPayment(supabase, { tenantId, invoice, amount, method, admin });
    if (!result.ok) {
      // The package is sold and owed in full; only this payment failed.
      return NextResponse.json({ package: toPatientPackage(sold as Record<string, unknown>), payment_error: result.body }, { status: 207 });
    }
    payment = result.invoice;
  }

  return NextResponse.json({ package: toPatientPackage(sold as Record<string, unknown>), invoice: payment ?? { id: invoice.id, remaining_egp: price } });
}
