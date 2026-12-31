import type { SupabaseClient } from '@supabase/supabase-js';
import type { AdminRole } from './types';

/**
 * Several facilities on one login.
 *
 * A login has one row in admin_users: its own facility. A doctor who owns a
 * clinic may also run a lab, a pharmacy or a hospital (admin_facilities,
 * migration 110). The browser says which one it is working on with a cookie;
 * the cookie is only a wish, so every request checks it against the database.
 */
export const FACILITY_COOKIE = 'admin-facility';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isFacilityId(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}

/** Where each facility owner starts. */
export const FACILITY_HOME: Partial<Record<AdminRole, string>> = {
  clinic_owner: '/clinic/dashboard',
  lab_owner: '/lab/dashboard',
  pharmacy_owner: '/pharmacy/dashboard',
  tenant_admin: '/dashboard',
};

interface FacilityAdmin {
  id: string;
  role: string;
  tenant_id: string | null;
}

/** Only a clinic owner can have more facilities: staff stay with the one they work for. */
function mayHaveMore(admin: FacilityAdmin): boolean {
  return admin.role === 'clinic_owner';
}

/**
 * The admin as they are in the facility they chose. Anything that does not hold
 * (someone else's facility, one not approved, no such table yet) gives the
 * admin's own facility.
 */
export async function inChosenFacility<T extends FacilityAdmin>(
  supabase: SupabaseClient,
  admin: T,
  chosen: string | undefined
): Promise<T> {
  if (!isFacilityId(chosen) || chosen === admin.tenant_id || !mayHaveMore(admin)) return admin;

  const { data: facility } = await supabase
    .from('admin_facilities')
    .select('tenant_id, role')
    .eq('user_id', admin.id)
    .eq('tenant_id', chosen)
    .maybeSingle();
  if (!facility) return admin;

  const { data: tenant } = await supabase
    .from('tenants')
    .select('id')
    .eq('id', chosen)
    .eq('is_active', true)
    .maybeSingle();
  if (!tenant) return admin;

  return { ...admin, tenant_id: facility.tenant_id as string, role: facility.role as T['role'] };
}

export interface OwnFacility {
  id: string;
  name_ar: string;
  name_en: string;
  role: AdminRole;
}

/** Every facility this login can open, its own first. */
export async function openableFacilities(
  supabase: SupabaseClient,
  userId: string
): Promise<OwnFacility[]> {
  const { data: own } = await supabase
    .from('admin_users')
    .select('id, role, tenant_id')
    .eq('id', userId)
    .eq('is_active', true)
    .maybeSingle();
  if (!own?.tenant_id || !mayHaveMore(own as FacilityAdmin)) return [];

  // No table before migration 110: the login just has its own facility.
  const { data: more } = await supabase
    .from('admin_facilities')
    .select('tenant_id, role')
    .eq('user_id', userId)
    .order('created_at');
  const roles = new Map<string, AdminRole>([[own.tenant_id as string, own.role as AdminRole]]);
  for (const f of more ?? []) {
    if (!roles.has(f.tenant_id as string)) roles.set(f.tenant_id as string, f.role as AdminRole);
  }

  const { data: tenants } = await supabase
    .from('tenants')
    .select('id, name_ar, name_en, is_active')
    .in('id', [...roles.keys()]);
  const byId = new Map((tenants ?? []).map((t) => [t.id as string, t]));

  return [...roles].flatMap(([id, role]) => {
    const t = byId.get(id);
    if (!t || (id !== own.tenant_id && !t.is_active)) return [];
    return [{ id, role, name_ar: t.name_ar as string, name_en: t.name_en as string }];
  });
}

export interface FacilityOwner {
  id: string;
  is_active: boolean;
  tenant_id: string;
  name: string;
  email: string;
  role: string;
}

/** The logins that added these facilities to their own (for the platform admin's screens). */
export async function facilityOwners(
  supabase: SupabaseClient,
  tenantIds: string[]
): Promise<FacilityOwner[]> {
  if (tenantIds.length === 0) return [];
  const { data: links } = await supabase
    .from('admin_facilities')
    .select('user_id, tenant_id, role')
    .in('tenant_id', tenantIds);
  if (!links?.length) return [];

  const { data: users } = await supabase
    .from('admin_users')
    .select('id, name, email, is_active')
    .in('id', [...new Set(links.map((l) => l.user_id as string))]);
  const byId = new Map((users ?? []).map((u) => [u.id as string, u]));

  return links.flatMap((l) => {
    const u = byId.get(l.user_id as string);
    return u
      ? [{
          id: u.id as string,
          is_active: u.is_active as boolean,
          tenant_id: l.tenant_id as string,
          role: l.role as string,
          name: u.name as string,
          email: u.email as string,
        }]
      : [];
  });
}
