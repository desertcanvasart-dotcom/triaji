import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin } from '@/lib/auth/api-auth';
import { canCallPatients } from '@/lib/callback-requests';
import { readableDbError } from '@/lib/db-error';
import { createAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** PATCH /api/admin/callback-requests/[id] — { status: 'done' | 'cancelled' | 'new' } */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;
  const { admin } = authResult;
  if (!canCallPatients(admin)) {
    return NextResponse.json({ error: 'You cannot change call-back requests.' }, { status: 403 });
  }

  const status = (await request.json().catch(() => null))?.status;
  if (!['done', 'cancelled', 'new'].includes(status)) {
    return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
  }

  const handled = status !== 'new';
  let query = createAdminClient()
    .from('callback_requests')
    .update({
      status,
      handled_by: handled ? admin.id : null,
      handled_by_name: handled ? admin.name : null,
      handled_at: handled ? new Date().toISOString() : null,
    })
    .eq('id', (await params).id);
  if (admin.role !== 'platform_admin') query = query.eq('tenant_id', admin.tenant_id!);

  const { data, error } = await query.select('id');
  if (error) return NextResponse.json({ error: readableDbError(error, 'update the request') }, { status: 500 });
  if (!data.length) return NextResponse.json({ error: 'Request not found' }, { status: 404 });
  return NextResponse.json({ success: true });
}
