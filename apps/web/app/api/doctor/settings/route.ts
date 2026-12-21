import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

// ─── Types ──────────────────────────────────────────────────────────────────

interface DoctorAccount {
  id: string;
  doctor_id: string;
  verification_status: 'pending' | 'verified' | 'rejected';
}

interface SettingsUpdatePayload {
  name_ar?: string;
  name_en?: string | null;
  signature_url?: string;
  stamp_url?: string;
  use_text_stamp?: boolean;
  clinic_name_ar?: string;
  clinic_name_en?: string;
  clinic_address_ar?: string;
  clinic_address_en?: string;
  clinic_phone?: string;
}

const ALLOWED_FIELDS: (keyof SettingsUpdatePayload)[] = [
  'name_ar',
  'name_en',
  'signature_url',
  'stamp_url',
  'use_text_stamp',
  'clinic_name_ar',
  'clinic_name_en',
  'clinic_address_ar',
  'clinic_address_en',
  'clinic_phone',
];

// ─── Supabase Clients ───────────────────────────────────────────────────────

function getServiceClient() {
  const url = process.env['NEXT_PUBLIC_SUPABASE_URL'];
  const key = process.env['SUPABASE_SERVICE_ROLE_KEY'];
  if (!url || !key) throw new Error('Missing Supabase env vars');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function getAnonClient() {
  const url = process.env['NEXT_PUBLIC_SUPABASE_URL'];
  const key = process.env['NEXT_PUBLIC_SUPABASE_ANON_KEY'];
  if (!url || !key) throw new Error('Missing Supabase env vars');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

// ─── Auth Helper ────────────────────────────────────────────────────────────

async function authenticateDoctor(request: NextRequest): Promise<DoctorAccount | null> {
  const accessToken = request.cookies.get('sb-access-token')?.value
    ?? request.headers.get('Authorization')?.replace('Bearer ', '');
  if (!accessToken) return null;

  const anonClient = getAnonClient();
  const { data: { user }, error } = await anonClient.auth.getUser(accessToken);
  if (error || !user) return null;

  const supabase = getServiceClient();
  const { data: doctorAccount } = await supabase
    .from('doctor_accounts')
    .select('*')
    .eq('id', user.id)
    .single();

  if (!doctorAccount || doctorAccount.verification_status !== 'verified') return null;
  return doctorAccount as DoctorAccount;
}

// ─── GET /api/doctor/settings ───────────────────────────────────────────────

export async function GET(request: NextRequest) {
  try {
    const doctorAccount = await authenticateDoctor(request);

    if (!doctorAccount) {
      return NextResponse.json(
        { error: 'غير مصرح. يرجى تسجيل الدخول' },
        { status: 401 }
      );
    }

    const supabase = getServiceClient();

    const { data: doctor, error: doctorError } = await supabase
      .from('doctor_accounts')
      .select(`
        id,
        doctor_id,
        name_ar,
        name_en,
        specialty_ar,
        syndicate_number,
        email,
        phone,
        signature_url,
        stamp_url,
        use_text_stamp,
        clinic_name_ar,
        clinic_name_en,
        clinic_address_ar,
        clinic_address_en,
        clinic_phone
      `)
      .eq('id', doctorAccount.id)
      .single();

    if (doctorError || !doctor) {
      return NextResponse.json(
        { error: 'فشل في جلب الإعدادات' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      settings: {
        ...doctor,
        use_text_stamp: doctor.use_text_stamp ?? false,
        clinic_name_ar: doctor.clinic_name_ar ?? '',
        clinic_name_en: doctor.clinic_name_en ?? '',
        clinic_address_ar: doctor.clinic_address_ar ?? '',
        clinic_address_en: doctor.clinic_address_en ?? '',
        clinic_phone: doctor.clinic_phone ?? '',
      },
    });
  } catch {
    return NextResponse.json(
      { error: 'حدث خطأ غير متوقع' },
      { status: 500 }
    );
  }
}

// ─── PUT /api/doctor/settings ───────────────────────────────────────────────

export async function PUT(request: NextRequest) {
  try {
    const doctorAccount = await authenticateDoctor(request);

    if (!doctorAccount) {
      return NextResponse.json(
        { error: 'غير مصرح. يرجى تسجيل الدخول' },
        { status: 401 }
      );
    }

    const body = (await request.json()) as Record<string, unknown>;

    // Filter to only allowed fields
    const updates: Record<string, unknown> = {};
    for (const field of ALLOWED_FIELDS) {
      if (field in body) {
        updates[field] = body[field];
      }
    }

    // The doctor's own name (to fix a misspelling). Arabic is required; English
    // is optional and clears to null. Both are mirrored onto the public
    // `doctors` row below so patients see the same spelling.
    const NAME_MAX = 80;
    if ('name_ar' in updates) {
      const nameAr = typeof updates.name_ar === 'string' ? updates.name_ar.trim().replace(/\s+/g, ' ') : '';
      if (nameAr.length < 2 || nameAr.length > NAME_MAX) {
        return NextResponse.json({ error: 'الاسم بالعربي لازم يكون من 2 لـ 80 حرف' }, { status: 400 });
      }
      updates.name_ar = nameAr;
    }
    if ('name_en' in updates) {
      const nameEn = typeof updates.name_en === 'string' ? updates.name_en.trim().replace(/\s+/g, ' ') : '';
      if (nameEn.length > NAME_MAX) {
        return NextResponse.json({ error: 'الاسم بالإنجليزي أطول من 80 حرف' }, { status: 400 });
      }
      updates.name_en = nameEn || null;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { error: 'لا توجد بيانات للتحديث' },
        { status: 400 }
      );
    }

    const supabase = getServiceClient();

    const { data: updated, error: updateError } = await supabase
      .from('doctor_accounts')
      .update(updates)
      .eq('id', doctorAccount.id)
      .select()
      .single();

    if (updateError) {
      return NextResponse.json(
        { error: 'فشل في تحديث الإعدادات' },
        { status: 500 }
      );
    }

    const nameChange: Record<string, unknown> = {};
    if ('name_ar' in updates) nameChange.name_ar = updates.name_ar;
    if ('name_en' in updates) nameChange.name_en = updates.name_en;
    if (Object.keys(nameChange).length > 0 && doctorAccount.doctor_id) {
      const { error: syncError } = await supabase
        .from('doctors')
        .update(nameChange)
        .eq('id', doctorAccount.doctor_id);
      if (syncError) {
        console.error('[doctor/settings] name saved but public profile not updated:', syncError.message);
      }
    }

    return NextResponse.json({ settings: updated });
  } catch {
    return NextResponse.json(
      { error: 'حدث خطأ غير متوقع' },
      { status: 500 }
    );
  }
}
