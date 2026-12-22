/**
 * A doctor's clinics as the clinic panel sees them.
 *
 * A doctor may work at several clinics (doctor_locations). The panel belongs to
 * one facility, so it offers the clinics linked to that facility and the
 * doctor's own unlinked ones — never a clinic linked to another facility.
 * With fewer than two there is nothing to split and every screen stays as it was.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

export interface PanelPlace {
  id: string;
  name_ar: string;
  is_main: boolean;
}

export interface PanelPlaceRow extends PanelPlace {
  tenant_id: string | null;
  visit_fee_egp: number | string | null;
}

/** Active clinics, main first. Empty when the doctor has only one here. */
export async function panelPlaces(
  supabase: SupabaseClient,
  doctorId: string,
  tenantId: string | null | undefined
): Promise<PanelPlaceRow[]> {
  const { data, error } = await supabase
    .from('doctor_locations')
    .select('id, name_ar, is_main, tenant_id, visit_fee_egp')
    .eq('doctor_id', doctorId)
    .eq('is_active', true)
    .order('is_main', { ascending: false })
    .order('sort_order', { ascending: true });
  if (error) throw new Error(error.message);
  const here = ((data ?? []) as PanelPlaceRow[]).filter((p) => !tenantId || !p.tenant_id || p.tenant_id === tenantId);
  return here.length > 1 ? here : [];
}

/**
 * Which clinic a queue entry, booking or invoice is at. One with no clinic, or
 * a clinic no longer offered, counts as the first (main) one, so nobody
 * disappears from the screen. null = the doctor has nothing to split.
 */
export function placeOf<P extends PanelPlace>(places: P[], locationId: string | null | undefined): P | null {
  if (places.length < 2) return null;
  return places.find((p) => p.id === locationId) ?? places[0] ?? null;
}

/** Is it at the chosen clinic? Always true with nothing chosen or nothing to split. */
export function atPlace(
  places: PanelPlace[],
  chosen: string | null | undefined,
  locationId: string | null | undefined
): boolean {
  if (!chosen || places.length < 2) return true;
  return placeOf(places, locationId)?.id === chosen;
}
