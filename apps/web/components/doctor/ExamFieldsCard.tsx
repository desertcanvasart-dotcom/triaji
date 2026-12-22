'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type { ExamField } from '@/lib/doctor/exam-fields';
import ChoiceInput from './ChoiceInput';

/**
 * "Exam details" card on the consultation page: the doctor's custom fields
 * (migration 078) with the values saved for this booking.
 */

const T = {
  title:    { ar: 'بيانات الكشف', en: 'Exam details' },
  manage:   { ar: 'تعديل الحقول', en: 'Edit fields' },
  none:     {
    ar: 'تقدر تضيف حقولك الخاصة (رقم السن، درجة الألم، الضغط...) وتظهر هنا في كل كشف.',
    en: 'Add your own fields (tooth number, pain score, BP…) and they appear here at every visit.',
  },
  setup:    { ar: 'إضافة حقول', en: 'Add fields' },
  save:     { ar: 'حفظ البيانات', en: 'Save details' },
  saving:   { ar: 'جاري الحفظ...', en: 'Saving...' },
  saved:    { ar: 'تم الحفظ', en: 'Saved' },
  unsaved:  { ar: 'فيه تعديلات لسه متحفظتش', en: 'You have unsaved changes' },
  missing:  { ar: 'حقول إجبارية لسه فاضية: {n}', en: 'Required fields still empty: {n}' },
  yes:      { ar: 'نعم', en: 'Yes' },
  no:       { ar: 'لا', en: 'No' },
  choose:   { ar: 'اختار...', en: 'Choose...' },
  archived: { ar: '(مؤرشف)', en: '(archived)' },
  failed:   { ar: 'حصل خطأ، حاول تاني', en: 'Something went wrong, please try again' },
  chooseFile:  { ar: 'ارفع ملف', en: 'Upload a file' },
  replaceFile: { ar: 'تغيير', en: 'Replace' },
  removeFile:  { ar: 'حذف', en: 'Remove' },
  uploading:   { ar: 'جاري الرفع…', en: 'Uploading…' },
  fileHint:    { ar: 'PDF أو صورة، لحد ١٠ ميجا', en: 'PDF or image, up to 10 MB' },
  confirmRemoveFile: { ar: 'تحذف الملف ده؟', en: 'Remove this file?' },
};

export default function ExamFieldsCard({ bookingId, lang }: { bookingId: string; lang: 'ar' | 'en' }) {
  const t = (k: keyof typeof T) => T[k][lang];
  const [fields, setFields] = useState<ExamField[]>([]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);

  const apply = (data: { fields?: ExamField[]; values?: Record<string, string> }) => {
    setFields(data.fields ?? []);
    setValues(data.values ?? {});
    setSaved(data.values ?? {});
  };

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/doctor/consultation/${bookingId}/fields?locale=${lang}`, { cache: 'no-store' });
      if (res.ok) apply(await res.json());
    } finally {
      setLoading(false);
    }
  }, [bookingId, lang]);

  useEffect(() => {
    load();
  }, [load]);

  async function save() {
    setSaving(true);
    setMessage(null);
    try {
      // Send every field so cleared values are removed too.
      const payload: Record<string, string | null> = {};
      for (const f of fields) {
        if (f.field_type !== 'file') payload[f.id] = values[f.id] ?? null; // files save on upload
      }
      const res = await fetch(`/api/doctor/consultation/${bookingId}/fields`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ values: payload, locale: lang }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({ text: data.error ?? t('failed'), ok: false });
        return;
      }
      apply(data);
      setMessage({ text: t('saved'), ok: true });
    } catch {
      setMessage({ text: t('failed'), ok: false });
    } finally {
      setSaving(false);
    }
  }

  /** Files save the moment they are picked, independently of the Save button. */
  function setFileValue(fieldId: string, value: string) {
    setValues((prev) => ({ ...prev, [fieldId]: value }));
    setSaved((prev) => ({ ...prev, [fieldId]: value }));
  }

  async function uploadFile(fieldId: string, file: File) {
    setUploading(fieldId);
    setMessage(null);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch(`/api/doctor/consultation/${bookingId}/fields/${fieldId}/file?locale=${lang}`, {
        method: 'POST',
        body: form,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({ text: data.error ?? t('failed'), ok: false });
        return;
      }
      setFileValue(fieldId, data.value ?? '');
    } catch {
      setMessage({ text: t('failed'), ok: false });
    } finally {
      setUploading(null);
    }
  }

  async function removeFile(fieldId: string) {
    if (!window.confirm(t('confirmRemoveFile'))) return;
    setUploading(fieldId);
    setMessage(null);
    try {
      const res = await fetch(`/api/doctor/consultation/${bookingId}/fields/${fieldId}/file?locale=${lang}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setMessage({ text: data.error ?? t('failed'), ok: false });
        return;
      }
      setFileValue(fieldId, '');
    } catch {
      setMessage({ text: t('failed'), ok: false });
    } finally {
      setUploading(null);
    }
  }

  if (loading) {
    return <div className="bg-white rounded-2xl p-6 h-24 animate-pulse shadow-card" />;
  }

  const dirty = fields.some((f) => f.field_type !== 'file' && (values[f.id] ?? '') !== (saved[f.id] ?? ''));
  const missing = fields.filter((f) => f.is_active && f.is_required && !(values[f.id] ?? '').trim()).length;
  const input =
    'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500';

  return (
    <div className="bg-white rounded-2xl p-6 space-y-4 shadow-card">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-navy">{t('title')}</h2>
        <Link href={`/${lang}/doctor/exam-fields`} className="text-xs font-medium text-teal-700 hover:underline">
          {fields.length > 0 ? t('manage') : t('setup')}
        </Link>
      </div>

      {fields.length === 0 ? (
        <p className="text-sm text-gray-500">{t('none')}</p>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {fields.map((f) => {
              const v = values[f.id] ?? '';
              const set = (next: string) => setValues((prev) => ({ ...prev, [f.id]: next }));
              const wide = f.field_type === 'long_text';
              // Yes/No are buttons, which a <label> would hijack — use a plain group.
              const grouped = f.field_type === 'boolean' || f.field_type === 'file';
              const Wrapper = grouped ? 'div' : 'label';
              return (
                <Wrapper
                  key={f.id}
                  role={grouped ? 'group' : undefined}
                  aria-label={grouped ? f.label : undefined}
                  className={`block space-y-1 ${wide ? 'sm:col-span-2' : ''}`}
                >
                  <span className="text-sm font-medium text-gray-700">
                    {f.label}
                    {f.unit && <span className="text-xs text-gray-500 font-normal"> ({f.unit})</span>}
                    {f.is_required && f.is_active && <span className="text-rose-600"> *</span>}
                    {!f.is_active && <span className="text-xs text-gray-400 font-normal"> {t('archived')}</span>}
                  </span>
                  {f.field_type === 'long_text' ? (
                    <ChoiceInput kind={`field:${f.id}`} side={lang} lang={lang} multiline value={v} onChange={set} rows={3} maxLength={4000} className={input} />
                  ) : f.field_type === 'number' ? (
                    <input value={v} onChange={(e) => set(e.target.value)} inputMode="decimal" dir="ltr" className={input} />
                  ) : f.field_type === 'select' ? (
                    <select value={v} onChange={(e) => set(e.target.value)} className={input}>
                      <option value="">{t('choose')}</option>
                      {f.options.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  ) : f.field_type === 'boolean' ? (
                    <div className="flex gap-2">
                      {(['true', 'false'] as const).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => set(v === opt ? '' : opt)}
                          className={`px-4 py-2 rounded-lg text-sm border transition-colors ${
                            v === opt ? 'bg-teal-600 text-white border-teal-600' : 'bg-white text-gray-700 border-gray-300'
                          }`}
                        >
                          {opt === 'true' ? t('yes') : t('no')}
                        </button>
                      ))}
                    </div>
                  ) : f.field_type === 'file' ? (
                    <FileField
                      value={v}
                      busy={uploading === f.id}
                      href={`/api/doctor/consultation/${bookingId}/fields/${f.id}/file?locale=${lang}`}
                      labels={{ choose: t('chooseFile'), replace: t('replaceFile'), remove: t('removeFile'), uploading: t('uploading'), hint: t('fileHint') }}
                      onPick={(file) => uploadFile(f.id, file)}
                      onRemove={() => removeFile(f.id)}
                    />
                  ) : (
                    <ChoiceInput kind={`field:${f.id}`} side={lang} lang={lang} value={v} onChange={set} maxLength={500} className={input} />
                  )}
                </Wrapper>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs space-y-0.5">
              {missing > 0 && <p className="text-amber-700">{t('missing').replace('{n}', String(missing))}</p>}
              {dirty && <p className="text-gray-500">{t('unsaved')}</p>}
              {message && <p className={message.ok ? 'text-emerald-700' : 'text-rose-600'}>{message.ok ? '✓ ' : ''}{message.text}</p>}
            </div>
            <button
              type="button"
              onClick={save}
              disabled={saving || !dirty}
              className="px-5 py-2.5 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white rounded-xl text-sm font-semibold"
            >
              {saving ? t('saving') : t('save')}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function FileField({
  value,
  busy,
  href,
  labels,
  onPick,
  onRemove,
}: {
  value: string;
  busy: boolean;
  href: string;
  labels: { choose: string; replace: string; remove: string; uploading: string; hint: string };
  onPick: (file: File) => void;
  onRemove: () => void;
}) {
  let file: { name?: string; size?: number } | null = null;
  try {
    file = value ? (JSON.parse(value) as { name?: string; size?: number }) : null;
  } catch {
    file = null;
  }
  const picker = (label: string, className: string) => (
    <label className={`${className} cursor-pointer`}>
      {label}
      <input
        type="file"
        accept="application/pdf,image/jpeg,image/png,image/webp"
        className="sr-only"
        disabled={busy}
        onChange={(e) => {
          const picked = e.target.files?.[0];
          e.target.value = '';
          if (picked) onPick(picked);
        }}
      />
    </label>
  );

  if (busy) return <p className="text-sm text-gray-500 py-2">{labels.uploading}</p>;
  if (!file) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {picker(`📎 ${labels.choose}`, 'px-4 py-2 rounded-lg text-sm border border-dashed border-gray-300 text-gray-700 hover:border-teal-700')}
        <span className="text-xs text-gray-400">{labels.hint}</span>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-gray-200 px-3 py-2 text-sm">
      <a href={href} target="_blank" rel="noopener" className="font-medium text-teal-700 hover:underline break-all">
        📎 <bdi>{file.name ?? 'file'}</bdi>
      </a>
      {typeof file.size === 'number' && file.size > 0 && (
        <span className="text-xs text-gray-400" dir="ltr">
          {file.size >= 1048576 ? `${(file.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(file.size / 1024))} KB`}
        </span>
      )}
      <span className="ms-auto flex gap-3">
        {picker(labels.replace, 'text-xs font-medium text-gray-600 hover:text-gray-900')}
        <button type="button" onClick={onRemove} className="text-xs font-medium text-rose-600 hover:text-rose-700">
          {labels.remove}
        </button>
      </span>
    </div>
  );
}
