'use client';

import { useEffect, useState } from 'react';
import type { Lang } from '@/lib/doctor/quick-assessment/input';
import type { EnteredView, VisitDraft } from '@/lib/doctor/quick-assessment/visit';
import AssessmentResult, { type AssessmentAnswer } from './AssessmentResult';

/** Saved quick assessments on the visit page: this visit's, and the patient's earlier ones. */

export interface SavedAssessment {
  id: string;
  assessed_at: string;
  by_role: string;
  patient_name: string | null;
  entered: EnteredView;
  result: AssessmentAnswer;
  draft: VisitDraft | null;
}
interface Loaded {
  current: SavedAssessment[];
  earlier: SavedAssessment[];
  failed: boolean;
}

const T = {
  title: { ar: 'التقييم السريع', en: 'Quick assessment' },
  older: { ar: 'تقييم أقدم في نفس الزيارة', en: 'Earlier in this visit' },
  earlier: { ar: 'تقييمات سريعة سابقة', en: 'Past quick assessments' },
  earlierHint: { ar: 'بنلاقيها برقم الموبايل، فراجع الاسم: ممكن تكون لحد تاني من العيلة.', en: 'Found by mobile number, so check the name: it may be another family member.' },
  assistant: { ar: 'عمله المساعد', en: 'done by the assistant' },
  symptoms: { ar: 'الأعراض', en: 'Symptoms' },
  present: { ar: 'موجود', en: 'Present' },
  absent: { ar: 'غير موجود', en: 'Not present' },
  vitals: { ar: 'القياسات', en: 'Readings' },
  conditions: { ar: 'أمراض مزمنة', en: 'Chronic conditions' },
  allergies: { ar: 'حساسية', en: 'Allergies' },
  medicines: { ar: 'أدوية حالية', en: 'Current medicines' },
  failed: { ar: 'تعذر تحميل التقييم السريع. حدّث الصفحة.', en: 'Could not load the quick assessment. Refresh the page.' },
} as const;

const NONE: Loaded = { current: [], earlier: [], failed: false };

export function useVisitAssessments(bookingId: string, lang: Lang): Loaded {
  const [loaded, setLoaded] = useState<Loaded>(NONE);
  useEffect(() => {
    let alive = true;
    fetch(`/api/doctor/consultation/${bookingId}/assessments?locale=${lang}`, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error();
        const body = (await res.json()) as Loaded;
        if (alive) setLoaded({ ...body, failed: false });
      })
      .catch(() => alive && setLoaded({ ...NONE, failed: true }));
    return () => {
      alive = false;
    };
  }, [bookingId, lang]);
  return loaded;
}

function when(iso: string, lang: Lang): string {
  return new Date(iso).toLocaleString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo' });
}

function Details({ a, lang }: { a: SavedAssessment; lang: Lang }) {
  const e = a.entered;
  return (
    <div className="space-y-5">
      <dl className="space-y-1.5 rounded-xl bg-gray-50 p-4 text-sm leading-relaxed">
        {(['symptoms', 'present', 'absent', 'vitals', 'conditions', 'allergies', 'medicines'] as const).map(
          (k) =>
            e[k].length > 0 && (
              <div key={k}>
                <dt className="inline font-semibold text-gray-600">{T[k][lang]}: </dt>
                <dd className="inline text-navy">
                  {e[k].map((x, i) => (
                    <span key={x}>{i > 0 && ' · '}<bdi>{x}</bdi></span>
                  ))}
                </dd>
              </div>
            )
        )}
      </dl>
      <AssessmentResult result={a.result} lang={lang} />
    </div>
  );
}

function Line({ a, lang }: { a: SavedAssessment; lang: Lang }) {
  return (
    <>
      <bdi className="font-semibold text-navy">{a.patient_name}</bdi> · {a.entered.who} · {when(a.assessed_at, lang)}
      {a.by_role === 'assistant' && ` · ${T.assistant[lang]}`}
    </>
  );
}

function Folded({ list, lang }: { list: SavedAssessment[]; lang: Lang }) {
  return (
    <ul className="space-y-2">
      {list.map((a) => (
        <li key={a.id}>
          <details className="rounded-xl border border-gray-200 p-3">
            <summary className="cursor-pointer text-sm text-gray-600">
              <Line a={a} lang={lang} /> · <span className="font-semibold">{a.result.urgency_label_ar}</span>
            </summary>
            <div className="mt-4"><Details a={a} lang={lang} /></div>
          </details>
        </li>
      ))}
    </ul>
  );
}

/** This visit's assessment; the newest one open. Nothing when there is none. */
export function VisitAssessmentCard({ loaded, lang }: { loaded: Loaded; lang: Lang }) {
  const [latest, ...older] = loaded.current;
  if (loaded.failed) return <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{T.failed[lang]}</p>;
  if (!latest) return null;
  return (
    <section id="exam-assessment" className="scroll-mt-28 space-y-4 rounded-2xl border-t-4 border-teal-600 bg-white p-6 shadow-card">
      <div>
        <h2 className="text-lg font-bold text-navy"><span aria-hidden>⚡ </span>{T.title[lang]}</h2>
        <p className="mt-1 text-xs text-gray-500"><Line a={latest} lang={lang} /></p>
      </div>
      <Details a={latest} lang={lang} />
      {older.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-gray-500">{T.older[lang]}</h3>
          <Folded list={older} lang={lang} />
        </div>
      )}
    </section>
  );
}

export function PastAssessments({ loaded, lang }: { loaded: Loaded; lang: Lang }) {
  if (loaded.earlier.length === 0) return null;
  return (
    <div className="mt-5 space-y-2 border-t border-gray-100 pt-5">
      <p className="text-sm font-medium text-gray-700">⚡ {T.earlier[lang]}</p>
      <p className="text-xs text-gray-500">{T.earlierHint[lang]}</p>
      <Folded list={loaded.earlier} lang={lang} />
    </div>
  );
}
