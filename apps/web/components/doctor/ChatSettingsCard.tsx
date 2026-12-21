'use client';

import { useEffect, useState } from 'react';
import type { Lang } from '@triaji/shared/i18n';

/**
 * Chat settings on the doctor's Messages page (migration 091): turn patient
 * chat on or off, and how many days after their last visit a patient may
 * still write. Assistants see the settings but only the doctor changes them.
 */

const DAY_CHOICES = [7, 14, 30, 60, 90, 180, 365] as const;

interface Settings {
  enabled: boolean;
  days: number;
  can_edit: boolean;
  available: boolean;
}

const T = {
  title:    { ar: 'إعدادات الرسايل', en: 'Message settings' },
  on:       { ar: 'المرضى يقدروا يراسلوك', en: 'Patients can message you' },
  off:      { ar: 'الرسايل مقفولة للمرضى', en: 'Messages are off for patients' },
  window:   { ar: 'لحد', en: 'for up to' },
  after:    { ar: 'بعد آخر زيارة', en: 'after their last visit' },
  edit:     { ar: 'تعديل', en: 'Edit' },
  toggle:   { ar: 'تفعيل الرسايل مع المرضى', en: 'Let patients message you' },
  toggleHint: {
    ar: 'لو قفلتها، المرضى يشوفوا رسايلهم القديمة بس ميقدروش يبعتوا جديد. إنت تقدر تبعت عادي.',
    en: 'When off, patients still see past messages but cannot send new ones. You can still write to them.',
  },
  days:     { ar: 'المريض يقدر يراسلك لحد', en: 'A patient can write to you for' },
  daysHint: {
    ar: 'تتحسب من آخر حجز للمريض معاك. مرضى طبيب الأسرة يقدروا يراسلوك على طول.',
    en: 'Counted from the patient’s last booking with you. Your family-doctor patients can always write.',
  },
  save:     { ar: 'حفظ', en: 'Save' },
  cancel:   { ar: 'إلغاء', en: 'Cancel' },
  saved:    { ar: 'اتحفظ', en: 'Saved' },
  doctorOnly: { ar: 'الدكتور بس اللي يقدر يغيّرها', en: 'Only the doctor can change these' },
  failed:   { ar: 'حصل خطأ، حاول تاني', en: 'Something went wrong, please try again' },
} as const;

function daysLabel(n: number, lang: Lang): string {
  if (lang === 'en') return n === 1 ? '1 day' : `${n} days`;
  if (n === 1) return 'يوم';
  if (n === 2) return 'يومين';
  if (n <= 10) return `${n} أيام`;
  return `${n} يوم`;
}

export default function ChatSettingsCard({ lang }: { lang: Lang }) {
  const t = (k: keyof typeof T) => T[k][lang];
  const [settings, setSettings] = useState<Settings | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<{ enabled: boolean; days: number }>({ enabled: true, days: 365 });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch(`/api/doctor/messages/settings?locale=${lang}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((s: Settings | null) => alive && s && setSettings(s))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [lang]);

  if (!settings || !settings.available) return null;

  async function save() {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch('/api/doctor/messages/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...draft, locale: lang }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNote(body.error || t('failed'));
        return;
      }
      setSettings(body as Settings);
      setEditing(false);
      setNote(t('saved'));
    } catch {
      setNote(t('failed'));
    } finally {
      setBusy(false);
    }
  }

  const choices = DAY_CHOICES.includes(draft.days as (typeof DAY_CHOICES)[number])
    ? DAY_CHOICES
    : [...DAY_CHOICES, draft.days].sort((a, b) => a - b);

  return (
    <section className="rounded-2xl bg-white p-4 shadow-card" aria-label={t('title')}>
      {!editing ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm text-gray-700">
            <span
              className={`inline-block h-2.5 w-2.5 rounded-full ${settings.enabled ? 'bg-teal-500' : 'bg-gray-300'}`}
              aria-hidden
            />
            <span className="font-semibold text-navy">{t('title')}:</span>
            {settings.enabled ? (
              <span>
                {t('on')} {t('window')} {daysLabel(settings.days, lang)} {t('after')}
              </span>
            ) : (
              <span>{t('off')}</span>
            )}
            {note && <span className="text-xs text-teal-700">· {note}</span>}
          </p>
          {settings.can_edit ? (
            <button
              type="button"
              onClick={() => {
                setDraft({ enabled: settings.enabled, days: settings.days });
                setNote(null);
                setEditing(true);
              }}
              className="rounded-xl border border-gray-200 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              {t('edit')}
            </button>
          ) : (
            <span className="text-xs text-gray-400">{t('doctorOnly')}</span>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <h2 className="text-sm font-semibold text-navy">{t('title')}</h2>
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              checked={draft.enabled}
              onChange={(e) => setDraft((d) => ({ ...d, enabled: e.target.checked }))}
              className="mt-1 h-4 w-4 rounded border-gray-300 text-teal-600 focus:ring-teal-500"
            />
            <span>
              <span className="block text-sm font-medium text-gray-800">{t('toggle')}</span>
              <span className="block text-xs text-gray-500">{t('toggleHint')}</span>
            </span>
          </label>
          <div className={draft.enabled ? '' : 'opacity-50'}>
            <label htmlFor="chat-days" className="block text-sm font-medium text-gray-800">
              {t('days')}
            </label>
            <div className="mt-1 flex items-center gap-2">
              <select
                id="chat-days"
                disabled={!draft.enabled}
                value={draft.days}
                onChange={(e) => setDraft((d) => ({ ...d, days: Number(e.target.value) }))}
                className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              >
                {choices.map((n) => (
                  <option key={n} value={n}>
                    {daysLabel(n, lang)}
                  </option>
                ))}
              </select>
              <span className="text-sm text-gray-600">{t('after')}</span>
            </div>
            <p className="mt-1 text-xs text-gray-500">{t('daysHint')}</p>
          </div>
          {note && <p className="text-sm text-rose-700">{note}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={save}
              className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
            >
              {t('save')}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setEditing(false);
                setNote(null);
              }}
              className="rounded-xl border border-gray-200 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
            >
              {t('cancel')}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
