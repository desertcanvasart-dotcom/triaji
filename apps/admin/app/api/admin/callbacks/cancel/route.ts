/**
 * POST /api/admin/callbacks/cancel
 * Cancel a pending callback from the admin panel.
 * Used when an admin knows the patient already called back themselves.
 * Facilities can cancel only their own callbacks; platform admins any.
 */

import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin } from '@/lib/auth/api-auth';
import { createAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;
  const { admin } = authResult;

  try {
    const body = await request.json();
    const callbackId = body.callbackId;

    if (!callbackId || typeof callbackId !== 'string') {
      return NextResponse.json(
        { error: 'callbackId is required' },
        { status: 400 }
      );
    }

    const notFound = () =>
      NextResponse.json({ error: 'Callback not found or already processed' }, { status: 404 });
    if (admin.role !== 'platform_admin' && !admin.tenant_id) return notFound();

    const supabase = createAdminClient();

    let query = supabase
      .from('callback_queue')
      .update({
        status: 'cancelled',
        notes: 'Cancelled by admin',
      })
      .eq('id', callbackId)
      .eq('status', 'scheduled');
    if (admin.role !== 'platform_admin') query = query.eq('tenant_id', admin.tenant_id);

    const { data, error } = await query.select('id').single();

    if (error) {
      if (error.code === 'PGRST116') return notFound();
      return NextResponse.json(
        { error: 'Failed to cancel callback' },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, id: data.id });
  } catch {
    return NextResponse.json(
      { error: 'Invalid request' },
      { status: 400 }
    );
  }
}
