export type DoctorStatus = 'active' | 'hidden' | 'inactive';

export const DOCTOR_STATUS_LABEL: Record<DoctorStatus, string> = {
  active: 'Active',
  hidden: 'Hidden from patients',
  inactive: 'Inactive',
};

/** With "Available for booking" off, patients are never shown the doctor. */
export function doctorStatus(doctor: { is_active: boolean; available_for_booking: boolean }): DoctorStatus {
  if (!doctor.is_active) return 'inactive';
  return doctor.available_for_booking ? 'active' : 'hidden';
}
