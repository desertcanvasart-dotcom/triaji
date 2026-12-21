import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin, requireClinicAccess } from '@/lib/auth/api-auth';
import { createAdminClient } from '@/lib/supabase/server';
import { PACKAGE_COLUMNS, cleanPackageInput } from '@/lib/clinic/packages';

export const dynamic = 'force-dynamic';

const OWNER_ROLES = ['clinic_owner', 'platform_admin'];

/**
 * PUT /api/admin/packages/[id] — edit a package, or { is_active } to stop /
 * resume selling it (owner). Packages already sold keep what they were sold as.
 */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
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

  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

  let update: Record<string, unknown>;
  if (typeof body.is_active === 'boolean' && body.name === undefined) {
    update = { is_active: body.is_active };
  } else {
    const input = cleanPackageInput(body);
    if (!input.ok) return NextResponse.json({ error: input.error }, { status: 400 });
    update = { ...input.value, ...(typeof body.is_active === 'boolean' ? { is_active: body.is_active } : {}) };
  }

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('clinic_packages')
    .update(update)
    .eq('id', id)
    .eq('tenant_id', tenantId)
    .select(PACKAGE_COLUMNS)
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: 'الباقة غير موجودة.' }, { status: 404 });
  return NextResponse.json({ package: { ...data, price_egp: Number(data.price_egp) } });
}
