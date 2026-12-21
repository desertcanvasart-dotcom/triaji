import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorAccount, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { INS_T, isUuid, parseInsurer } from '@/lib/doctor/insurers';

export const dynamic = 'force-dynamic';

/**
 * PATCH  /api/doctor/insurers/[id] — edit an insurer, or { active } alone to
 *        switch it on or off. Doctor only.
 * DELETE /api/doctor/insurers/[id] — only while no claim or payment uses it;
 *        otherwise switch it off.
 */

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  let locale: 'ar' | 'en' = 'ar';
  try {
    const { id } = await params;
    const body = (await request.json()) as Record<string, unknown>;
    locale = body.locale === 'en' ? 'en' : 'ar';
    const account = await authenticateDoctorAccount(request, { requireVerified: true });
    if (!account) return NextResponse.json({ error: INS_T.unauthorized[locale] }, { status: 401 });
    if (!account.doctor_id || !isUuid(id)) return NextResponse.json({ error: INS_T.notFound[locale] }, { status: 404 });

    const keys = Object.keys(body).filter((k) => k !== 'locale');
    let update: Record<string, unknown>;
    if (keys.length === 1 && keys[0] === 'active') {
      update = { active: body.active !== false };
    } else {
      const parsed = parseInsurer(body);
      if (!parsed.ok) return NextResponse.json({ error: INS_T[parsed.field][locale] }, { status: 400 });
      update = parsed.value;
    }

    const supabase = getDoctorServiceClient();
    if (typeof update.provider_code === 'string') {
      const { data: provider } = await supabase.from('insurance_providers').select('code').eq('code', update.provider_code).maybeSingle();
      if (!provider) return NextResponse.json({ error: INS_T.provider[locale] }, { status: 400 });
    }

    const { data, error } = await supabase
      .from('doctor_insurers')
      .update(update)
      .eq('id', id)
      .eq('doctor_id', account.doctor_id)
      .select('id')
      .maybeSingle();
    if (error?.code === '23505') return NextResponse.json({ error: INS_T.duplicate[locale] }, { status: 409 });
    if (error) throw new Error(error.message);
    if (!data) return NextResponse.json({ error: INS_T.notFound[locale] }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[insurers] update failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: INS_T.failed[locale] }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  try {
    const { id } = await params;
    const account = await authenticateDoctorAccount(request, { requireVerified: true });
    if (!account) return NextResponse.json({ error: INS_T.unauthorized[locale] }, { status: 401 });
    if (!account.doctor_id || !isUuid(id)) return NextResponse.json({ error: INS_T.notFound[locale] }, { status: 404 });

    const supabase = getDoctorServiceClient();
    const { data: insurer } = await supabase
      .from('doctor_insurers')
      .select('id')
      .eq('id', id)
      .eq('doctor_id', account.doctor_id)
      .maybeSingle();
    if (!insurer) return NextResponse.json({ error: INS_T.notFound[locale] }, { status: 404 });

    const [{ count: claims }, { count: payments }] = await Promise.all([
      supabase.from('clinic_invoices').select('id', { count: 'exact', head: true }).eq('insurer_id', id),
      supabase.from('doctor_insurer_payments').select('id', { count: 'exact', head: true }).eq('insurer_id', id),
    ]);
    if ((claims ?? 0) > 0 || (payments ?? 0) > 0) {
      return NextResponse.json({ error: INS_T.inUse[locale] }, { status: 409 });
    }

    const { error } = await supabase.from('doctor_insurers').delete().eq('id', id).eq('doctor_id', account.doctor_id);
    // A payment that slipped in since the check above blocks the delete (FK).
    if (error?.code === '23503') return NextResponse.json({ error: INS_T.inUse[locale] }, { status: 409 });
    if (error) throw new Error(error.message);
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[insurers] delete failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: INS_T.failed[locale] }, { status: 500 });
  }
}
