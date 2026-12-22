import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin } from '@/lib/auth/api-auth';
import { doctorNotFound, mayUse } from '@/lib/auth/doctor-access';
import { createAdminClient } from '@/lib/supabase/server';
import { readableDbError } from '@/lib/db-error';

export const dynamic = 'force-dynamic';

/** GET /api/admin/doctors/[id] — single doctor */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;

  const { id } = await params;
  if (!(await mayUse(authResult.admin, id, 'view'))) return doctorNotFound();
  const supabase = createAdminClient();

  const { data, error } = await supabase
    .from('doctors')
    .select(`
      *,
      specialties!inner(id, name_ar, name_en),
      governorates!inner(id, name_ar, name_en, code)
    `)
    .eq('id', id)
    .single();

  if (error || !data) return doctorNotFound();

  return NextResponse.json({ doctor: data });
}

/** PUT /api/admin/doctors/[id] — update doctor */
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;

  const { admin } = authResult;
  const { id } = await params;
  if (!(await mayUse(admin, id, 'change'))) return doctorNotFound();
  const supabase = createAdminClient();

  const body = await request.json();

  if (body['name_ar'] && body['name_ar'].length < 10) {
    return NextResponse.json(
      { error: 'Arabic name must be at least 10 characters.' },
      { status: 400 }
    );
  }

  if (body['consultation_fee_egp'] != null && !(Number(body['consultation_fee_egp']) > 0)) {
    return NextResponse.json(
      { error: 'Consultation fee must be a positive number.' },
      { status: 400 }
    );
  }

  // Build update data (only include provided fields)
  const updateData: Record<string, unknown> = {};
  const allowedFields = [
    'name_ar', 'name_en', 'title_ar', 'title_en', 'specialty_id',
    'sub_specialty_ids', 'governorate_id', 'consultation_fee_egp',
    'phone', 'languages', 'bio_ar', 'bio_en', 'photo_url',
    'years_of_experience', 'accepting_new_patients', 'available_for_booking',
    'insurance_providers', 'is_active',
  ];

  for (const field of allowedFields) {
    if (body[field] !== undefined) {
      updateData[field] = body[field];
    }
  }

  if (body['latitude'] && body['longitude']) {
    updateData['location'] = `SRID=4326;POINT(${body['longitude']} ${body['latitude']})`;
  }

  const { data, error } = await supabase
    .from('doctors')
    .update(updateData)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    if (error.code === 'PGRST116') return doctorNotFound();
    return NextResponse.json({ error: readableDbError(error, 'save this doctor') }, { status: 500 });
  }

  return NextResponse.json({ doctor: data });
}

/** DELETE /api/admin/doctors/[id] — soft delete */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;

  const { id } = await params;
  if (!(await mayUse(authResult.admin, id, 'change'))) return doctorNotFound();
  const supabase = createAdminClient();

  const { error } = await supabase
    .from('doctors')
    .update({ is_active: false })
    .eq('id', id);

  if (error) {
    return NextResponse.json({ error: readableDbError(error, 'remove this doctor') }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
