'use client';

import type { ReactNode } from 'react';
import type { Lang } from '@/lib/doctor/quick-assessment/input';

/** The answer of a quick assessment: on its own page, and later on the visit page. */

export interface AssessmentAnswer {
  urgency_level: 'emergency' | 'urgent' | 'routine';
  urgency_label_ar: string;
  specialty_name_ar: string;
  risk_factors: string[];
  summary_ar: string;
  why: string;
  now_steps: string[];
  next_steps: string[];
  possible_causes: { name: string; kind: 'likely' | 'rule_out'; points_to: string[]; points_against: string[]; confirm: string[] }[];
  red_flags: { flag: string; explanation: string }[];
  safety: { level: 'urgent' | 'emergency'; text: string }[];
  for_doctor: boolean;
  complete: boolean;
  /** The full assessment, readable only by the server, for saving it. */
  sealed?: string | null;
}

const T = {
  urgency: { ar: 'درجة الإلحاح', en: 'Urgency level' },
  safety: { ar: 'علامات خطر في البيانات اللي كتبتها', en: 'Danger signs in what you entered' },
  safetyHint: { ar: 'فحوصات ثابتة، مش من الذكاء الاصطناعي.', en: 'Fixed checks, not from the AI.' },
  emergency: { ar: 'حوّل المريض للطوارئ أو اتصل بالإسعاف 123 لو حالته محتاجة.', en: 'Send the patient to an emergency department, or call an ambulance (123) if needed.' },
  specialty: { ar: 'التخصص الموصى به', en: 'Recommended specialty' },
  risks: { ar: 'عوامل الخطورة', en: 'Risk factors' },
  summary: { ar: 'ملخص التقييم', en: 'Assessment summary' },
  why: { ar: 'ليه الدرجة دي؟', en: 'Why this urgency?' },
  now: { ar: 'اعمل دلوقتي', en: 'Do now' },
  causes: { ar: 'أسباب محتملة', en: 'Possible causes' },
  causesHint: { ar: 'اقتراحات من الذكاء الاصطناعي للدكتور بس، مش تشخيص. مش بتظهر في الطباعة.', en: 'AI suggestions for the doctor only, not a diagnosis. Left out when printing.' },
  likely: { ar: 'محتمل', en: 'Likely' },
  rule_out: { ar: 'لازم يُستبعد', en: 'Must rule out' },
  points_to: { ar: 'يرجّحه', en: 'Points to it' },
  points_against: { ar: 'يقلل احتماله', en: 'Points against it' },
  confirm: { ar: 'يأكده أو يستبعده', en: 'To confirm or rule out' },
  assistant: { ar: 'الأسباب المحتملة والملخص بيظهروا للدكتور بس.', en: 'Possible causes and the summary are shown to the doctor only.' },
  steps: { ar: 'الخطوات المقترحة', en: 'Suggested next steps' },
  flags: { ar: 'علامات تحذيرية', en: 'Warning signs' },
  disclaimer: { ar: 'مساعدة في الفرز مش تشخيص. القرار للطبيب.', en: 'A triage aid, not a diagnosis. The decision is the doctor’s.' },
} as const;

const LEVEL = {
  emergency: 'bg-red-100 text-red-800 border-red-300',
  urgent: 'bg-orange-100 text-orange-800 border-orange-300',
  routine: 'bg-green-100 text-green-800 border-green-300',
} as const;

function Steps({ title, steps }: { title: string; steps: string[] }) {
  if (steps.length === 0) return null;
  return (
    <div>
      <h3 className="text-sm font-semibold text-gray-500 mb-2">{title}</h3>
      <ol className="space-y-2">
        {steps.map((step, idx) => (
          <li key={idx} className="flex gap-3 text-sm text-navy">
            <span className="shrink-0 w-6 h-6 rounded-full bg-teal-100 text-teal-700 flex items-center justify-center text-xs font-bold">{idx + 1}</span>
            <span className="leading-relaxed pt-0.5">{step}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** `retry` is shown when only the fixed checks answered. */
export default function AssessmentResult({ result, lang, retry }: { result: AssessmentAnswer; lang: Lang; retry?: ReactNode }) {
  const t = (k: keyof typeof T) => T[k][lang];
  return (
    <div className="space-y-5">
      <div className="flex justify-center">
        <div className={`px-8 py-4 rounded-2xl border-2 text-center ${LEVEL[result.urgency_level]}`}>
          <span className="text-xs font-medium block mb-1">{t('urgency')}</span>
          <span className="text-2xl font-bold block">{result.urgency_label_ar}</span>
        </div>
      </div>
      {result.urgency_level === 'emergency' && <p className="text-center text-sm font-semibold text-red-800">{t('emergency')}</p>}

      {result.why && (
        <div>
          <h3 className="text-sm font-semibold text-gray-500 mb-1">{t('why')}</h3>
          <p className="text-sm text-navy leading-relaxed">{result.why}</p>
        </div>
      )}

      {result.safety.length > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4">
          <h3 className="text-sm font-bold text-red-800">{t('safety')}</h3>
          <ul className="mt-2 space-y-1.5">
            {result.safety.map((s) => (
              <li key={s.text} className="flex items-start gap-2 text-sm font-medium text-red-900">
                <span aria-hidden className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${s.level === 'emergency' ? 'bg-red-600' : 'bg-orange-500'}`} />
                <bdi>{s.text}</bdi>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-red-800">{t('safetyHint')}</p>
        </div>
      )}

      {result.complete ? (
        <>
          <div className="bg-teal-50 rounded-xl p-4 text-center">
            <span className="text-sm text-gray-600 block mb-1">{t('specialty')}</span>
            <span className="text-lg font-bold text-teal-700">{result.specialty_name_ar}</span>
          </div>
          {result.risk_factors.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-gray-500 mb-2">{t('risks')}</h3>
              <div className="flex flex-wrap gap-2">
                {result.risk_factors.map((factor) => (
                  <span key={factor} className="px-3 py-1.5 bg-orange-50 text-orange-700 rounded-full text-xs font-medium">{factor}</span>
                ))}
              </div>
            </div>
          )}
          {result.summary_ar && (
            <div>
              <h3 className="text-sm font-semibold text-gray-500 mb-2">{t('summary')}</h3>
              <p className="text-sm text-navy leading-relaxed bg-gray-50 rounded-xl p-4">{result.summary_ar}</p>
            </div>
          )}
          <Steps title={t('now')} steps={result.now_steps} />
          {/* Not printed: the page may be handed to the patient. */}
          {result.possible_causes.length > 0 && (
            <div className="no-print">
              <h3 className="text-sm font-semibold text-gray-500">{t('causes')}</h3>
              <p className="mb-2 text-xs text-gray-500">{t('causesHint')}</p>
              <ul className="space-y-3">
                {result.possible_causes.map((c) => (
                  <li key={c.name} className="break-inside-avoid rounded-xl border border-gray-200 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-navy">{c.name}</span>
                      <span className={`rounded-full px-3 py-1 text-xs font-semibold ${c.kind === 'rule_out' ? 'bg-red-100 text-red-800' : 'bg-teal-50 text-teal-800'}`}>{t(c.kind)}</span>
                    </div>
                    <dl className="mt-2 space-y-1 text-sm leading-relaxed">
                      {(['points_to', 'points_against', 'confirm'] as const).map(
                        (k) =>
                          c[k].length > 0 && (
                            <div key={k}>
                              <dt className="inline font-semibold text-gray-600">{t(k)}: </dt>
                              <dd className="inline text-navy">{c[k].join(lang === 'ar' ? '، ' : ', ')}</dd>
                            </div>
                          )
                      )}
                    </dl>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <Steps title={t('steps')} steps={result.next_steps} />
          {!result.for_doctor && <p className="rounded-xl bg-gray-50 p-3 text-sm text-gray-600">{t('assistant')}</p>}
          {result.red_flags.length > 0 && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-bold text-red-800">{t('flags')}</h3>
              <ul className="space-y-2">
                {result.red_flags.map((rf, idx) => (
                  <li key={idx} className="text-sm font-semibold text-red-700">{rf.flag}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      ) : (
        <div role="alert" className="rounded-xl bg-amber-50 p-4 text-sm font-medium text-amber-900">
          <p>{result.summary_ar}</p>
          {retry}
        </div>
      )}
      <p className="text-center text-xs text-gray-500">{t('disclaimer')}</p>
    </div>
  );
}
