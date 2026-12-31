import { NextRequest, NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { authenticateDoctorAccount, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { alertAdminsOfFacilityRequest } from '@/lib/providers/request-alert';

export const dynamic = 'force-dynamic';

/**
 * A doctor who owns a clinic can also run a lab, a pharmacy or a hospital with
 * the same login (admin_facilities, migration 110). Asking for one creates it
 * switched off; it opens when a platform admin approves it, on the same screen
 * as the facilities that sign up from outside (/api/provider/register).
 */
const TYPES = {
  lab: { tier: 'lab', role: 'lab_owner' },
  pharmacy: { tier: 'pharmacy', role: 'pharmacy_owner' },
  hospital: { tier: 'basic', role: 'tenant_admin' },
} as const;
type FacilityType = keyof typeof TYPES;

const T = {
  unauthorized: { ar: 'غير مسجل', en: 'Not signed in' },
  noClinic: { ar: 'لازم يكون عندك عيادة خاصة الأول', en: 'You need a clinic of your own first' },
  type: { ar: 'اختر نوع المنشأة', en: 'Choose a facility type' },
  name: { ar: 'اكتب اسم المنشأة (3 حروف على الأقل)', en: 'Enter the facility name (at least 3 letters)' },
  waiting: {
    ar: 'عندك طلب من نفس النوع لسه تحت المراجعة',
    en: 'You already have a request of this type under review',
  },
  failed: { ar: 'حصل خطأ، حاول تاني', en: 'Something went wrong, please try again' },
} as const;

interface Link {
  tenant_id: string;
  role: string;
}

/** The login's extra facilities, or null when the table is not there yet (before migration 110). */
async function links(supabase: SupabaseClient, userId: string): Promise<Link[] | null> {
  const { data, error } = await supabase
    .from('admin_facilities')
    .select('tenant_id, role')
    .eq('user_id', userId)
    .order('created_at');
  if (error) {
    console.error('[doctor/facilities] read failed:', error.message);
    return null;
  }
  return (data ?? []) as Link[];
}

async function ownsClinic(supabase: SupabaseClient, userId: string): Promise<boolean> {
  const { data } = await supabase
    .from('admin_users')
    .select('id')
    .eq('id', userId)
    .eq('role', 'clinic_owner')
    .eq('is_active', true)
    .maybeSingle();
  return !!data;
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

const suffix = () => Math.random().toString(36).slice(2, 8);

/** GET /api/doctor/facilities — what the doctor added, and whether they can add more */
export async function GET(request: NextRequest) {
  const locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  const account = await authenticateDoctorAccount(request, { requireVerified: true });
  if (!account) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });

  const supabase = getDoctorServiceClient();
  const own = await links(supabase, account.id);
  if (!own || !(await ownsClinic(supabase, account.id))) {
    return NextResponse.json({ facilities: [], canAdd: false });
  }
  if (own.length === 0) return NextResponse.json({ facilities: [], canAdd: true });

  const { data: tenants, error } = await supabase
    .from('tenants')
    .select('id, name_ar, name_en, is_active')
    .in('id', own.map((l) => l.tenant_id));
  if (error) return NextResponse.json({ error: T.failed[locale] }, { status: 500 });

  const byId = new Map((tenants ?? []).map((t) => [t.id as string, t]));
  const facilities = own.flatMap((l) => {
    const t = byId.get(l.tenant_id);
    const type = (Object.keys(TYPES) as FacilityType[]).find((k) => TYPES[k].role === l.role);
    return t && type ? [{ id: t.id, name_ar: t.name_ar, name_en: t.name_en, type, approved: !!t.is_active }] : [];
  });
  return NextResponse.json({ facilities, canAdd: true });
}

/** POST /api/doctor/facilities { type, name_ar, name_en?, locale? } — ask for one more facility */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const locale = body?.['locale'] === 'en' ? 'en' : 'ar';
  const fail = (key: keyof typeof T, status: number) => NextResponse.json({ error: T[key][locale] }, { status });

  const account = await authenticateDoctorAccount(request, { requireVerified: true });
  if (!account) return fail('unauthorized', 401);

  const text = (key: string) => (typeof body?.[key] === 'string' ? (body[key] as string).trim().slice(0, 150) : '');
  const type = text('type');
  if (!Object.hasOwn(TYPES, type)) return fail('type', 400);
  const nameAr = text('name_ar');
  if (nameAr.length < 3) return fail('name', 400);
  const nameEn = text('name_en') || nameAr;
  const { tier, role } = TYPES[type as FacilityType];

  const supabase = getDoctorServiceClient();
  if (!(await ownsClinic(supabase, account.id))) return fail('noClinic', 403);

  const own = await links(supabase, account.id);
  if (!own) return fail('failed', 503);
  const sameType = own.filter((l) => l.role === role).map((l) => l.tenant_id);
  if (sameType.length > 0) {
    const { data: waiting, error } = await supabase
      .from('tenants')
      .select('id')
      .in('id', sameType)
      .eq('is_active', false)
      .limit(1);
    if (error) return fail('failed', 500);
    if (waiting?.length) return fail('waiting', 409);
  }

  const base = slugify(nameEn) || `${type}-${suffix()}`;
  const { data: taken } = await supabase.from('tenants').select('id').eq('slug', base).maybeSingle();

  const { data: tenant, error: tenantError } = await supabase
    .from('tenants')
    .insert({ name_ar: nameAr, name_en: nameEn, slug: taken ? `${base}-${suffix()}` : base, tier, is_active: false })
    .select('id, name_ar, name_en')
    .single();
  if (tenantError || !tenant) {
    console.error('[doctor/facilities] tenant failed:', tenantError?.message);
    return fail('failed', 500);
  }

  const { error: configError } = await supabase
    .from('tenant_config')
    .insert({ tenant_id: tenant.id, primary_color: '#0D7A7A', booking_mode: 'native' });
  const { error: linkError } = configError
    ? { error: configError }
    : await supabase.from('admin_facilities').insert({ user_id: account.id, tenant_id: tenant.id, role });
  if (linkError) {
    // Without its owner the request would sit in the approvals list with nobody behind it.
    console.error('[doctor/facilities] link failed:', linkError.message);
    await supabase.from('tenant_config').delete().eq('tenant_id', tenant.id);
    await supabase.from('tenants').delete().eq('id', tenant.id);
    return fail('failed', 500);
  }

  const { data: owner } = await supabase.from('admin_users').select('email').eq('id', account.id).maybeSingle();
  await alertAdminsOfFacilityRequest(supabase, {
    name: nameEn === nameAr ? nameAr : `${nameEn} (${nameAr})`,
    type,
    from: 'doctor',
    contactName: account.name_ar,
    email: owner?.email as string | undefined,
  });

  return NextResponse.json({ facility: { ...tenant, type, approved: false } }, { status: 201 });
}
