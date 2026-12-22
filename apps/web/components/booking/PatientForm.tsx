'use client';

import { useState } from 'react';
import type { Lang } from '@triaji/shared/i18n';

const t = {
  back: { ar: 'رجوع', en: 'Back' },
  title: { ar: 'بيانات الحجز', en: 'Your details' },
  name: { ar: 'اسمك؟', en: 'Your name' },
  namePlaceholder: { ar: 'اسمك بالكامل', en: 'Full name' },
  nameError: { ar: 'من فضلك أدخل اسمك بالكامل', en: 'Please enter your full name' },
  phone: { ar: 'رقم موبايلك؟', en: 'Your mobile number' },
  phoneError: { ar: 'من فضلك أدخل رقم موبايل مصري صحيح', en: 'Please enter a valid Egyptian mobile number' },
  confirm: { ar: 'تأكيد الحجز', en: 'Confirm booking' },
  booking: { ar: 'جاري الحجز...', en: 'Booking...' },
  payAndConfirm: { ar: 'ادفع وأكد الحجز', en: 'Pay and confirm' },
  payAtClinic: { ar: 'احجز وادفع في العيادة', en: 'Book and pay at the clinic' },
  payNote: {
    ar: 'لو هتدفع أونلاين، الموعد هيتحجزلك مؤقتاً ويتأكد بعد الدفع.',
    en: 'If you pay online, we hold the appointment for you and confirm it once you have paid.',
  },
  egp: { ar: 'جنيه', en: 'EGP' },
} as const;

interface PatientFormProps {
  lang: Lang;
  onSubmit: (data: { patientName: string; phoneNumber: string; payOnline: boolean }) => void;
  onBack: () => void;
  isSubmitting: boolean;
  /** The visit price, when the clinic takes online payment; null leaves only the ordinary booking. */
  payOnlineEgp: number | null;
}

function isValidEgyptianPhone(phone: string): boolean {
  const cleaned = phone.replace(/[\s\-()]/g, '');
  return /^(010|011|012|015)\d{8}$/.test(cleaned);
}

export default function PatientForm({ lang, onSubmit, onBack, isSubmitting, payOnlineEgp }: PatientFormProps) {
  const isRtl = lang === 'ar';
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);

  const handleSubmit = (payOnline: boolean) => {
    let valid = true;

    if (name.trim().length < 2) {
      setNameError(t.nameError[lang]);
      valid = false;
    } else {
      setNameError(null);
    }

    if (!isValidEgyptianPhone(phone)) {
      setPhoneError(t.phoneError[lang]);
      valid = false;
    } else {
      setPhoneError(null);
    }

    if (valid) {
      onSubmit({ patientName: name.trim(), phoneNumber: phone.trim(), payOnline });
    }
  };

  return (
    <div className="fixed inset-0 bg-teal-950/50 z-50 flex items-end justify-center">
      <div
        className="bg-white rounded-t-2xl w-full max-w-lg overflow-hidden animate-slide-up"
        dir={isRtl ? 'rtl' : 'ltr'}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b">
          <button onClick={onBack} className="text-gray-400 hover:text-gray-600 text-sm">
            {isRtl ? '→' : '←'} {t.back[lang]}
          </button>
          <h3 className="font-bold text-gray-900">{t.title[lang]}</h3>
          <div className="w-12" />
        </div>

        {/* Form */}
        <div className="p-4 space-y-4">
          {/* Name */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t.name[lang]}</label>
            <input
              type="text"
              dir={isRtl ? 'rtl' : 'ltr'}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.namePlaceholder[lang]}
              className={`w-full border rounded-xl px-4 py-3 text-start focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent ${
                nameError ? 'border-rose-400' : 'border-gray-300'
              }`}
            />
            {nameError && <p className="text-rose-500 text-xs mt-1">{nameError}</p>}
          </div>

          {/* Phone */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t.phone[lang]}</label>
            <input
              type="tel"
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="010XXXXXXXX"
              className={`w-full border rounded-xl px-4 py-3 text-left focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent ${
                phoneError ? 'border-rose-400' : 'border-gray-300'
              }`}
            />
            {phoneError && <p className="text-rose-500 text-xs mt-1">{phoneError}</p>}
          </div>
        </div>

        {/* Submit */}
        <div className="p-4 border-t space-y-3">
          {payOnlineEgp !== null && (
            <button
              onClick={() => handleSubmit(true)}
              disabled={isSubmitting}
              className="w-full bg-teal-600 text-white py-3 rounded-xl font-semibold hover:bg-teal-700 transition-colors disabled:opacity-50"
            >
              {isSubmitting ? t.booking[lang] : `${t.payAndConfirm[lang]} — ${payOnlineEgp} ${t.egp[lang]}`}
            </button>
          )}
          <button
            onClick={() => handleSubmit(false)}
            disabled={isSubmitting}
            className={`w-full py-3 rounded-xl font-semibold transition-colors disabled:opacity-50 ${
              payOnlineEgp !== null
                ? 'border border-teal-600 text-teal-600 hover:bg-teal-50'
                : 'bg-teal-600 text-white hover:bg-teal-700'
            }`}
          >
            {payOnlineEgp !== null ? t.payAtClinic[lang] : isSubmitting ? t.booking[lang] : t.confirm[lang]}
          </button>
          {payOnlineEgp !== null && <p className="text-xs text-gray-500 text-start">{t.payNote[lang]}</p>}
        </div>
      </div>
    </div>
  );
}
