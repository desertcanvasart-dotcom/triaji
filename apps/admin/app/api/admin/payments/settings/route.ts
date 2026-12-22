import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin } from '@/lib/auth/api-auth';
import { createAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * GET and PUT /api/admin/payments/settings — the facility's online-payment
 * configuration, kept on `tenant_config`.
 *
 * Clinics, labs and pharmacies share the form (PaymentSettingsSection), so this
 * sits outside /api/admin/clinic, which the middleware closes to labs and
 * pharmacies. Only the owner may open it, as with the settings pages.
 */

const SETTINGS_ROLES = ['platform_admin', 'clinic_owner', 'lab_owner', 'pharmacy_owner'];

const CODE_FIELDS = ['fawry_merchant_code', 'paymob_integration_id', 'vf_merchant_code'] as const;

const VALID_PROVIDERS = ['fawry', 'paymob', 'vodafone_cash'] as const;
type Provider = (typeof VALID_PROVIDERS)[number];

interface PaymentSettingsBody {
  accepts_online_payment?: boolean;
  payment_providers?: string[];
  fawry_merchant_code?: string | null;
  paymob_integration_id?: string | null;
  vf_merchant_code?: string | null;
}

function validate(body: PaymentSettingsBody): string | null {
  if (
    body.accepts_online_payment !== undefined &&
    typeof body.accepts_online_payment !== 'boolean'
  ) {
    return 'accepts_online_payment must be a boolean.';
  }
  if (body.payment_providers !== undefined) {
    if (
      !Array.isArray(body.payment_providers) ||
      body.payment_providers.some((p) => !VALID_PROVIDERS.includes(p as Provider))
    ) {
      return `payment_providers must be an array of: ${VALID_PROVIDERS.join(', ')}.`;
    }
  }
  for (const key of CODE_FIELDS) {
    const value = body[key];
    if (value !== undefined && value !== null && (typeof value !== 'string' || value.length > 100)) {
      return `${key} must be text of up to 100 characters.`;
    }
  }
  return null;
}

/** Only include what was actually sent, so a partial save can't blank a field. */
function toConfigRow(body: PaymentSettingsBody): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if (body.accepts_online_payment !== undefined) {
    row.accepts_online_payment = body.accepts_online_payment;
  }
  if (body.payment_providers !== undefined) {
    // De-duplicate while preserving order.
    row.payment_providers = Array.from(new Set(body.payment_providers));
  }
  for (const key of CODE_FIELDS) {
    const value = body[key];
    if (value !== undefined) row[key] = value?.trim() || null;
  }
  return row;
}

/** The caller's own facility — the tenant is never taken from the request. */
async function ownTenant(request: NextRequest): Promise<string | NextResponse> {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;

  const { admin } = authResult;
  if (!SETTINGS_ROLES.includes(admin.role)) {
    return NextResponse.json({ error: 'Forbidden. Your role cannot access this.' }, { status: 403 });
  }
  if (!admin.tenant_id) {
    return NextResponse.json({ error: 'This account is not attached to a facility.' }, { status: 400 });
  }
  return admin.tenant_id;
}

export async function GET(request: NextRequest) {
  const tenantId = await ownTenant(request);
  if (tenantId instanceof NextResponse) return tenantId;

  const { data, error } = await createAdminClient()
    .from('tenant_config')
    .select('accepts_online_payment, payment_providers, fawry_merchant_code, paymob_integration_id, vf_merchant_code')
    .eq('tenant_id', tenantId)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // `settings` is null when the facility has no config row yet.
  return NextResponse.json({ settings: data });
}

export async function PUT(request: NextRequest) {
  const tenantId = await ownTenant(request);
  if (tenantId instanceof NextResponse) return tenantId;

  let body: PaymentSettingsBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const invalid = validate(body);
  if (invalid) {
    return NextResponse.json({ error: invalid }, { status: 400 });
  }

  const row = toConfigRow(body);
  if (Object.keys(row).length === 0) {
    return NextResponse.json({ error: 'Nothing to update.' }, { status: 400 });
  }

  const supabase = createAdminClient();

  // One config row per tenant, keyed by the tenant_config_tenant_id_key unique
  // constraint (migration 073) — a single upsert both creates and updates it.
  const { error } = await supabase
    .from('tenant_config')
    .upsert({ tenant_id: tenantId, ...row }, { onConflict: 'tenant_id' });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
