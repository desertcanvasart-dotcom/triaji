import { requireAdmin } from '@/lib/auth/session';
import { createAdminClient } from '@/lib/supabase/server';
import Link from 'next/link';
import { canTakeBookings } from '@/lib/auth/types';
import NewAppointmentButton from '@/components/clinic/NewAppointmentButton';
import AppointmentActions from '@/components/clinic/AppointmentActions';
import { CANCELLED_BY_LABEL, cancelReasonLabel, type CancelledBy } from '@triaji/shared/constants/cancellation';
import { bookingsAwaitingPayment } from '@triaji/shared/lib/booking/awaiting-payment';
import PageHeader from '@/components/ui/PageHeader';

export default async function AppointmentsPage() {
  const admin = await requireAdmin();
  const tenantId = admin.tenant_id;

  if (!tenantId) {
    return (
      <div className="text-center py-20">
        <span className="text-4xl mb-3 block">⚠️</span>
        <p className="text-gray-500">لا يوجد عيادة مرتبطة بحسابك</p>
      </div>
    );
  }

  const supabase = createAdminClient();

  // Fetch active doctors
  const { data: doctors } = await supabase
    .from('doctors')
    .select('id, name_ar, name_en, title_ar')
    .eq('tenant_id', tenantId)
    .eq('is_active', true)
    .order('name_ar', { ascending: true });

  const today = new Date().toISOString().split('T')[0];

  // Fetch today's bookings per doctor. Patient name/phone live on `patients`
  // (joined via patient_id), not on `bookings` — embed and flatten.
  const { data: rawBookings } = await supabase
    .from('bookings')
    .select('id, doctor_id, patient_id, appointment_datetime, status, cancelled_by, cancellation_reason, patients:patient_id(name_ar, phone_number)')
    .eq('tenant_id', tenantId)
    .gte('appointment_datetime', `${today}T00:00:00`)
    .lte('appointment_datetime', `${today}T23:59:59`)
    .order('appointment_datetime', { ascending: true });

  const todayBookings = (rawBookings ?? []).map((b) => {
    const p = (Array.isArray(b.patients) ? b.patients[0] : b.patients) as
      | { name_ar?: string | null; phone_number?: string | null }
      | null
      | undefined;
    return {
      id: b.id,
      doctor_id: b.doctor_id,
      appointment_datetime: b.appointment_datetime,
      status: b.status,
      patient_id: b.patient_id as string,
      cancelled_by: (b.cancelled_by as string | null) ?? null,
      cancellation_reason: (b.cancellation_reason as string | null) ?? null,
      patient_name: p?.name_ar ?? null,
      patient_phone: p?.phone_number ?? null,
    };
  });

  // Appointments after today — where a booking reception just took shows up.
  // Slots are a floating clinic-local wall clock, so "tomorrow 00:00" in the
  // same naive form is the right lower bound.
  const tomorrow = new Date(`${today}T00:00:00Z`);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const { data: rawUpcoming } = await supabase
    .from('bookings')
    .select('id, doctor_id, appointment_datetime, status, booked_by_role, booked_by_name, patients:patient_id(name_ar, phone_number)')
    .eq('tenant_id', tenantId)
    .gte('appointment_datetime', tomorrow.toISOString())
    .in('status', ['pending', 'confirmed'])
    .order('appointment_datetime', { ascending: true })
    .limit(50);

  const awaiting = await bookingsAwaitingPayment(supabase, [...todayBookings, ...(rawUpcoming ?? [])]);

  const doctorNames = new Map((doctors ?? []).map((d) => [d.id as string, `${d.title_ar ?? 'د.'} ${d.name_ar}`]));
  const upcoming = (rawUpcoming ?? []).map((b) => {
    const p = (Array.isArray(b.patients) ? b.patients[0] : b.patients) as
      | { name_ar?: string | null; phone_number?: string | null }
      | null
      | undefined;
    return {
      id: b.id as string,
      when: new Date(b.appointment_datetime as string).toLocaleString('ar-EG', {
        timeZone: 'UTC',
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }),
      doctor: doctorNames.get(b.doctor_id as string) ?? '',
      patient_name: p?.name_ar ?? null,
      patient_phone: p?.phone_number ?? null,
      booked_by: b.booked_by_role ? ((b.booked_by_name as string | null) ?? 'العيادة') : null,
    };
  });

  // How many times each of today's patients did not show up at this clinic before.
  const noShowCounts = new Map<string, number>();
  const todayPatientIds = [...new Set(todayBookings.map((b) => b.patient_id).filter(Boolean))];
  if (todayPatientIds.length > 0) {
    const { data: noShows } = await supabase
      .from('bookings')
      .select('patient_id')
      .eq('tenant_id', tenantId)
      .eq('status', 'no_show')
      .in('patient_id', todayPatientIds);
    for (const row of noShows ?? []) {
      const id = row.patient_id as string;
      noShowCounts.set(id, (noShowCounts.get(id) ?? 0) + 1);
    }
  }

  const bookingsByDoctor = new Map<string, typeof todayBookings>();
  for (const b of todayBookings ?? []) {
    const doctorId = b.doctor_id as string;
    if (!bookingsByDoctor.has(doctorId)) bookingsByDoctor.set(doctorId, []);
    bookingsByDoctor.get(doctorId)!.push(b);
  }

  return (
    <div dir="rtl">
      <PageHeader
        icon="📅"
        title="المواعيد"
        subtitle={<>اليوم: {today}</>}
        action={canTakeBookings(admin.role) ? <NewAppointmentButton /> : undefined}
      />

      {!doctors || doctors.length === 0 ? (
        <div className="text-center py-20 bg-white rounded-2xl shadow-card">
          <span className="text-4xl mb-3 block">⚕️</span>
          <p className="text-gray-500">لا يوجد أطباء مسجلين</p>
        </div>
      ) : (
        <div className="space-y-6">
          {doctors.map((doctor) => {
            const bookings = bookingsByDoctor.get(doctor.id as string) ?? [];
            return (
              <div key={doctor.id} className="bg-white rounded-2xl p-5 shadow-card">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-lg font-semibold text-gray-900">
                      {doctor.title_ar ?? 'د.'} {doctor.name_ar}
                    </h2>
                    <p className="text-xs text-gray-400">
                      {bookings.length} موعد اليوم
                    </p>
                  </div>
                  <Link
                    href={`/doctors/${doctor.id}/availability`}
                    className="text-sm text-teal-600 hover:text-teal-700 font-medium"
                  >
                    إدارة الجدول →
                  </Link>
                </div>

                {bookings.length === 0 ? (
                  <p className="text-sm text-gray-400 py-4 text-center">
                    لا توجد مواعيد لهذا اليوم
                  </p>
                ) : (
                  <div className="divide-y divide-gray-100">
                    {bookings.map((booking) => {
                      const time = new Date(booking.appointment_datetime as string)
                        .toLocaleTimeString('ar-EG', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit' });
                      const statusMap: Record<string, { label: string; className: string }> = {
                        pending: { label: 'قادم', className: 'bg-yellow-100 text-yellow-700' },
                        confirmed: { label: 'مؤكد', className: 'bg-teal-100 text-teal-800' },
                        completed: { label: 'مكتمل', className: 'bg-green-100 text-green-700' },
                        cancelled: { label: 'ملغي', className: 'bg-rose-100 text-rose-600' },
                        no_show: { label: 'لم يحضر', className: 'bg-gray-100 text-gray-600' },
                      };
                      const badge = awaiting.has(booking.id as string)
                        ? { label: 'في انتظار الدفع', className: 'bg-amber-100 text-amber-800' }
                        : statusMap[booking.status as string] ?? { label: 'قادم', className: 'bg-yellow-100 text-yellow-700' };

                      return (
                        <div key={booking.id} className="flex items-center justify-between py-3">
                          <div className="flex items-center gap-3">
                            <span className="text-sm font-mono text-gray-500 w-16" dir="ltr">
                              {time}
                            </span>
                            <div>
                              <p className="text-sm font-medium text-gray-800">
                                {booking.patient_name ?? 'مريض'}
                              </p>
                              {booking.patient_phone && (
                                <p className="text-xs text-gray-400" dir="ltr">
                                  {booking.patient_phone}
                                </p>
                              )}
                              {(noShowCounts.get(booking.patient_id) ?? 0) > 0 && (
                                <p className="text-xs text-rose-600">
                                  ⚠ مرات عدم الحضور قبل كده: {noShowCounts.get(booking.patient_id)}
                                </p>
                              )}
                            </div>
                          </div>
                          <div className="flex flex-col items-end gap-1.5">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${badge.className}`}>
                              {badge.label}
                            </span>
                            {booking.status === 'cancelled' && (booking.cancelled_by || booking.cancellation_reason) && (
                              <span className="text-xs text-gray-500">
                                {booking.cancelled_by && booking.cancelled_by in CANCELLED_BY_LABEL
                                  ? `من ${CANCELLED_BY_LABEL[booking.cancelled_by as CancelledBy].ar}`
                                  : ''}
                                {booking.cancelled_by && booking.cancellation_reason ? ' — ' : ''}
                                {cancelReasonLabel(booking.cancellation_reason, 'ar')}
                              </span>
                            )}
                            <AppointmentActions
                              bookingId={booking.id as string}
                              status={booking.status as string}
                              appointmentDatetime={booking.appointment_datetime as string}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="bg-white rounded-2xl p-5 mt-6 shadow-card">
        <h2 className="text-lg font-semibold text-gray-900 mb-1">المواعيد القادمة</h2>
        <p className="text-xs text-gray-400 mb-4">الحجوزات بعد النهارده</p>
        {upcoming.length === 0 ? (
          <p className="text-sm text-gray-400 py-4 text-center">لا توجد مواعيد قادمة</p>
        ) : (
          <div className="divide-y divide-gray-100">
            {upcoming.map((b) => (
              <div key={b.id} className="flex items-center justify-between py-3 gap-3">
                <div>
                  <p className="text-sm font-medium text-gray-800">{b.patient_name ?? 'مريض'}</p>
                  <p className="text-xs text-gray-400">
                    <bdi>{b.doctor}</bdi>
                    {b.patient_phone && (
                      <>
                        {' · '}
                        <bdi dir="ltr">{b.patient_phone}</bdi>
                      </>
                    )}
                  </p>
                </div>
                <div className="text-left">
                  <p className="text-sm text-gray-700">{b.when}</p>
                  {awaiting.has(b.id) && <p className="text-xs font-medium text-amber-700">في انتظار الدفع أونلاين</p>}
                  {/* Only bookings taken by staff carry a name. */}
                  {b.booked_by && <p className="text-xs text-gray-400">حجز بواسطة: {b.booked_by}</p>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
