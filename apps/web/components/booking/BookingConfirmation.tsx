'use client';

import { useState } from 'react';
import type { Lang } from '@triaji/shared/i18n';

// ─── Translations ─────────────────────────────────────────────────────────────

const t = {
  bookingSuccess: { ar: 'تم الحجز بنجاح', en: 'Booking confirmed' },
  appointmentDetails: { ar: 'تفاصيل الموعد', en: 'Appointment details' },
  doctor: { ar: 'الدكتور', en: 'Doctor' },
  specialty: { ar: 'التخصص', en: 'Specialty' },
  date: { ar: 'التاريخ', en: 'Date' },
  time: { ar: 'الوقت', en: 'Time' },
  address: { ar: 'العنوان', en: 'Address' },
  fee: { ar: 'رسوم الكشف', en: 'Consultation fee' },
  egp: { ar: 'جنيه', en: 'EGP' },
  paymentNotStarted: {
    ar: 'الدفع الأونلاين مش شغال دلوقتي. حجزك مؤكد، وتقدر تدفع في العيادة.',
    en: 'Online payment is not working right now. Your booking is confirmed and you can pay at the clinic.',
  },
  confirmationWhatsapp: {
    ar: 'تم إرسال تفاصيل الموعد إلى واتساب',
    en: 'Appointment details sent via WhatsApp',
  },
  confirmationSms: {
    ar: 'تم إرسال تفاصيل الموعد عبر رسالة نصية',
    en: 'Appointment details sent via SMS',
  },
  confirmationPending: {
    ar: 'سيتم إرسال تفاصيل الموعد قريباً',
    en: 'Appointment details will be sent shortly',
  },
  consentQuestion: {
    ar: 'هل توافق على مشاركة سجلك الطبي مع',
    en: 'Do you consent to sharing your medical record with',
  },
  consentBefore: { ar: 'قبل موعدك؟', en: 'before your appointment?' },
  consentYes: { ar: 'نعم، أوافق', en: 'Yes, I consent' },
  consentNo: { ar: 'لا شكراً', en: 'No thanks' },
  consentGranted: { ar: 'تم مشاركة سجلك الطبي مع الدكتور', en: 'Medical record shared with the doctor' },
  consentDenied: { ar: 'لم يتم مشاركة السجل الطبي', en: 'Medical record not shared' },
  addToCalendar: { ar: 'إضافة إلى التقويم', en: 'Add to calendar' },
  bookAnother: { ar: 'حجز موعد آخر', en: 'Book another appointment' },
  goHome: { ar: 'العودة للرئيسية', en: 'Go home' },
} as const;

// ─── Types ────────────────────────────────────────────────────────────────────

interface BookingConfirmationProps {
  lang: Lang;
  doctorNameAr: string;
  doctorNameEn?: string;
  doctorId: string;
  specialtyNameAr: string;
  specialtyNameEn?: string;
  dateAr: string;
  dateEn?: string;
  timeAr: string;
  timeEn?: string;
  clinicAddressAr: string | null;
  clinicAddressEn?: string | null;
  consultationFeeEgp: number | null;
  confirmationSentTo: string;
  confirmationChannel: 'whatsapp' | 'sms' | 'both' | null;
  appointmentDatetime: string;
  onNewSession: () => void;
  onGoHome: () => void;
  /** The patient chose to pay online, but it was booked without a payment. */
  paymentNotStarted?: boolean;
}

// ─── ICS Generation ───────────────────────────────────────────────────────────

function generateICS(props: {
  doctorNameAr: string;
  specialtyNameAr: string;
  clinicAddressAr: string | null;
  appointmentDatetime: string;
}): string {
  const dt = new Date(props.appointmentDatetime);
  const endDt = new Date(dt.getTime() + 30 * 60 * 1000);

  const fmt = (d: Date) =>
    d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');

  return `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//DoctorTrio//Booking//AR
BEGIN:VEVENT
DTSTART:${fmt(dt)}
DTEND:${fmt(endDt)}
SUMMARY:موعد طبي - ${props.doctorNameAr}
DESCRIPTION:${props.specialtyNameAr}\\nدكتور تريو — الدكتور الصح في المكان الصح
LOCATION:${props.clinicAddressAr ?? ''}
STATUS:CONFIRMED
END:VEVENT
END:VCALENDAR`;
}

function downloadICS(icsContent: string) {
  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'triaji-appointment.ics';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function BookingConfirmation(props: BookingConfirmationProps) {
  const { lang } = props;
  const isRtl = lang === 'ar';
  const [consentGranted, setConsentGranted] = useState<boolean | null>(null);
  const [consentLoading, setConsentLoading] = useState(false);

  const doctorName = lang === 'en' && props.doctorNameEn ? props.doctorNameEn : props.doctorNameAr;
  const specialtyName = lang === 'en' && props.specialtyNameEn ? props.specialtyNameEn : props.specialtyNameAr;
  const dateDisplay = lang === 'en' && props.dateEn ? props.dateEn : props.dateAr;
  const timeDisplay = lang === 'en' && props.timeEn ? props.timeEn : props.timeAr;
  const addressDisplay = lang === 'en' && props.clinicAddressEn ? props.clinicAddressEn : props.clinicAddressAr;

  const handleConsent = async (grant: boolean) => {
    setConsentLoading(true);
    try {
      await fetch('/api/patient/consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          doctorId: props.doctorId,
          action: grant ? 'grant' : 'revoke',
          appointmentDatetime: props.appointmentDatetime,
        }),
      });
      setConsentGranted(grant);
    } catch {
      // Silent fail — consent is optional
    } finally {
      setConsentLoading(false);
    }
  };

  const channelText =
    props.confirmationChannel === 'whatsapp'
      ? t.confirmationWhatsapp[lang]
      : props.confirmationChannel === 'sms'
        ? t.confirmationSms[lang]
        : t.confirmationPending[lang];

  return (
    <div
      className="bg-white rounded-2xl p-6 shadow-card text-center animate-fade-in-up"
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      <div className="text-5xl mb-3">✅</div>
      <h2 className="text-xl font-bold text-gray-900 mb-4">
        {t.bookingSuccess[lang]}
      </h2>

      {/* Appointment Details */}
      <div className={`bg-gray-50 rounded-xl p-4 mb-4 ${isRtl ? 'text-right' : 'text-left'} space-y-2`}>
        <div className="flex items-center gap-2">
          <span>&#128105;&#8205;&#9877;&#65039;</span>
          <span className="font-semibold text-gray-800">{doctorName}</span>
        </div>
        <div className="flex items-center gap-2">
          <span>&#127975;</span>
          <span className="text-gray-600">{specialtyName}</span>
        </div>
        <div className="flex items-center gap-2">
          <span>&#128197;</span>
          <span className="text-gray-600">{dateDisplay}</span>
        </div>
        <div className="flex items-center gap-2">
          <span>&#9200;</span>
          <span className="text-gray-600">{timeDisplay}</span>
        </div>
        {addressDisplay && (
          <div className="flex items-center gap-2">
            <span>&#128205;</span>
            <span className="text-gray-600">{addressDisplay}</span>
          </div>
        )}
        {props.consultationFeeEgp !== null && (
          <div className="flex items-center gap-2">
            <span>&#128176;</span>
            <span className="text-gray-600">
              {props.consultationFeeEgp} {t.egp[lang]}
            </span>
          </div>
        )}
      </div>

      {props.paymentNotStarted && (
        <div role="status" className="bg-yellow-50 border border-yellow-200 rounded-xl p-3 mb-4">
          <p className="text-sm text-yellow-800">{t.paymentNotStarted[lang]}</p>
        </div>
      )}

      <p className="text-sm text-teal-600 font-medium mb-1">{channelText}</p>
      <p className="text-xs text-gray-400 mb-4 ltr-nums">{props.confirmationSentTo}</p>

      {/* History consent */}
      {consentGranted === null ? (
        <div className={`bg-teal-50 rounded-xl p-4 mb-4 ${isRtl ? 'text-right' : 'text-left'}`}>
          <p className="text-sm text-gray-700 mb-3">
            {t.consentQuestion[lang]} {doctorName} {t.consentBefore[lang]}
          </p>
          <div className="flex gap-2 justify-center">
            <button
              onClick={() => handleConsent(true)}
              disabled={consentLoading}
              className="bg-teal-600 text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-teal-700 disabled:opacity-50"
            >
              {t.consentYes[lang]}
            </button>
            <button
              onClick={() => handleConsent(false)}
              disabled={consentLoading}
              className="border border-gray-300 text-gray-600 px-4 py-2 rounded-lg text-sm font-semibold hover:bg-gray-50 disabled:opacity-50"
            >
              {t.consentNo[lang]}
            </button>
          </div>
        </div>
      ) : consentGranted ? (
        <p className="text-sm text-teal-600 mb-4">{t.consentGranted[lang]}</p>
      ) : (
        <p className="text-sm text-gray-400 mb-4">{t.consentDenied[lang]}</p>
      )}

      {/* Actions */}
      <div className="space-y-2">
        <button
          onClick={() => {
            const ics = generateICS({
              doctorNameAr: props.doctorNameAr,
              specialtyNameAr: props.specialtyNameAr,
              clinicAddressAr: props.clinicAddressAr,
              appointmentDatetime: props.appointmentDatetime,
            });
            downloadICS(ics);
          }}
          className="w-full border border-teal-600 text-teal-600 py-3 rounded-xl font-semibold hover:bg-teal-50 transition-colors"
        >
          &#128197; {t.addToCalendar[lang]}
        </button>
        <button
          onClick={props.onNewSession}
          className="w-full bg-teal-600 text-white py-3 rounded-xl font-semibold hover:bg-teal-700 transition-colors"
        >
          {t.bookAnother[lang]}
        </button>
        <a
          href={`/${lang}/appointments`}
          className="block w-full text-center text-teal-700 py-2 font-medium hover:text-teal-900 transition-colors"
        >
          {lang === 'ar' ? 'مواعيدي — شوف الحجز أو الغيه' : 'My appointments — view or cancel'}
        </a>
        <button
          onClick={props.onGoHome}
          className="w-full text-gray-500 py-2 font-medium hover:text-gray-700 transition-colors"
        >
          {t.goHome[lang]}
        </button>
      </div>
    </div>
  );
}
