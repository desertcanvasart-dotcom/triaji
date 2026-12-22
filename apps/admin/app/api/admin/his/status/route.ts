/**
 * GET /api/admin/his/status — The hospital's plan and saved HIS link, if any.
 *
 * Read here rather than in the browser: row level security gives signed-in
 * browsers no rows from his_integrations, tenants or tenant_config. The stored
 * credentials are never returned. A disconnected link (sync_enabled = false)
 * counts as none.
 */

import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin } from '@/lib/auth/api-auth';
import { createAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;

  const { admin } = authResult;

  // Platform admins have no hospital of their own, so no link to show.
  if (!admin.tenant_id) {
    return NextResponse.json({ tier: null, integration: null });
  }

  const supabase = createAdminClient();

  const [tenantRes, configRes, integrationRes] = await Promise.all([
    supabase.from('tenants').select('tier').eq('id', admin.tenant_id).maybeSingle(),
    // booking_mode lives on tenant_config, not his_integrations.
    supabase.from('tenant_config').select('booking_mode').eq('tenant_id', admin.tenant_id).maybeSingle(),
    supabase
      .from('his_integrations')
      .select('id, vendor, base_url, auth_type, sync_enabled, last_sync_at')
      .eq('tenant_id', admin.tenant_id)
      .eq('sync_enabled', true)
      .maybeSingle(),
  ]);

  const error = tenantRes.error ?? configRes.error ?? integrationRes.error;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    tier: tenantRes.data?.tier ?? null,
    integration: integrationRes.data
      ? { ...integrationRes.data, booking_mode: configRes.data?.booking_mode ?? 'native' }
      : null,
  });
}
