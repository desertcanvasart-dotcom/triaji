/**
 * Doctor Matcher
 * Matches patients to nearby doctors using PostGIS RPCs.
 * Three strategies in order: geo → governorate → specialty-only fallback.
 */

import { createServerClient } from '@triaji/shared/supabase';
import type { MatchedDoctor, MatchedPlace } from '@triaji/shared/types';
import { kmBetween, publicPlacesFor } from '@/lib/booking/place';
import { hospitalDoctorIds } from './hospital';

export interface DoctorMatchInput {
  specialtyId: string;
  patientLat: number | null;
  patientLng: number | null;
  governorateId: string | null;
  tenantId: string | null;
  radiusKm?: number;
  insuranceCode?: string | null;
}

const MAX_DOCTORS = 5;

interface RpcDoctorRow {
  id: string;
  name_ar: string;
  title_ar: string | null;
  specialty_id: string;
  specialty_name_ar: string;
  governorate_name_ar: string;
  clinic_address_ar: string | null;
  consultation_fee_egp: number | null;
  rating_avg: number | null;
  rating_count: number | null;
  languages: string[] | null;
  photo_url: string | null;
  distance_km: number | null;
  offers_telehealth?: boolean;
  telehealth_fee_egp?: number | null;
}

function mapDoctor(d: RpcDoctorRow): MatchedDoctor {
  return {
    id: d.id,
    nameAr: d.name_ar,
    titleAr: d.title_ar ?? 'دكتور',
    specialtyId: d.specialty_id,
    specialtyNameAr: d.specialty_name_ar,
    governorateNameAr: d.governorate_name_ar,
    clinicAddressAr: d.clinic_address_ar,
    consultationFeeEgp: d.consultation_fee_egp,
    ratingAvg: d.rating_avg ?? 0,
    ratingCount: d.rating_count ?? 0,
    languages: d.languages ?? ['ar'],
    photoUrl: d.photo_url,
    distanceKm: d.distance_km ?? 0,
    insuranceAccepted: false,
    offersTelehealth: d.offers_telehealth ?? false,
    telehealthFeeEgp: d.telehealth_fee_egp ?? null,
  };
}

/**
 * Enrich matched doctors with insurance acceptance information.
 * Sorts insurance-accepting doctors first.
 */
async function enrichWithInsurance(
  doctors: MatchedDoctor[],
  insuranceCode: string | null
): Promise<MatchedDoctor[]> {
  if (!insuranceCode || insuranceCode === 'no_insurance' || doctors.length === 0) {
    return doctors.map((d) => ({ ...d, insuranceAccepted: false }));
  }

  const supabase = createServerClient();
  const doctorIds = doctors.map((d) => d.id);

  // Get insurance provider ID
  const { data: provider } = await supabase
    .from('insurance_providers')
    .select('id, name_ar, name_en')
    .eq('code', insuranceCode)
    .single();

  if (!provider) {
    return doctors.map((d) => ({ ...d, insuranceAccepted: false }));
  }

  // Check which doctors accept this insurance
  const { data: acceptingDoctors } = await supabase
    .from('doctor_insurance')
    .select('doctor_id')
    .in('doctor_id', doctorIds)
    .eq('insurance_provider_id', provider.id)
    .eq('is_active', true);

  const acceptingIds = new Set((acceptingDoctors ?? []).map((d) => d.doctor_id as string));
  const providerNameAr = provider.name_ar as string;

  // Sort: insurance-accepting doctors first, then the rest
  const enriched = doctors.map((d) => ({
    ...d,
    insuranceAccepted: acceptingIds.has(d.id),
    insuranceProviderNameAr: acceptingIds.has(d.id) ? providerNameAr : undefined,
    insuranceProviderNameEn: acceptingIds.has(d.id) ? (provider.name_en as string | null) : undefined,
  }));

  return enriched.sort((a, b) => {
    if (a.insuranceAccepted && !b.insuranceAccepted) return -1;
    if (!a.insuranceAccepted && b.insuranceAccepted) return 1;
    return 0;
  });
}

/**
 * What the searches leave out: the English names, and the doctor's own details.
 * Whatever has no English stays Arabic.
 */
async function withProfile(
  supabase: ReturnType<typeof createServerClient>,
  doctors: MatchedDoctor[]
): Promise<MatchedDoctor[]> {
  if (doctors.length === 0) return doctors;
  const { data, error } = await supabase
    .from('doctors')
    .select('id, name_en, title_en, bio_ar, bio_en, years_of_experience, specialties:specialty_id ( name_en ), governorates:governorate_id ( name_en )')
    .in('id', doctors.map((d) => d.id));
  if (error) console.error('[doctor-matcher] doctor details failed:', error.message);
  type Named = { name_en: string | null } | null;
  type ProfileRow = {
    id: string;
    name_en: string | null;
    title_en: string | null;
    bio_ar: string | null;
    bio_en: string | null;
    years_of_experience: number | null;
    specialties: Named;
    governorates: Named;
  };
  const byId = new Map(((data ?? []) as unknown as ProfileRow[]).map((r) => [r.id, r]));
  return doctors.map((d) => {
    const row = byId.get(d.id);
    return {
      ...d,
      nameEn: row?.name_en,
      titleEn: row?.title_en,
      bioAr: row?.bio_ar,
      bioEn: row?.bio_en,
      yearsOfExperience: row?.years_of_experience,
      specialtyNameEn: row?.specialties?.name_en,
      governorateNameEn: row?.governorates?.name_en,
    };
  });
}

/**
 * Attach each doctor's active clinics (batch 4, stage C). With the patient's
 * location, clinics are ordered nearest first and the card's address, fee and
 * distance describe the nearest; without it, the main clinic leads.
 */
async function withPlaces(
  supabase: ReturnType<typeof createServerClient>,
  doctors: MatchedDoctor[],
  patientLat: number | null,
  patientLng: number | null
): Promise<MatchedDoctor[]> {
  if (doctors.length === 0) return doctors;
  const byDoctor = await publicPlacesFor(supabase, doctors.map((d) => d.id));
  const here = patientLat !== null && patientLng !== null;
  return doctors.map((d) => {
    const list = byDoctor.get(d.id);
    if (!list || list.length === 0) return d;
    const places: MatchedPlace[] = list.map((p) => ({
      id: p.id,
      nameAr: p.name_ar,
      addressAr: p.address_ar,
      areaAr: p.area_ar,
      governorateNameAr: p.governorate_ar,
      nameEn: p.name_en,
      addressEn: p.address_en,
      governorateNameEn: p.governorate_en,
      feeEgp: p.fee_egp,
      distanceKm:
        here && p.lat !== null && p.lng !== null
          ? kmBetween(patientLat, patientLng, p.lat, p.lng)
          : null,
      mapUrl: p.lat !== null && p.lng !== null ? `https://www.google.com/maps?q=${p.lat},${p.lng}` : null,
    }));
    if (here) {
      places.sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity));
    }
    const first = places[0]!;
    const lead = list.find((p) => p.id === first.id);
    const street = [first.addressAr, first.areaAr].filter(Boolean).join('، ');
    return {
      ...d,
      places,
      clinicAddressAr: street || d.clinicAddressAr,
      clinicAddressEn: lead?.address_en ?? null,
      consultationFeeEgp: first.feeEgp ?? d.consultationFeeEgp,
      governorateNameAr: first.governorateNameAr ?? d.governorateNameAr,
      governorateNameEn: first.governorateNameAr ? first.governorateNameEn : d.governorateNameEn,
      distanceKm: first.distanceKm ?? d.distanceKm,
    };
  });
}

/**
 * Match doctors to a patient based on specialty and location.
 * Strategy 1: PostGIS proximity search (if lat/lng available)
 * Strategy 2: Governorate fallback (if governorate known)
 * Strategy 3: Any doctor with that specialty in Egypt
 *
 * With a hospital (tenantId), all three offer only that hospital's doctors.
 */
export async function matchDoctors(input: DoctorMatchInput): Promise<MatchedDoctor[]> {
  const supabase = createServerClient();
  let matched: MatchedDoctor[] = [];

  // The database functions also return doctors who belong to no hospital, so a
  // hospital's chat asks for more rows and keeps only its own doctors.
  const hospital = input.tenantId ? await hospitalDoctorIds(supabase, input.tenantId, input.specialtyId) : null;
  if (hospital?.length === 0) return [];
  const limit = hospital ? 500 : MAX_DOCTORS;
  const offered = (rows: unknown) =>
    ((rows ?? []) as RpcDoctorRow[])
      .filter((d) => !hospital || hospital.includes(d.id))
      .slice(0, MAX_DOCTORS)
      .map(mapDoctor);

  // Strategy 1: precise geo-match if lat/lng available
  if (input.patientLat !== null && input.patientLng !== null) {
    const { data, error } = await supabase.rpc('find_doctors_near', {
      p_specialty_id: input.specialtyId,
      p_patient_lat: input.patientLat,
      p_patient_lng: input.patientLng,
      p_radius_km: input.radiusKm ?? 100,
      p_tenant_id: input.tenantId,
      p_limit: limit,
    });

    if (!error) matched = offered(data);

    // Expand radius to 200km if no results within initial radius
    if (matched.length === 0 && !error) {
      const { data: wider } = await supabase.rpc('find_doctors_near', {
        p_specialty_id: input.specialtyId,
        p_patient_lat: input.patientLat,
        p_patient_lng: input.patientLng,
        p_radius_km: 200,
        p_tenant_id: input.tenantId,
        p_limit: limit,
      });
      matched = offered(wider);
    }
  }

  // Strategy 2: governorate fallback if no precise location
  if (matched.length === 0 && input.governorateId) {
    const { data } = await supabase.rpc('find_doctors_by_governorate', {
      p_specialty_id: input.specialtyId,
      p_governorate_id: input.governorateId,
      p_tenant_id: input.tenantId,
      p_limit: limit,
    });
    matched = offered(data);
  }

  // Strategy 3: specialty-only fallback (any doctor in Egypt, or in the hospital)
  if (matched.length === 0) {
    let query = supabase
      .from('doctors')
      .select('id, name_ar, title_ar, specialty_id, clinic_address_ar, consultation_fee_egp, rating_avg, rating_count, languages, photo_url, governorate_id, offers_telehealth, telehealth_fee_egp')
      .eq('specialty_id', input.specialtyId)
      .eq('is_active', true)
      .eq('accepting_new_patients', true);
    if (hospital) query = query.in('id', hospital);
    const { data: fallback } = await query.order('rating_avg', { ascending: false }).limit(MAX_DOCTORS);

    if (fallback && fallback.length > 0) {
      // Need to fetch specialty and governorate names separately
      const specialtyIds = [...new Set(fallback.map((d) => d.specialty_id as string))];
      const govIds = [...new Set(fallback.map((d) => d.governorate_id as string))];

      const [{ data: specs }, { data: govs }] = await Promise.all([
        supabase.from('specialties').select('id, name_ar').in('id', specialtyIds),
        supabase.from('governorates').select('id, name_ar').in('id', govIds),
      ]);

      const specMap = new Map((specs ?? []).map((s) => [s.id as string, s.name_ar as string]));
      const govMap = new Map((govs ?? []).map((g) => [g.id as string, g.name_ar as string]));

      matched = fallback.map((d) => ({
        id: d.id as string,
        nameAr: d.name_ar as string,
        titleAr: (d.title_ar as string | null) ?? 'دكتور',
        specialtyId: d.specialty_id as string,
        specialtyNameAr: specMap.get(d.specialty_id as string) ?? '',
        governorateNameAr: govMap.get(d.governorate_id as string) ?? '',
        clinicAddressAr: d.clinic_address_ar as string | null,
        consultationFeeEgp: d.consultation_fee_egp as number | null,
        ratingAvg: (d.rating_avg as number | null) ?? 0,
        ratingCount: (d.rating_count as number | null) ?? 0,
        languages: (d.languages as string[] | null) ?? ['ar'],
        photoUrl: d.photo_url as string | null,
        distanceKm: 0,
        insuranceAccepted: false,
        offersTelehealth: (d.offers_telehealth as boolean | null) ?? false,
        telehealthFeeEgp: (d.telehealth_fee_egp as number | null) ?? null,
      }));
    }
  }

  matched = await withProfile(supabase, matched);

  // Each doctor's clinics: the nearest (or main) one leads the card.
  matched = await withPlaces(supabase, matched, input.patientLat, input.patientLng);

  // Enrich all matched doctors with insurance information
  return enrichWithInsurance(matched, input.insuranceCode ?? null);
}
