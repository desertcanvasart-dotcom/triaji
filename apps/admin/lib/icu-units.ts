import type { SupabaseClient } from '@supabase/supabase-js';
import type { AdminUser } from '@/lib/auth/types';
import { readableDbError } from '@/lib/db-error';

export interface IcuUnit {
  id: string;
  tenant_id: string;
  unit_type: string;
  unit_name_ar: string;
  unit_name_en: string | null;
  total_beds: number;
  available_beds: number;
  floor_ar: string | null;
  floor_en: string | null;
  phone_direct: string | null;
  accepts_transfers: boolean;
  is_active: boolean;
}

export interface IcuUnitChange {
  id: string;
  action: 'created' | 'edited' | 'archived' | 'restored';
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  changed_by_name: string;
  created_at: string;
}

const EDITABLE = [
  'unit_name_ar', 'unit_name_en', 'floor_ar', 'floor_en', 'phone_direct',
  'accepts_transfers', 'closure_reason_ar', 'total_beds', 'is_active',
] as const;

/** Transfers that still expect this unit to be there. */
const OPEN_TRANSFERS = ['requested', 'acknowledged', 'accepted', 'en_route'];

type Result = { unit: unknown } | { error: string; status: number };

export const canEditUnits = (admin: AdminUser) =>
  admin.role === 'tenant_admin' || admin.role === 'platform_admin';

/** The error to show for a wrong field, or null when all is well. */
function problemWith(changes: Record<string, unknown>, unit: IcuUnit): string | null {
  if ('unit_name_ar' in changes && !String(changes['unit_name_ar'] ?? '').trim()) {
    return 'The unit needs an Arabic name.';
  }
  if ('total_beds' in changes) {
    const beds = changes['total_beds'];
    if (!Number.isInteger(beds) || (beds as number) < 1 || (beds as number) > 200) {
      return 'Total beds must be a whole number between 1 and 200.';
    }
    if ((beds as number) < unit.available_beds) {
      return `This unit has ${unit.available_beds} free beds. Lower the free beds first, then the total.`;
    }
  }
  for (const flag of ['accepts_transfers', 'is_active']) {
    if (flag in changes && typeof changes[flag] !== 'boolean') return `${flag} must be true or false.`;
  }
  return null;
}

/**
 * Edit, archive or restore one unit, with the user's name on record. The log is
 * written first: a change that cannot be logged does not happen.
 */
export async function changeUnit(
  supabase: SupabaseClient,
  admin: AdminUser,
  unitId: string,
  input: Record<string, unknown>
): Promise<Result> {
  let query = supabase.from('icu_units').select('*').eq('id', unitId);
  if (admin.role !== 'platform_admin') query = query.eq('tenant_id', admin.tenant_id ?? '');
  const { data, error: loadError } = await query.maybeSingle();
  if (loadError) return { error: readableDbError(loadError, 'load this unit'), status: 500 };
  if (!data) return { error: 'ICU unit not found.', status: 404 };
  const unit = data as IcuUnit & Record<string, unknown>;

  const changes: Record<string, unknown> = {};
  for (const field of EDITABLE) {
    if (input[field] !== undefined && input[field] !== unit[field]) changes[field] = input[field];
  }
  if (Object.keys(changes).length === 0) return { unit };

  const problem = problemWith(changes, unit);
  if (problem) return { error: problem, status: 400 };

  if (changes['is_active'] === false) {
    const { data: open, error } = await supabase
      .from('icu_transfer_requests')
      .select('id')
      .eq('icu_unit_id', unitId)
      .in('status', OPEN_TRANSFERS)
      .limit(1);
    if (error) return { error: readableDbError(error, 'check this unit’s transfers'), status: 500 };
    if (open.length > 0) {
      return { error: 'A patient transfer to this unit is still open. Finish or decline it first.', status: 409 };
    }
  }

  const action = 'is_active' in changes ? (changes['is_active'] ? 'restored' : 'archived') : 'edited';
  const { data: log, error: logError } = await supabase
    .from('icu_unit_changes')
    .insert({
      icu_unit_id: unitId,
      tenant_id: unit.tenant_id,
      action,
      before: Object.fromEntries(Object.keys(changes).map((f) => [f, unit[f] ?? null])),
      after: changes,
      changed_by: admin.id,
      changed_by_name: admin.name,
    })
    .select('id')
    .single();
  if (logError) return { error: readableDbError(logError, 'save this change'), status: 500 };

  const { data: saved, error } = await supabase
    .from('icu_units')
    .update({ ...changes, updated_at: new Date().toISOString() })
    .eq('id', unitId)
    .eq('tenant_id', unit.tenant_id)
    .select()
    .single();
  if (error) {
    await supabase.from('icu_unit_changes').delete().eq('id', log.id);
    return error.code === '23505'
      ? { error: 'You already have a unit of this type with this name.', status: 409 }
      : { error: readableDbError(error, 'save this change'), status: 500 };
  }
  return { unit: saved };
}
