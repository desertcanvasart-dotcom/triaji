'use client';

import { useState, useEffect, useCallback } from 'react';
import Modal from '@/components/ui/Modal';
import { showToast } from '@/components/ui/Toast';

interface DoctorOption {
  id: string;
  name_ar: string;
  name_en: string | null;
}

interface SlotOption {
  id: string;
  slot_datetime: string;
  duration_minutes: number;
  is_booked: boolean;
  location_id?: string | null;
}

interface ClinicOption {
  id: string;
  name_ar: string;
  name_en: string | null;
  is_main: boolean;
}

interface Props {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
  /** The clinic panel is Arabic; the platform/tenant pages are English. */
  lang?: 'en' | 'ar';
}

const STRINGS = {
  title:        { en: 'New booking', ar: 'حجز موعد جديد' },
  doctor:       { en: 'Doctor', ar: 'الدكتور' },
  pickDoctor:   { en: 'Select a doctor...', ar: 'اختار الدكتور...' },
  slot:         { en: 'Open slot', ar: 'الموعد المتاح' },
  doctorFirst:  { en: 'Select a doctor first', ar: 'اختار الدكتور الأول' },
  loadingSlots: { en: 'Loading slots...', ar: 'جاري تحميل المواعيد...' },
  noSlots:      { en: 'No open slots', ar: 'مفيش مواعيد متاحة' },
  pickSlot:     { en: 'Select a slot...', ar: 'اختار الموعد...' },
  name:         { en: 'Patient name', ar: 'اسم المريض' },
  phone:        { en: 'Patient phone', ar: 'موبايل المريض' },
  notes:        { en: 'Notes (optional)', ar: 'ملاحظات (اختياري)' },
  cancel:       { en: 'Cancel', ar: 'إلغاء' },
  create:       { en: 'Create booking', ar: 'احجز الموعد' },
  creating:     { en: 'Creating...', ar: 'جاري الحجز...' },
  missing:      {
    en: 'Pick a doctor, a slot, and enter the patient name and phone.',
    ar: 'اختار الدكتور والموعد واكتب اسم المريض ورقم الموبايل.',
  },
  created:      { en: 'Booking created.', ar: 'تم حجز الموعد.' },
  createdSent:  { en: 'Booking created — confirmation sent to the patient.', ar: 'تم حجز الموعد وإرسال تأكيد للمريض.' },
  createdNoMsg: {
    en: 'Booking created, but the confirmation message could not be sent.',
    ar: 'تم حجز الموعد، لكن رسالة التأكيد ماتبعتتش للمريض.',
  },
  failed:       { en: 'Failed to create booking.', ar: 'تعذر حجز الموعد.' },
} as const;

/** Format a floating clinic-local slot (naive Z) — display in UTC so the stored
 *  wall-clock shows exactly, matching the slot manager convention. */
function formatSlot(iso: string, lang: 'en' | 'ar'): string {
  return new Date(iso).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-GB', {
    timeZone: 'UTC',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export default function NewBookingModal({ open, onClose, onCreated, lang = 'en' }: Props) {
  const t = (key: keyof typeof STRINGS) => STRINGS[key][lang];
  const [doctors, setDoctors] = useState<DoctorOption[]>([]);
  const [doctorId, setDoctorId] = useState('');
  const [slots, setSlots] = useState<SlotOption[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [clinics, setClinics] = useState<ClinicOption[]>([]);
  const [slotId, setSlotId] = useState('');
  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Load the tenant's doctors when the modal opens.
  useEffect(() => {
    if (!open) return;
    fetch('/api/admin/doctors?limit=500')
      .then((r) => r.json())
      .then((d) => setDoctors(d.doctors ?? []))
      .catch(() => setDoctors([]));
  }, [open]);

  // Reset when closed.
  useEffect(() => {
    if (!open) {
      setDoctorId('');
      setSlots([]);
      setSlotId('');
      setPatientName('');
      setPatientPhone('');
      setNotes('');
    }
  }, [open]);

  const loadSlots = useCallback(async (id: string) => {
    setSlotsLoading(true);
    setSlots([]);
    setSlotId('');
    try {
      const from = new Date().toISOString();
      const to = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString();
      const [res, offRes] = await Promise.all([
        fetch(`/api/admin/doctors/${id}/slots?from=${from}&to=${to}`),
        fetch(`/api/admin/doctors/${id}/time-off`),
      ]);
      const data = await res.json().catch(() => null);
      const off = await offRes.json().catch(() => null);
      // Days off / time off: the server refuses these slots, so don't offer them.
      const blocks: { starts_at: string; ends_at: string }[] = off?.time_off ?? [];
      const isOff = (s: SlotOption) => {
        const start = new Date(s.slot_datetime).getTime();
        const end = start + (s.duration_minutes ?? 30) * 60_000;
        return blocks.some(
          (b) => start < new Date(b.ends_at).getTime() && new Date(b.starts_at).getTime() < end
        );
      };
      const open = (data?.slots ?? []).filter(
        (s: SlotOption) =>
          !s.is_booked && new Date(s.slot_datetime).getTime() > Date.now() && !isOff(s)
      );
      setClinics(data?.locations ?? []);
      setSlots(open);
    } catch {
      setSlots([]);
    } finally {
      setSlotsLoading(false);
    }
  }, []);

  /** " — clinic name" for a doctor with several clinics; no clinic = the main one. */
  function clinicSuffix(s: SlotOption): string {
    if (clinics.length < 2) return '';
    const c = clinics.find((x) => x.id === s.location_id) ?? clinics.find((x) => x.is_main);
    return c ? ` — ${lang === 'ar' ? c.name_ar : c.name_en || c.name_ar}` : '';
  }

  function onDoctorChange(id: string) {
    setDoctorId(id);
    if (id) loadSlots(id);
    else setSlots([]);
  }

  async function handleSubmit() {
    if (!doctorId || !slotId || !patientName.trim() || !patientPhone.trim()) {
      showToast(t('missing'), 'error');
      return;
    }
    setSaving(true);
    const res = await fetch('/api/admin/bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        doctor_id: doctorId,
        slot_id: slotId,
        patient_name: patientName.trim(),
        patient_phone: patientPhone.trim(),
        notes: notes.trim() || undefined,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      // `confirmation_channel` is null when neither WhatsApp nor SMS went out.
      if (data.confirmation_channel) showToast(t('createdSent'), 'success');
      else if ('confirmation_channel' in data) showToast(t('createdNoMsg'), 'error');
      else showToast(t('created'), 'success');
      onCreated();
      onClose();
    } else {
      showToast(data.error ?? t('failed'), 'error');
    }
    setSaving(false);
  }

  return (
    <Modal open={open} onClose={onClose} title={t('title')} maxWidth="max-w-lg">
      <div className="space-y-4" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
        <div>
          <label className="label">{t('doctor')}</label>
          <select value={doctorId} onChange={(e) => onDoctorChange(e.target.value)} className="input-field w-full">
            <option value="">{t('pickDoctor')}</option>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>{lang === 'ar' ? d.name_ar : d.name_en || d.name_ar}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="label">{t('slot')}</label>
          <select
            value={slotId}
            onChange={(e) => setSlotId(e.target.value)}
            className="input-field w-full"
            disabled={!doctorId || slotsLoading}
          >
            <option value="">
              {!doctorId ? t('doctorFirst') : slotsLoading ? t('loadingSlots') : slots.length === 0 ? t('noSlots') : t('pickSlot')}
            </option>
            {slots.map((s) => (
              <option key={s.id} value={s.id}>{formatSlot(s.slot_datetime, lang)} ({s.duration_minutes}{lang === 'ar' ? ' د' : 'm'}){clinicSuffix(s)}</option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">{t('name')}</label>
            <input type="text" value={patientName} onChange={(e) => setPatientName(e.target.value)} className="input-field w-full" />
          </div>
          <div>
            <label className="label">{t('phone')}</label>
            <input type="tel" dir="ltr" value={patientPhone} onChange={(e) => setPatientPhone(e.target.value)} placeholder="01XXXXXXXXX" className="input-field w-full" />
          </div>
        </div>

        <div>
          <label className="label">{t('notes')}</label>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="input-field w-full" />
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <button onClick={onClose} className="btn-secondary" disabled={saving}>{t('cancel')}</button>
          <button onClick={handleSubmit} className="btn-primary" disabled={saving}>
            {saving ? t('creating') : t('create')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
