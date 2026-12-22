'use client';

import { useState, type FormEvent } from 'react';
import type { Lang } from '@triaji/shared/i18n';
import { normalizePatientPhone } from '@triaji/shared/constants/phone';

const TEXTS = {
  intro: {
    ar: 'مفيش دكتور متاح دلوقتي في المستشفى للتخصص ده. اكتب اسمك ورقمك، وموظفين المستشفى هيتصلوا بيك.',
    en: 'This hospital has no doctor available for this specialty right now. Leave your name and number, and the hospital’s staff will call you.',
  },
  name: { ar: 'اسمك', en: 'Your name' },
  phone: { ar: 'رقم موبايلك', en: 'Your mobile number' },
  send: { ar: 'اطلب مكالمة', en: 'Ask for a call' },
  sending: { ar: 'جاري الإرسال...', en: 'Sending...' },
  sent: {
    ar: 'طلبك وصل للمستشفى. هيتصلوا بيك على الرقم اللي كتبته.',
    en: 'The hospital has your request. They will call the number you gave.',
  },
  badName: { ar: 'من فضلك اكتب اسمك', en: 'Please enter your name' },
  badPhone: { ar: 'من فضلك اكتب رقم موبايل مصري صحيح', en: 'Please enter a valid Egyptian mobile number' },
  tooMany: { ar: 'محاولات كتير. جرب تاني بعد 10 دقايق.', en: 'Too many attempts. Try again in 10 minutes.' },
  failed: { ar: 'الطلب ما اتبعتش. حاول تاني.', en: 'Your request was not sent. Please try again.' },
};

const FIELD =
  'w-full border border-gray-300 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-teal-500';

/** Shown when the hospital has no doctor to offer: its staff phone the patient. */
export default function CallbackRequestForm({ sessionId, lang }: { sessionId: string; lang: Lang }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<'open' | 'sending' | 'sent'>('open');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return setError(TEXTS.badName[lang]);
    if (!normalizePatientPhone(phone)?.startsWith('01')) return setError(TEXTS.badPhone[lang]);
    setError(null);
    setState('sending');
    const res = await fetch('/api/session/callback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId, name: name.trim(), phone }),
    }).catch(() => null);
    if (res?.ok) return setState('sent');
    setState('open');
    setError(res?.status === 429 ? TEXTS.tooMany[lang] : TEXTS.failed[lang]);
  };

  if (state === 'sent') {
    return (
      <p role="status" className="bg-teal-50 text-teal-800 rounded-xl p-6 text-center">
        {TEXTS.sent[lang]}
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="bg-white shadow-card rounded-xl p-5 space-y-4">
      <p className="text-gray-700">{TEXTS.intro[lang]}</p>
      <label className="block text-sm font-medium text-gray-700">
        {TEXTS.name[lang]}
        <input className={`${FIELD} mt-1`} value={name} maxLength={100} autoComplete="name"
          onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="block text-sm font-medium text-gray-700">
        {TEXTS.phone[lang]}
        <input className={`${FIELD} mt-1`} type="tel" dir="ltr" value={phone} autoComplete="tel"
          placeholder="01XXXXXXXXX" onChange={(e) => setPhone(e.target.value)} />
      </label>
      {error && <p role="alert" className="text-rose-600 text-sm">{error}</p>}
      <button type="submit" disabled={state === 'sending'}
        className="w-full bg-teal-600 text-white py-3 rounded-xl font-semibold hover:bg-teal-700 disabled:opacity-50">
        {state === 'sending' ? TEXTS.sending[lang] : TEXTS.send[lang]}
      </button>
    </form>
  );
}
