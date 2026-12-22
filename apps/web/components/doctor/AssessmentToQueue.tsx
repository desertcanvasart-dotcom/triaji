'use client';

import { useState } from 'react';
import Link from 'next/link';
import { normalizePatientPhone } from '@triaji/shared/constants/phone';
import type { Lang } from '@/lib/doctor/quick-assessment/input';
import OpenExamButton from './OpenExamButton';
import { placeQuery, storedWorkPlace } from '@/lib/doctor/work-place-client';

/**
 * Save a finished quick assessment: put the patient in today's queue with it,
 * or link it to someone already there. Nothing is stored before that.
 */

interface QueueRow {
  queue_id: string | null;
  queue_number: number | null;
  patient_name: string | null;
  state: string;
}
interface Day {
  has_clinic: boolean;
  rows: QueueRow[];
  visit_types?: { id: string; name: string; is_default: boolean }[];
}
interface Answer {
  success?: boolean;
  error?: string;
  entry?: { id: string; queue_number: number };
  assessment_saved?: boolean;
  notification?: string;
}

const T = {
  title: { ar: 'احفظ التقييم مع المريض', en: 'Save this with the patient' },
  hint: { ar: 'التقييم مش بيتحفظ غير لما تضيفه هنا.', en: 'The assessment is not saved until you add it here.' },
  fresh: { ar: 'ضيفه لقايمة النهارده', en: "Add to today's queue" },
  waiting: { ar: 'مريض مستني بالفعل', en: 'Already waiting' },
  name: { ar: 'اسم المريض', en: 'Patient name' },
  phone: { ar: 'رقم الموبايل', en: 'Mobile number' },
  type: { ar: 'نوع الزيارة', en: 'Visit type' },
  complaint: { ar: 'الشكوى', en: 'Complaint' },
  add: { ar: 'ضيف للقايمة', en: 'Add to the queue' },
  pick: { ar: 'اختار المريض', en: 'Choose the patient' },
  link: { ar: 'احفظ مع المريض ده', en: 'Save with this patient' },
  nobody: { ar: 'مفيش حد مستني دلوقتي.', en: 'Nobody is waiting right now.' },
  unknown: { ar: 'مريض', en: 'Patient' },
  needName: { ar: 'اكتب اسم المريض', en: 'Enter the patient name' },
  needPhone: { ar: 'اكتب رقم موبايل صحيح', en: 'Enter a valid mobile number' },
  needPick: { ar: 'اختار مريض من القايمة', en: 'Choose a patient from the list' },
  noClinic: { ar: 'اربط عيادة بحسابك من الإعدادات الأول.', en: 'Link a clinic to your account in Settings first.' },
  failed: { ar: 'حصلت مشكلة. حاول تاني.', en: 'Something went wrong. Please try again.' },
  saving: { ar: 'جارٍ الحفظ...', en: 'Saving...' },
  added: { ar: 'اتضاف للقايمة، رقمه', en: 'Added to the queue, number' },
  linked: { ar: 'التقييم اتحفظ مع رقم', en: 'Assessment saved with number' },
  tell: { ar: 'مبعتنالوش رسالة، فقوله رقمه بنفسك.', en: 'No message was sent, so tell them their number yourself.' },
  notSaved: { ar: 'المريض في القايمة بس التقييم متحفظش.', en: 'The patient is in the queue, but the assessment was not saved.' },
  again: { ar: 'احفظ التقييم تاني', en: 'Save the assessment again' },
  start: { ar: 'ابدأ الكشف', en: 'Start visit' },
  today: { ar: 'افتح يوم العمل', en: 'Open Today' },
} as const;

const FIELD = 'w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm outline-none transition-colors focus:border-teal-500';

export default function AssessmentToQueue({ lang, sealed, complaint, canExam }: { lang: Lang; sealed: string; complaint: string; canExam: boolean }) {
  const t = (k: keyof typeof T) => T[k][lang];
  const [mode, setMode] = useState<'fresh' | 'waiting' | null>(null);
  const [day, setDay] = useState<Day | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [typeId, setTypeId] = useState('');
  const [picked, setPicked] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ how: 'added' | 'linked'; id: string; number: number; saved: boolean; told: boolean } | null>(null);

  async function open(next: 'fresh' | 'waiting') {
    setMode(next);
    setError('');
    try {
      const res = await fetch(`/api/doctor/today?locale=${lang}${placeQuery(storedWorkPlace())}`, { cache: 'no-store' });
      if (!res.ok) throw new Error();
      setDay((await res.json()) as Day);
    } catch {
      setError(t('failed'));
    }
  }

  const types = day?.visit_types ?? [];
  const type = typeId || (types.find((v) => v.is_default) ?? types[0])?.id || '';
  const inQueue = (day?.rows ?? []).filter((r) => r.queue_id && (r.state === 'waiting' || r.state === 'called'));

  async function send(payload: Record<string, unknown>): Promise<Answer | null> {
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/doctor/today', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assessment: sealed, locale: lang, location_id: storedWorkPlace() ?? undefined, ...payload }),
      });
      const answer = (await res.json()) as Answer;
      if (res.ok && answer.success && answer.entry) return answer;
      setError(answer.error ?? t('failed'));
    } catch {
      setError(t('failed'));
    } finally {
      setBusy(false);
    }
    return null;
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const mobile = normalizePatientPhone(phone);
    if (!name.trim() || !mobile) {
      setError(t(name.trim() ? 'needPhone' : 'needName'));
      return;
    }
    const a = await send({ action: 'walk_in', patient_name: name.trim(), patient_phone: mobile, visit_type_id: type || undefined });
    if (a?.entry) setDone({ how: 'added', id: a.entry.id, number: a.entry.queue_number, saved: a.assessment_saved === true, told: a.notification === 'sent' });
  }

  async function link(queueId: string) {
    if (!queueId) {
      setError(t('needPick'));
      return;
    }
    const a = await send({ action: 'link_assessment', queue_id: queueId });
    if (a?.entry) setDone((d) => (d ? { ...d, saved: true } : { how: 'linked', id: queueId, number: a.entry!.queue_number, saved: true, told: true }));
  }

  const problem = error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>;
  const main = 'w-full rounded-xl bg-teal-600 px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-teal-700 disabled:opacity-50';

  if (done) {
    return (
      <section className="no-print space-y-3 rounded-2xl bg-white p-5 shadow-card sm:p-6">
        <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">
          ✓ {t(done.how)} {done.number}. {!done.told && t('tell')}
        </p>
        {!done.saved && (
          <div role="alert" className="space-y-3 rounded-xl bg-amber-50 p-3 text-sm font-medium text-amber-900">
            <p>{t('notSaved')}</p>
            <button type="button" disabled={busy} onClick={() => link(done.id)} className="rounded-xl bg-amber-900 px-4 py-2 font-semibold text-white disabled:opacity-50">
              {busy ? t('saving') : t('again')}
            </button>
          </div>
        )}
        {problem}
        {/* Not before it is saved: the visit page would open without it. */}
        {canExam && done.saved && <OpenExamButton lang={lang} bookingId={null} queueId={done.id} className={main}>{t('start')}</OpenExamButton>}
        <Link href={`/${lang}/doctor/today`} className="block rounded-xl border-2 border-teal-600 py-2.5 text-center text-sm font-semibold text-teal-700 hover:bg-teal-50">
          {t('today')}
        </Link>
      </section>
    );
  }

  return (
    <section className="no-print space-y-4 rounded-2xl bg-white p-5 shadow-card sm:p-6">
      <div>
        <h2 className="text-lg font-bold text-navy">{t('title')}</h2>
        <p className="mt-1 text-xs text-gray-500">{t('hint')}</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {(['fresh', 'waiting'] as const).map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            onClick={() => open(m)}
            className={`rounded-xl border-2 px-2 py-2.5 text-sm font-semibold transition-colors ${mode === m ? 'border-teal-600 bg-teal-50 text-teal-700' : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'}`}
          >
            {t(m)}
          </button>
        ))}
      </div>

      {mode && day && !day.has_clinic && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{t('noClinic')}</p>}

      {mode === 'fresh' && day?.has_clinic && (
        <form onSubmit={add} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('name')} aria-label={t('name')} maxLength={120} className={FIELD} />
            <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={t('phone')} aria-label={t('phone')} inputMode="tel" dir="ltr" className={FIELD} />
          </div>
          {types.length > 0 && (
            <select value={type} onChange={(e) => setTypeId(e.target.value)} aria-label={t('type')} className={FIELD}>
              {types.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          )}
          <p className="text-sm text-gray-600"><span className="font-semibold">{t('complaint')}:</span> <bdi>{complaint}</bdi></p>
          {problem}
          <button type="submit" disabled={busy} className={main}>{busy ? t('saving') : t('add')}</button>
        </form>
      )}

      {mode === 'waiting' && day?.has_clinic && (
        inQueue.length === 0 ? <p className="text-sm text-gray-600">{t('nobody')}</p> : (
          <div className="space-y-3">
            <select value={picked} onChange={(e) => setPicked(e.target.value)} aria-label={t('pick')} className={FIELD}>
              <option value="">{t('pick')}</option>
              {inQueue.map((r) => <option key={r.queue_id} value={r.queue_id!}>{`${r.queue_number ?? ''} · ${r.patient_name ?? t('unknown')}`}</option>)}
            </select>
            {problem}
            <button type="button" disabled={busy} onClick={() => link(picked)} className={main}>{busy ? t('saving') : t('link')}</button>
          </div>
        )
      )}
      {mode && !day && problem}
    </section>
  );
}
