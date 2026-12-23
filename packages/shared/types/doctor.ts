import type { UrgencyLevel } from './enums';

// ─── Specialty ───────────────────────────────────────────────────────────────

export interface Specialty {
  id: string;
  name_ar: string;
  name_en: string;
  parent_specialty_id: string | null;
  urgency_default: UrgencyLevel;
  icon_code: string;
  is_active: boolean;
  sort_order: number;
}

// ─── Doctor ──────────────────────────────────────────────────────────────────

export interface Doctor {
  id: string;
  tenant_id: string;
  name_ar: string;
  name_en: string | null;
  title_ar: string;
  specialty_id: string;
  sub_specialty_ids: string[];
  bio_ar: string | null;
  photo_url: string | null;
  languages: string[];
  governorate_id: string;
  clinic_address_ar: string;
  location: {
    lat: number;
    lng: number;
  } | null;
  consultation_fee_egp: number;
  accepts_insurance: boolean;
  insurance_providers: string[];
  accepting_new_patients: boolean;
  available_for_booking: boolean;
  rating_avg: number;
  rating_count: number;
  his_doctor_id: string | null;
  is_active: boolean;
  offers_telehealth: boolean;
  telehealth_fee_egp: number | null;
  created_at: string;
  updated_at: string;
}

// ─── Doctor Availability ─────────────────────────────────────────────────────

export interface DoctorAvailability {
  id: string;
  doctor_id: string;
  tenant_id: string | null;
  source: 'native' | 'his_sync';
  slot_datetime: string;
  duration_minutes: number;
  is_booked: boolean;
  his_slot_id: string | null;
  created_at: string;
}

// ─── Matched Doctor (from geo-matching RPCs) ────────────────────────────────

export interface MatchedDoctor {
  id: string;
  nameAr: string;
  titleAr: string;
  specialtyId: string;
  specialtyNameAr: string;
  governorateNameAr: string;
  clinicAddressAr: string | null;
  consultationFeeEgp: number | null;
  ratingAvg: number;
  ratingCount: number;
  languages: string[];
  photoUrl: string | null;
  distanceKm: number;
  insuranceAccepted: boolean;
  insuranceProviderNameAr?: string;
  offersTelehealth: boolean;
  /** English versions, each present only when it was entered. */
  nameEn?: string | null;
  titleEn?: string | null;
  specialtyNameEn?: string | null;
  governorateNameEn?: string | null;
  clinicAddressEn?: string | null;
  insuranceProviderNameEn?: string | null;
  bioAr?: string | null;
  bioEn?: string | null;
  yearsOfExperience?: number | null;
  telehealthFeeEgp: number | null;
  /**
   * The doctor's active clinics (doctor_locations), nearest to the patient
   * first when their location is known, else the main clinic first.
   * clinicAddressAr / consultationFeeEgp / distanceKm then describe the first.
   */
  places?: MatchedPlace[];
}

export interface MatchedPlace {
  id: string;
  nameAr: string;
  addressAr: string | null;
  areaAr: string | null;
  governorateNameAr: string | null;
  nameEn?: string | null;
  addressEn?: string | null;
  governorateNameEn?: string | null;
  feeEgp: number | null;
  distanceKm: number | null;
  mapUrl: string | null;
}

export interface DoctorRecommendation {
  doctors: MatchedDoctor[];
  specialtyNameAr: string;
  specialtyNameEn?: string | null;
  urgencyLevel: 'routine' | 'urgent' | 'emergency';
  summaryAr: string;
}

// ─── Doctor Rating ───────────────────────────────────────────────────────────

export interface DoctorRating {
  id: string;
  doctor_id: string;
  patient_id: string;
  session_id: string | null;
  rating: number;
  comment_ar: string | null;
  created_at: string;
}

// ─── Insurance ────────────────────────────────────────────────────────────────

export interface InsuranceProvider {
  id: string;
  code: string;
  name_ar: string;
  name_en: string;
  type: 'private' | 'government' | 'none';
  logo_url: string | null;
  is_active: boolean;
  sort_order: number;
}

export interface DoctorInsurance {
  id: string;
  doctor_id: string;
  insurance_provider_id: string;
  is_active: boolean;
}
