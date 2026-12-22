import type { SupabaseClient } from '@supabase/supabase-js';
import type { PaymentProvider } from '@triaji/payment-adapters';
import { OFFERED_PAYMENT_PROVIDERS } from '@triaji/shared/constants/payment';

export type BookingMode = 'native' | 'his_integration' | 'hybrid';

/**
 * Determine booking mode for a tenant.
 * Checks if tenant has active HIS integration.
 */
export async function getTenantBookingMode(supabase: SupabaseClient, tenantId: string): Promise<BookingMode> {
  const { data: integration } = await supabase
    .from('his_integrations')
    .select('id, vendor')
    .eq('tenant_id', tenantId)
    .eq('sync_enabled', true)
    .single();

  if (!integration) return 'native';

  // booking_mode is configured on tenant_config (not his_integrations).
  const { data: config } = await supabase
    .from('tenant_config')
    .select('booking_mode')
    .eq('tenant_id', tenantId)
    .single();

  const mode = (config?.booking_mode as string) ?? 'hybrid';
  if (mode === 'his_integration' || mode === 'hybrid') return mode;
  return 'native';
}

/**
 * How a patient can pay this clinic online while booking, or null when they cannot:
 * the clinic has it off, enabled nothing we offer, or books through its own hospital
 * system, which a booking held for payment would never reach.
 *
 * Both the offer (the slots list) and the booking itself ask this, so they agree.
 */
export async function onlinePaymentProvider(
  supabase: SupabaseClient,
  tenantId: string | null
): Promise<PaymentProvider | null> {
  if (!tenantId) return null;
  const { data, error } = await supabase
    .from('tenant_config')
    .select('accepts_online_payment, payment_providers')
    .eq('tenant_id', tenantId)
    .maybeSingle();
  // The patient can still book and pay at the clinic.
  if (error) console.error('[booking/mode] payment settings failed:', error.message);
  if (!data?.accepts_online_payment) return null;
  // payment_providers may still name one we do not offer.
  const enabled = (data.payment_providers ?? []) as PaymentProvider[];
  const provider = enabled.find((p) => OFFERED_PAYMENT_PROVIDERS.includes(p));
  if (!provider || (await getTenantBookingMode(supabase, tenantId)) !== 'native') return null;
  return provider;
}
