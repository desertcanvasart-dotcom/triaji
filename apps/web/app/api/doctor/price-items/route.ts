import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorWorkspace, getDoctorServiceClient } from '@/lib/auth/doctor-account';

export const dynamic = 'force-dynamic';

/**
 * The doctor's saved price list (migration 085): extras billed on top of the
 * visit price.
 *
 * GET  — the list.
 * POST — { name, price_egp }: add an item, or update its price when the name
 *        is already on the list.
 * Open to the doctor and their assistants, like invoicing itself.
 */

const MAX_ITEMS = 100;

const T = {
  unauthorized: { ar: 'غير مصرح. يرجى تسجيل الدخول', en: 'Not signed in' },
  noProfile: { ar: 'حسابك لسه مش مربوط بملف طبيب', en: 'Your account is not linked to a doctor profile yet' },
  name: { ar: 'اكتب اسم الصنف', en: 'Name the item' },
  price: { ar: 'السعر لازم يكون رقم موجب', en: 'Price must be a positive number' },
  limit: { ar: `الحد الأقصى ${MAX_ITEMS} صنف`, en: `You can save up to ${MAX_ITEMS} items` },
  failed: { ar: 'حدث خطأ غير متوقع', en: 'Something went wrong, please try again' },
} as const;

/** The table is missing until migration 085 is applied. */
const missingTable = (error: { code?: string; message?: string } | null) =>
  !!error && (error.code === '42P01' || error.code === 'PGRST205' || /doctor_price_items/.test(error.message ?? ''));

export async function GET(request: NextRequest) {
  const locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  const account = await authenticateDoctorWorkspace(request);
  if (!account) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });
  if (!account.doctor_id) return NextResponse.json({ items: [], available: true });

  const { data, error } = await getDoctorServiceClient()
    .from('doctor_price_items')
    .select('id, name, price_egp')
    .eq('doctor_id', account.doctor_id)
    .order('name', { ascending: true });
  if (error) {
    if (missingTable(error)) return NextResponse.json({ items: [], available: false });
    console.error('[price-items] list failed:', error.message);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
  return NextResponse.json({
    items: (data ?? []).map((i) => ({ id: i.id, name: i.name, price_egp: Number(i.price_egp) })),
    available: true,
  });
}

export async function POST(request: NextRequest) {
  let locale: 'ar' | 'en' = 'ar';
  try {
    const body = (await request.json()) as Record<string, unknown>;
    locale = body.locale === 'en' ? 'en' : 'ar';
    const account = await authenticateDoctorWorkspace(request);
    if (!account) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });
    if (!account.doctor_id) return NextResponse.json({ error: T.noProfile[locale] }, { status: 400 });

    const name = typeof body.name === 'string' ? body.name.trim().replace(/\s+/g, ' ').slice(0, 120) : '';
    if (!name) return NextResponse.json({ error: T.name[locale] }, { status: 400 });
    const price = typeof body.price_egp === 'number' ? body.price_egp : parseFloat(String(body.price_egp ?? ''));
    if (!Number.isFinite(price) || price < 0 || price > 1_000_000) {
      return NextResponse.json({ error: T.price[locale] }, { status: 400 });
    }
    const rounded = Math.round(price * 100) / 100;

    const supabase = getDoctorServiceClient();
    const { data: existing, error: listError } = await supabase
      .from('doctor_price_items')
      .select('id, name')
      .eq('doctor_id', account.doctor_id);
    if (listError) {
      if (missingTable(listError)) return NextResponse.json({ saved: false, available: false });
      throw new Error(listError.message);
    }

    const same = (existing ?? []).find((i) => (i.name as string).toLowerCase() === name.toLowerCase());
    if (same) {
      const { error } = await supabase.from('doctor_price_items').update({ price_egp: rounded }).eq('id', same.id);
      if (error) throw new Error(error.message);
      return NextResponse.json({ saved: true, item: { id: same.id, name: same.name, price_egp: rounded } });
    }
    if ((existing ?? []).length >= MAX_ITEMS) {
      return NextResponse.json({ error: T.limit[locale] }, { status: 400 });
    }

    const { data, error } = await supabase
      .from('doctor_price_items')
      .insert({ doctor_id: account.doctor_id, name, price_egp: rounded })
      .select('id, name, price_egp')
      .single();
    if (error) throw new Error(error.message);
    return NextResponse.json({ saved: true, item: { id: data.id, name: data.name, price_egp: Number(data.price_egp) } }, { status: 201 });
  } catch (err) {
    console.error('[price-items] save failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}
