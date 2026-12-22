'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import ChoiceInput from './ChoiceInput';

/**
 * "ملف المريض عندي" on the visit page: the doctor's own file on this patient
 * (migration 092): blood type, national ID, allergies and chronic conditions
 * the doctor adds, a note, and attachments. What the patient entered is shown
 * beside it, read only: the doctor adds, never removes the patient's entries.
 */

type Lang = 'ar' | 'en';

interface FileData {
  blood_type: string | null;
  national_id: string | null;
  allergies: string[];
  chronic_conditions: string[];
  notes: string | null;
  updated_by_name: string | null;
  updated_at: string;
}

interface Attachment {
  id: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  title: string | null;
  uploaded_by_name: string | null;
  created_at: string;
}

interface Loaded {
  file: FileData | null;
  patient_own: { allergies: string[]; chronic_conditions: string[] };
  attachments: Attachment[];
}

const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

const T = {
  title: { ar: 'ملف المريض عندك', en: 'Your file on this patient' },
  hint: {
    ar: 'بيانات للعيادة بس، المريض مش بيشوفها. اللي المريض كتبه بيفضل زي ما هو.',
    en: 'For your clinic only; the patient does not see it. What the patient entered stays as it is.',
  },
  blood: { ar: 'فصيلة الدم', en: 'Blood type' },
  unknown: { ar: 'مش معروفة', en: 'Unknown' },
  nid: { ar: 'الرقم القومي', en: 'National ID' },
  nidHint: { ar: '١٤ رقم', en: '14 digits' },
  allergies: { ar: 'الحساسية', en: 'Allergies' },
  conditions: { ar: 'الأمراض المزمنة', en: 'Chronic conditions' },
  fromAssessment: { ar: 'من التقييم السريع، دوس عشان تضيف:', en: 'From the quick assessment, tap to add:' },
  fromPatient: { ar: 'من المريض', en: 'From the patient' },
  add: { ar: 'إضافة', en: 'Add' },
  addAllergy: { ar: 'أضف حساسية (مثلاً: بنسلين)', en: 'Add an allergy (e.g. penicillin)' },
  addCondition: { ar: 'أضف مرض مزمن (مثلاً: ضغط)', en: 'Add a condition (e.g. hypertension)' },
  remove: { ar: 'شيل', en: 'Remove' },
  notes: { ar: 'ملاحظات على المريض', en: 'Notes on this patient' },
  save: { ar: 'حفظ الملف', en: 'Save file' },
  saving: { ar: 'جاري الحفظ...', en: 'Saving...' },
  saved: { ar: 'تم الحفظ', en: 'Saved' },
  unsaved: { ar: 'فيه تعديلات لسه متحفظتش', en: 'You have unsaved changes' },
  lastBy: { ar: 'آخر تعديل', en: 'Last changed' },
  attachments: { ar: 'مرفقات', en: 'Attachments' },
  attachHint: { ar: 'أشعة، تقارير قديمة، صور: PDF أو صورة لحد ١٠ ميجا', en: 'Scans, old reports, photos: PDF or image up to 10 MB' },
  fileTitle: { ar: 'اسم للملف (اختياري)', en: 'Title (optional)' },
  upload: { ar: 'ارفع ملف', en: 'Upload a file' },
  uploading: { ar: 'جاري الرفع…', en: 'Uploading…' },
  open: { ar: 'فتح', en: 'Open' },
  confirmRemove: { ar: 'تحذف الملف ده؟', en: 'Remove this file?' },
  noAttachments: { ar: 'مفيش مرفقات لسه.', en: 'No attachments yet.' },
  failed: { ar: 'حصل خطأ، حاول تاني', en: 'Something went wrong, please try again' },
} as const;

const toLatinDigits = (s: string) =>
  s.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

function sizeLabel(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function PatientFileCard({
  bookingId,
  lang,
  suggest,
}: {
  bookingId: string;
  lang: Lang;
  /** Named in this visit's quick assessment; added only when the doctor taps one. */
  suggest?: { allergies: string[]; conditions: string[] };
}) {
  const t = (k: keyof typeof T) => T[k][lang];
  const base = `/api/doctor/consultation/${bookingId}/patient-file`;

  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [blood, setBlood] = useState('');
  const [nid, setNid] = useState('');
  const [allergies, setAllergies] = useState<string[]>([]);
  const [conditions, setConditions] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [newAllergy, setNewAllergy] = useState('');
  const [newCondition, setNewCondition] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState(false);
  const [error, setError] = useState('');
  const [title, setTitle] = useState('');
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const apply = useCallback((f: FileData | null) => {
    setBlood(f?.blood_type ?? '');
    setNid(f?.national_id ?? '');
    setAllergies(f?.allergies ?? []);
    setConditions(f?.chronic_conditions ?? []);
    setNotes(f?.notes ?? '');
    setDirty(false);
  }, []);

  useEffect(() => {
    let alive = true;
    fetch(`${base}?locale=${lang}`, { cache: 'no-store' })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!alive) return;
        if (!res.ok) return setError(body.error || T.failed[lang]);
        setLoaded(body as Loaded);
        apply((body as Loaded).file);
      })
      .catch(() => alive && setError(T.failed[lang]));
    return () => {
      alive = false;
    };
  }, [base, lang, apply]);

  const touch = () => {
    setDirty(true);
    setSavedAt(false);
  };

  const addTo = (list: string[], set: (v: string[]) => void, value: string, clear: () => void) => {
    const v = value.replace(/\s+/g, ' ').trim();
    if (!v) return;
    if (!list.some((x) => x.toLowerCase() === v.toLowerCase())) {
      set([...list, v]);
      touch();
    }
    clear();
  };

  const nidDigits = toLatinDigits(nid).replace(/[\s-]/g, '');
  const nidBad = nidDigits !== '' && !/^\d{14}$/.test(nidDigits);

  async function save() {
    if (nidBad) return;
    setSaving(true);
    setError('');
    try {
      const res = await fetch(`${base}?locale=${lang}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          blood_type: blood || null,
          national_id: nidDigits || null,
          allergies,
          chronic_conditions: conditions,
          notes: notes.trim() || null,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || T.failed[lang]);
      setLoaded((l) => (l ? { ...l, file: body.file } : l));
      apply(body.file);
      setSavedAt(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : T.failed[lang]);
    } finally {
      setSaving(false);
    }
  }

  async function upload(file: File) {
    setUploading(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      if (title.trim()) form.append('title', title.trim());
      const res = await fetch(`${base}/attachments?locale=${lang}`, { method: 'POST', body: form });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || T.failed[lang]);
      setLoaded((l) => (l ? { ...l, attachments: [body.attachment as Attachment, ...l.attachments] } : l));
      setTitle('');
    } catch (e) {
      setError(e instanceof Error ? e.message : T.failed[lang]);
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  async function removeAttachment(id: string) {
    if (!window.confirm(t('confirmRemove'))) return;
    setError('');
    const res = await fetch(`${base}/attachments?id=${id}&locale=${lang}`, { method: 'DELETE' });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return setError(body.error || T.failed[lang]);
    setLoaded((l) => (l ? { ...l, attachments: l.attachments.filter((a) => a.id !== id) } : l));
  }

  const chip = 'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs';
  const input =
    'w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-sm focus:border-teal-500 focus:bg-white focus:outline-none';

  const offered = (kind: 'allergy' | 'condition', own: string[], mine: string[]) => {
    const have = [...own, ...mine].map((x) => x.toLowerCase());
    return ((kind === 'allergy' ? suggest?.allergies : suggest?.conditions) ?? []).filter((x) => !have.includes(x.toLowerCase()));
  };

  const listEditor = (
    kind: 'allergy' | 'condition',
    label: string,
    own: string[],
    mine: string[],
    setMine: (v: string[]) => void,
    draft: string,
    setDraft: (v: string) => void,
    placeholder: string
  ) => (
    <div className="space-y-2">
      <p className="text-sm font-medium text-gray-700">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {own.map((x) => (
          <span key={`own-${x}`} className={`${chip} bg-gray-100 text-gray-700`} title={t('fromPatient')}>
            <bdi>{x}</bdi>
            <span className="text-[10px] text-gray-400">· {t('fromPatient')}</span>
          </span>
        ))}
        {mine.map((x) => (
          <span key={`mine-${x}`} className={`${chip} bg-rose-50 text-rose-800`}>
            <bdi>{x}</bdi>
            <button
              type="button"
              aria-label={`${t('remove')} ${x}`}
              onClick={() => {
                setMine(mine.filter((y) => y !== x));
                touch();
              }}
              className="ms-0.5 text-rose-400 hover:text-rose-700"
            >
              ×
            </button>
          </span>
        ))}
      </div>
      {offered(kind, own, mine).length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-gray-500">{t('fromAssessment')}</span>
          {offered(kind, own, mine).map((x) => (
            <button key={x} type="button" onClick={() => addTo(mine, setMine, x, () => {})} className={`${chip} border border-dashed border-teal-600 font-medium text-teal-700 hover:bg-teal-50`}>
              + <bdi>{x}</bdi>
            </button>
          ))}
        </div>
      )}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          addTo(mine, setMine, draft, () => setDraft(''));
        }}
      >
        <ChoiceInput
          kind={kind}
          side={lang}
          lang={lang}
          addOnly
          value={draft}
          onChange={setDraft}
          onPick={(c) => addTo(mine, setMine, c[lang] || c.ar || c.en, () => setDraft(''))}
          placeholder={placeholder}
          ariaLabel={placeholder}
          maxLength={80}
          className={input}
          wrapperClassName="min-w-0 flex-1"
        />
        <button
          type="submit"
          disabled={!draft.trim()}
          className="shrink-0 rounded-xl border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40"
        >
          {t('add')}
        </button>
      </form>
    </div>
  );

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-navy">{t('title')}</h2>
        <p className="mt-1 text-xs text-gray-500">{t('hint')}</p>
      </div>

      {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}

      {loaded === null ? (
        !error && <div className="h-40 animate-pulse rounded-xl bg-gray-100" />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-sm font-medium text-gray-700">{t('blood')}</span>
              <select
                value={blood}
                onChange={(e) => {
                  setBlood(e.target.value);
                  touch();
                }}
                className={input}
              >
                <option value="">{t('unknown')}</option>
                {BLOOD_TYPES.map((b) => (
                  <option key={b} value={b} dir="ltr">
                    {b}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-sm font-medium text-gray-700">{t('nid')}</span>
              <input
                value={nid}
                onChange={(e) => {
                  setNid(e.target.value);
                  touch();
                }}
                inputMode="numeric"
                dir="ltr"
                maxLength={20}
                placeholder={t('nidHint')}
                aria-invalid={nidBad}
                className={`${input} ${nidBad ? 'border-rose-400' : ''}`}
              />
              {nidBad && <span className="text-xs text-rose-700">{t('nidHint')}</span>}
            </label>
          </div>

          {listEditor('allergy', t('allergies'), loaded.patient_own.allergies, allergies, setAllergies, newAllergy, setNewAllergy, t('addAllergy'))}
          {listEditor(
            'condition',
            t('conditions'),
            loaded.patient_own.chronic_conditions,
            conditions,
            setConditions,
            newCondition,
            setNewCondition,
            t('addCondition')
          )}

          <label className="block space-y-1">
            <span className="text-sm font-medium text-gray-700">{t('notes')}</span>
            <ChoiceInput
              kind="patient_note"
              side={lang}
              lang={lang}
              multiline
              value={notes}
              onChange={(v) => {
                setNotes(v);
                touch();
              }}
              rows={3}
              maxLength={2000}
              className={input}
            />
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={save}
              disabled={saving || !dirty || nidBad}
              className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-40"
            >
              {saving ? t('saving') : t('save')}
            </button>
            {dirty && <span className="text-xs text-amber-700">{t('unsaved')}</span>}
            {!dirty && savedAt && <span className="text-xs text-teal-700">✓ {t('saved')}</span>}
            {!dirty && !savedAt && loaded.file?.updated_at && (
              <span className="text-xs text-gray-400">
                {t('lastBy')}: <span dir="ltr">{loaded.file.updated_at.slice(0, 10)}</span>
                {loaded.file.updated_by_name ? <> · <bdi>{loaded.file.updated_by_name}</bdi></> : null}
              </span>
            )}
          </div>

          <div className="space-y-3 border-t border-gray-100 pt-4">
            <div>
              <p className="text-sm font-medium text-gray-700">📎 {t('attachments')}</p>
              <p className="text-xs text-gray-400">{t('attachHint')}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <ChoiceInput
                kind="file_title"
                side={lang}
                lang={lang}
                value={title}
                onChange={setTitle}
                placeholder={t('fileTitle')}
                ariaLabel={t('fileTitle')}
                maxLength={120}
                className={input}
                wrapperClassName="min-w-[12rem] flex-1"
              />
              <input
                ref={fileInput}
                type="file"
                accept="application/pdf,image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void upload(f);
                }}
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInput.current?.click()}
                className="rounded-xl border border-teal-600 px-4 py-2 text-sm font-medium text-teal-700 hover:bg-teal-50 disabled:opacity-40"
              >
                {uploading ? t('uploading') : t('upload')}
              </button>
            </div>
            {loaded.attachments.length === 0 ? (
              <p className="text-sm text-gray-400">{t('noAttachments')}</p>
            ) : (
              <ul className="divide-y divide-gray-50 rounded-xl border border-gray-100">
                {loaded.attachments.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <div className="min-w-0">
                      <p className="truncate text-gray-900">
                        {a.mime_type === 'application/pdf' ? '📄' : '🖼'} <bdi>{a.title || a.file_name}</bdi>
                      </p>
                      <p className="text-xs text-gray-400">
                        <span dir="ltr">{a.created_at.slice(0, 10)}</span> · {sizeLabel(a.size_bytes)}
                        {a.uploaded_by_name ? <> · <bdi>{a.uploaded_by_name}</bdi></> : null}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <a
                        href={`${base}/attachments?id=${a.id}&locale=${lang}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-lg px-2 py-1 text-xs font-medium text-teal-700 hover:bg-teal-50"
                      >
                        {t('open')}
                      </a>
                      <button
                        type="button"
                        onClick={() => void removeAttachment(a.id)}
                        className="rounded-lg px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                      >
                        {t('remove')}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}
