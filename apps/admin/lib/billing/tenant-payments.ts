import type { createAdminClient } from '@/lib/supabase/server';

type Supabase = ReturnType<typeof createAdminClient>;

/** Roles that may see a facility's online payments. */
export const PAYMENT_ROLES = [
  'platform_admin',
  'tenant_admin',
  'clinic_owner',
  'clinic_billing',
  'lab_owner',
  'lab_billing',
  'pharmacy_owner',
  'pharmacy_billing',
];

/**
 * payment_transactions has no tenant_id. The facility is found through what is
 * being paid for: payable_id points at one of these tables, by payable_type
 * (as written by apps/web/lib/payments/initiate.ts).
 */
const PAYABLE_OWNER: Record<string, { table: string; tenantColumn: string }> = {
  booking: { table: 'bookings', tenantColumn: 'tenant_id' },
  clinic_invoice: { table: 'clinic_invoices', tenantColumn: 'tenant_id' },
  lab_invoice: { table: 'lab_order_routing', tenantColumn: 'lab_tenant_id' },
  pharmacy_invoice: { table: 'pharmacy_invoices', tenantColumn: 'tenant_id' },
  insurance_copay: { table: 'insurance_claims', tenantColumn: 'provider_tenant_id' },
};

const PAGE_SIZE = 200;

export interface TenantPayment {
  id: string;
  triaji_reference: string;
  amount_egp: number | string;
  provider: string;
  status: string;
  payable_type: string;
  payable_id: string;
  created_at: string;
  patients: { name_ar: string | null } | null;
}

/** Keep only the payments whose booking, invoice or claim belongs to the tenant. */
async function ownedBy(
  supabase: Supabase,
  tenantId: string,
  payments: TenantPayment[],
): Promise<TenantPayment[]> {
  const idsByType = new Map<string, Set<string>>();
  for (const p of payments) {
    if (!PAYABLE_OWNER[p.payable_type]) continue;
    const ids = idsByType.get(p.payable_type) ?? new Set<string>();
    idsByType.set(p.payable_type, ids.add(p.payable_id));
  }

  const owned = new Set<string>();
  await Promise.all(
    Array.from(idsByType, async ([type, ids]) => {
      const { table, tenantColumn } = PAYABLE_OWNER[type]!;
      const { data, error } = await supabase
        .from(table)
        .select('id')
        .eq(tenantColumn, tenantId)
        .in('id', Array.from(ids));
      if (error) throw new Error(error.message);
      for (const row of data ?? []) owned.add(`${type}:${row.id as string}`);
    }),
  );

  return payments.filter((p) => owned.has(`${p.payable_type}:${p.payable_id}`));
}

/**
 * Online payments, newest first. `tenantId: null` means every facility and is
 * for platform admins only. Throws when a read fails, so callers can say so
 * instead of showing an empty list or zero totals.
 */
export async function listPayments(
  supabase: Supabase,
  args: { tenantId: string | null; status?: string; since?: string | null; limit?: number },
): Promise<TenantPayment[]> {
  const { tenantId, status, since, limit = Infinity } = args;
  const found: TenantPayment[] = [];

  for (let from = 0; found.length < limit; from += PAGE_SIZE) {
    let query = supabase
      .from('payment_transactions')
      .select(
        'id, triaji_reference, amount_egp, provider, status, payable_type, payable_id, created_at, patients:patient_id ( name_ar )',
      );
    if (status) query = query.eq('status', status);
    if (since) query = query.gte('created_at', since);

    const { data, error } = await query
      .order('created_at', { ascending: false })
      .order('id')
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);

    const page = (data ?? []) as unknown as TenantPayment[];
    found.push(...(tenantId ? await ownedBy(supabase, tenantId, page) : page));
    if (page.length < PAGE_SIZE) break;
  }

  return found.slice(0, limit);
}

export interface PaymentWithOwner {
  id: string;
  triaji_reference: string;
  amount_egp: number | string;
  status: string;
  patient_id: string;
  /** The facility being paid, or null when its booking, invoice or claim is gone. */
  owner_tenant_id: string | null;
}

/** One online payment and the facility it belongs to. Throws when a read fails. */
export async function findPayment(supabase: Supabase, id: string): Promise<PaymentWithOwner | null> {
  const { data, error } = await supabase
    .from('payment_transactions')
    .select('id, triaji_reference, amount_egp, status, patient_id, payable_type, payable_id')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;

  const { payable_type, payable_id, ...payment } = data as Omit<PaymentWithOwner, 'owner_tenant_id'> & {
    payable_type: string;
    payable_id: string;
  };
  const owner = PAYABLE_OWNER[payable_type];
  if (!owner) return { ...payment, owner_tenant_id: null };

  const { data: payable, error: payableError } = await supabase
    .from(owner.table)
    .select(owner.tenantColumn)
    .eq('id', payable_id)
    .maybeSingle();
  if (payableError) throw new Error(payableError.message);

  const row = payable as unknown as Record<string, string | null> | null;
  return { ...payment, owner_tenant_id: row?.[owner.tenantColumn] ?? null };
}
