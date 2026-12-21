import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin, requireClinicAccess } from '@/lib/auth/api-auth';
import { createAdminClient } from '@/lib/supabase/server';
import { PACKAGE_COLUMNS, cleanPackageInput } from '@/lib/clinic/packages';

export const dynamic = 'force-dynamic';

const OWNER_ROLES = ['clinic_owner', 'platform_admin'];

/** GET /api/admin/packages — the clinic's package catalogue and its staff discount limit (owner). */
export async function GET(request: NextRequest) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;
  const { admin } = authResult;
  const clinicCheck = requireClinicAccess(admin);
  if (clinicCheck) return clinicCheck;
  if (!OWNER_ROLES.includes(admin.role)) {
    return NextResponse.json({ error: 'الباقات والخصومات لصاحب العيادة بس.' }, { status: 403 });
  }
  const tenantId = admin.tenant_id;
  if (!tenantId) return NextResponse.json({ error: 'Tenant ID required' }, { status: 400 });

  const supabase = createAdminClient();
  const [{ data: packages, error }, { data: config }] = await Promise.all([
    supabase.from('clinic_packages').select(PACKAGE_COLUMNS).eq('tenant_id', tenantId).order('created_at', { ascending: true }),
    supabase.from('tenant_config').select('staff_discount_max_pct').eq('tenant_id', tenantId).maybeSingle(),
  ]);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({
    packages: (packages ?? []).map((p) => ({ ...p, price_egp: Number(p.price_egp) })),
    staff_discount_max_pct: Number(config?.staff_discount_max_pct ?? 0),
  });
}

/** POST /api/admin/packages — add a package to the catalogue (owner). */
export async function POST(request: NextRequest) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;
  const { admin } = authResult;
  const clinicCheck = requireClinicAccess(admin);
  if (clinicCheck) return clinicCheck;
  if (!OWNER_ROLES.includes(admin.role)) {
    return NextResponse.json({ error: 'الباقات والخصومات لصاحب العيادة بس.' }, { status: 403 });
  }
  const tenantId = admin.tenant_id;
  if (!tenantId) return NextResponse.json({ error: 'Tenant ID required' }, { status: 400 });

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const input = cleanPackageInput(body);
  if (!input.ok) return NextResponse.json({ error: input.error }, { status: 400 });

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('clinic_packages')
    .insert({ tenant_id: tenantId, ...input.value })
    .select(PACKAGE_COLUMNS)
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ package: { ...data, price_egp: Number(data.price_egp) } });
}

/** PUT /api/admin/packages — { staff_discount_max_pct }: how far staff other than the owner may discount. */
export async function PUT(request: NextRequest) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;
  const { admin } = authResult;
  const clinicCheck = requireClinicAccess(admin);
  if (clinicCheck) return clinicCheck;
  if (!OWNER_ROLES.includes(admin.role)) {
    return NextResponse.json({ error: 'الباقات والخصومات لصاحب العيادة بس.' }, { status: 403 });
  }
  const tenantId = admin.tenant_id;
  if (!tenantId) return NextResponse.json({ error: 'Tenant ID required' }, { status: 400 });

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const pct = Number(body.staff_discount_max_pct);
  if (!Number.isInteger(pct) || pct < 0 || pct > 100) {
    return NextResponse.json({ error: 'النسبة لازم تكون من 0 إلى 100.' }, { status: 400 });
  }

  const supabase = createAdminClient();
  const { error } = await supabase.from('tenant_config').update({ staff_discount_max_pct: pct }).eq('tenant_id', tenantId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ staff_discount_max_pct: pct });
}
