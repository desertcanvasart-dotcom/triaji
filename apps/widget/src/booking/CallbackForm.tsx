import React, { useState } from 'react';
import { requestCallback } from '../api';

interface CallbackFormProps {
  apiUrl: string;
  sessionId: string;
  primaryColor: string;
}

/** Shown when the hospital has no doctor to offer: its staff phone the patient. */
export function CallbackForm({ apiUrl, sessionId, primaryColor }: CallbackFormProps) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [state, setState] = useState<'open' | 'sending' | 'sent'>('open');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) return setError('من فضلك اكتب اسمك');
    const cleaned = phone.replace(/[\s\-()]/g, '');
    if (!/^01[0125]\d{8}$/.test(cleaned)) return setError('من فضلك اكتب رقم موبايل مصري صحيح');
    setError('');
    setState('sending');
    try {
      await requestCallback(apiUrl, { sessionId, name: name.trim(), phone: cleaned });
      setState('sent');
    } catch {
      setState('open');
      setError('الطلب ما اتبعتش. حاول تاني بعد شوية.');
    }
  }

  if (state === 'sent') {
    return <div className="triaji-form-summary">طلبك وصل للمستشفى. هيتصلوا بيك على الرقم اللي كتبته.</div>;
  }

  return (
    <form className="triaji-booking-form" onSubmit={handleSubmit}>
      <div className="triaji-form-summary">
        مفيش دكتور متاح دلوقتي في المستشفى للتخصص ده. اكتب اسمك ورقمك، وموظفين المستشفى هيتصلوا بيك.
      </div>
      <label className="triaji-form-group">
        <span className="triaji-form-label">اسمك</span>
        <input className="triaji-form-input" value={name} maxLength={100} dir="rtl"
          onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="triaji-form-group">
        <span className="triaji-form-label">رقم موبايلك</span>
        <input type="tel" className="triaji-form-input ltr" value={phone} placeholder="01XXXXXXXXX" dir="ltr"
          onChange={(e) => setPhone(e.target.value)} />
      </label>
      {error && <div className="triaji-form-error">{error}</div>}
      <button type="submit" className="triaji-form-submit" disabled={state === 'sending'}
        style={{ backgroundColor: primaryColor }}>
        {state === 'sending' ? 'جاري الإرسال...' : 'اطلب مكالمة'}
      </button>
    </form>
  );
}
