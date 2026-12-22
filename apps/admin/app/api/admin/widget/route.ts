/**
 * GET and PUT /api/admin/widget — the hospital's own widget settings.
 *
 * Read and saved here rather than in the browser: row level security gives
 * signed-in browsers no rows from tenants or tenant_config, and drops their
 * updates without an error.
 */

import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin } from '@/lib/auth/api-auth';
import { createAdminClient } from '@/lib/supabase/server';
import { DEFAULT_COLOR, parseWidgetSettings, toHexColor, type WidgetSettings } from '@/lib/widget/settings';

export const dynamic = 'force-dynamic';

// The roles that can open /widget (see the redirects in middleware.ts).
const WIDGET_ROLES = ['platform_admin', 'tenant_admin', 'tenant_manager'];

function toSettings(row: Partial<Record<keyof WidgetSettings, unknown>> | null): WidgetSettings {
  return {
    logo_url: (row?.logo_url as string | null) ?? null,
    primary_color: toHexColor(row?.primary_color) ?? DEFAULT_COLOR,
    welcome_message_ar: (row?.welcome_message_ar as string | null) ?? '',
    widget_domains: (row?.widget_domains as string[] | null) ?? [],
    booking_mode: (row?.booking_mode as string | null) ?? 'native',
  };
}

export async function GET(request: NextRequest) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;

  const { admin } = authResult;
  if (!WIDGET_ROLES.includes(admin.role)) {
    return NextResponse.json({ error: 'Forbidden. Your role cannot access this.' }, { status: 403 });
  }

  // Platform admins have no hospital of their own, so no widget to show.
  if (!admin.tenant_id) {
    return NextResponse.json({ tenant: null, settings: null });
  }

  const supabase = createAdminClient();
  const [tenantRes, configRes] = await Promise.all([
    supabase.from('tenants').select('slug').eq('id', admin.tenant_id).single(),
    supabase.from('tenant_config').select('logo_url, primary_color, welcome_message_ar, widget_domains, booking_mode').eq('tenant_id', admin.tenant_id).maybeSingle(),
  ]);

  const error = tenantRes.error ?? configRes.error;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ tenant: tenantRes.data, settings: toSettings(configRes.data) });
}

export async function PUT(request: NextRequest) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;

  const { admin } = authResult;
  if (!WIDGET_ROLES.includes(admin.role)) {
    return NextResponse.json({ error: 'Forbidden. Your role cannot access this.' }, { status: 403 });
  }
  if (!admin.tenant_id) {
    return NextResponse.json({ error: 'This account is not attached to a hospital.' }, { status: 400 });
  }

  const parsed = parseWidgetSettings(await request.json().catch(() => null));
  if ('error' in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const { data, error } = await createAdminClient()
    .from('tenant_config')
    .upsert({ tenant_id: admin.tenant_id, ...parsed.row }, { onConflict: 'tenant_id' })
    .select('logo_url, primary_color, welcome_message_ar, widget_domains, booking_mode')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ settings: toSettings(data) });
}
