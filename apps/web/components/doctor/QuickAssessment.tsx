'use client';

import { useState } from 'react';
import { onlyDigits } from '@triaji/shared/constants/phone';
import type { ChoiceKind } from '@/lib/doctor/choices/kinds';
import {
  canBePregnant, complaintOf, CONDITION_KEYS, CONDITIONS, toNumber, VITALS, vitalsProblem,
  type Answers, type Lang, type Symptom, type VitalKey, type Vitals,
} from '@/lib/doctor/quick-assessment/input';
import { currentAnswers, questionsFor } from '@/lib/doctor/quick-assessment/ask';
import { useDoctorView } from './DoctorViewContext';
import AssessmentToQueue from './AssessmentToQueue';
import ChoiceInput from './ChoiceInput';
import SymptomList, { addSymptom } from './SymptomList';

/**
 * Quick assessment of a walk-in: the patient, their readings and symptoms in;
 * urgency, specialty and warnings out. The fixed safety checks run on the
 * server (lib/doctor/quick-assessment/safety.ts).
 */

interface Result {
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
  title: { ar: 'فرز سريع', en: 'Quick intake' },
  subtitle: { ar: 'تقييم سريع لمريض زائر بدون موعد مسبق', en: 'Quick assessment for a walk-in patient without a prior appointment' },
  basics: { ar: 'معلومات أساسية', en: 'Basic information' },
  sex: { ar: 'الجنس', en: 'Sex' },
  male: { ar: 'ذكر', en: 'Male' },
  female: { ar: 'أنثى', en: 'Female' },
  age: { ar: 'العمر التقريبي', en: 'Approximate age' },
  years: { ar: 'سنة', en: 'Years' },
  months: { ar: 'شهر', en: 'Months' },
  ageHint: { ar: 'مثلا: 45', en: 'e.g. 45' },
  pregnant: { ar: 'حامل؟', en: 'Pregnant?' },
  smoker: { ar: 'هل المريض مدخن؟', en: 'Is the patient a smoker?' },
  yes: { ar: 'نعم', en: 'Yes' },
  no: { ar: 'لا', en: 'No' },
  history: { ar: 'التاريخ المرضي', en: 'Medical history' },
  conditions: { ar: 'أمراض مزمنة', en: 'Chronic conditions' },
  otherCondition: { ar: 'مرض تاني؟ اختاره أو اكتبه، ودوس Enter', en: 'Another condition? Pick or type it, then press Enter' },
  allergies: { ar: 'حساسية', en: 'Allergies' },
  allergyHint: { ar: 'اختار أو اكتب، ودوس Enter', en: 'Pick or type, then press Enter' },
  medicines: { ar: 'أدوية بياخدها دلوقتي', en: 'Current medicines' },
  vitals: { ar: 'العلامات الحيوية', en: 'Vital signs' },
  vitalsHint: { ar: 'كلها اختيارية. اكتب اللي قسته بس، وسيب الباقي فاضي.', en: 'All optional. Enter only what you measured and leave the rest empty.' },
  pressure: { ar: 'الضغط', en: 'Blood pressure' },
  symptoms: { ar: 'الأعراض', en: 'Symptoms' },
  missing: { ar: 'كمّل الناقص الأول:', en: 'Still missing:' },
  needSex: { ar: 'اختار نوع المريض', en: "choose the patient's sex" },
  needAge: { ar: 'اكتب عمر المريض', en: "enter the patient's age" },
  needMonths: { ar: 'العمر أقل من سنة؟ اختار «شهر» واكتبه بالشهور', en: 'under one year old? Choose "Months" and enter the age in months' },
  needSymptom: { ar: 'ضيف عرض واحد على الأقل', en: 'add at least one symptom' },
  notNumber: { ar: 'اكتب رقم صحيح في', en: 'enter a valid number for' },
  run: { ar: 'ابدأ التقييم الفوري', en: 'Run immediate assessment' },
  running: { ar: 'جارٍ التحليل... ممكن ياخد لحد نص دقيقة', en: 'Analyzing... this can take up to half a minute' },
  failed: { ar: 'تعذر إجراء التقييم. حاول تاني.', en: 'Unable to complete assessment. Please try again.' },
  offline: { ar: 'مفيش اتصال بالسيرفر', en: 'Cannot connect to server' },
  result: { ar: 'نتيجة التقييم', en: 'Assessment result' },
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
  edit: { ar: 'تعديل البيانات', en: 'Edit details' },
  print: { ar: 'طباعة الملخص', en: 'Print summary' },
  again: { ar: 'تقييم جديد', en: 'New assessment' },
  remove: { ar: 'شيل', en: 'Remove' },
  retry: { ar: 'حاول التحليل تاني', en: 'Try the analysis again' },
} as const;

const EMPTY = {
  sex: null as 'male' | 'female' | null,
  age: '',
  unit: 'years' as 'years' | 'months',
  /** Null until asked. */
  pregnant: null as boolean | null,
  smoker: false,
  conditions: [] as string[],
  allergies: [] as string[],
  medicines: [] as string[],
  vitals: {} as Partial<Record<VitalKey, string>>,
  symptoms: [] as Symptom[],
  answers: {} as Answers,
};
const NO_DRAFTS = { condition: '', allergy: '', drug: '', symptom: '' };

const LEVEL = {
  emergency: 'bg-red-100 text-red-800 border-red-300',
  urgent: 'bg-orange-100 text-orange-800 border-orange-300',
  routine: 'bg-green-100 text-green-800 border-green-300',
} as const;

const FIELD = 'w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm outline-none transition-colors focus:border-teal-500';
const CARD = 'bg-white rounded-2xl p-5 sm:p-6 space-y-5 shadow-card';
const LABEL = 'block text-sm font-semibold text-gray-700 mb-2';

const withWord = (list: string[], raw: string): string[] => {
  const word = raw.replace(/\s+/g, ' ').trim();
  return !word || list.some((x) => x.toLowerCase() === word.toLowerCase()) ? list : [...list, word];
};

function Pick<V extends string | boolean>({ label, value, options, onChange }: { label: string; value: V | null; options: [V, string][]; onChange: (v: V) => void }) {
  return (
    <div role="group" aria-label={label}>
      <span className={LABEL}>{label}</span>
      <div className="flex gap-3">
        {options.map(([v, name]) => (
          <button
            key={String(v)}
            type="button"
            aria-pressed={value === v}
            onClick={() => onChange(v)}
            className={`flex-1 py-2.5 rounded-xl text-sm font-semibold border-2 transition-colors ${
              value === v ? 'border-teal-600 bg-teal-50 text-teal-700' : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'
            }`}
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Words picked or typed one at a time, shown as removable tags. */
function Tags({ kind, lang, label, hint, value, onChange, draft, onDraft }: {
  kind: ChoiceKind; lang: Lang; label?: string; hint: string;
  value: string[]; onChange: (v: string[]) => void; draft: string; onDraft: (v: string) => void;
}) {
  const add = (word: string) => {
    onChange(withWord(value, word));
    onDraft('');
  };
  return (
    <div>
      {label && <span className={LABEL}>{label}</span>}
      {value.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-2">
          {value.map((x) => (
            <li key={x} className="flex items-center gap-1 rounded-full bg-teal-50 py-1 ps-3 pe-1 text-sm font-medium text-teal-800">
              <bdi>{x}</bdi>
              <button type="button" onClick={() => onChange(value.filter((y) => y !== x))} aria-label={`${T.remove[lang]}: ${x}`} className="h-6 w-6 rounded-full text-base text-gray-500 hover:bg-rose-50 hover:text-rose-700">
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <ChoiceInput
        kind={kind} side={lang} lang={lang} addOnly noSave
        value={draft} onChange={onDraft}
        onPick={(c) => add(c[lang] || c.ar || c.en)} onEnter={() => add(draft)}
        placeholder={hint} ariaLabel={label ?? hint} maxLength={200} className={FIELD}
      />
    </div>
  );
}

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

export default function QuickAssessment({ lang }: { lang: Lang }) {
  const t = (k: keyof typeof T) => T[k][lang];
  const asAssistant = useDoctorView()?.role === 'assistant';
  const [form, setForm] = useState(EMPTY);
  /** Typed but not added yet still counts. */
  const [drafts, setDrafts] = useState(NO_DRAFTS);
  const [showMissing, setShowMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Result | null>(null);

  const set = (patch: Partial<typeof EMPTY>) => setForm((f) => ({ ...f, ...patch }));
  const setVital = (key: VitalKey, typed: string) => setForm((f) => ({ ...f, vitals: { ...f.vitals, [key]: typed.slice(0, 6) } }));
  const setDraft = (patch: Partial<typeof NO_DRAFTS>) => setDrafts((d) => ({ ...d, ...patch }));

  const ageMonths = form.age === '' ? null : Number(form.age) * (form.unit === 'months' ? 1 : 12);
  const askPregnant = canBePregnant(form.sex, ageMonths);

  const who = { sex: form.sex, ageMonths, pregnant: askPregnant ? form.pregnant : null };

  const vitals: Vitals = {};
  let badVital: string | null = null;
  for (const [key, typed] of Object.entries(form.vitals) as [VitalKey, string][]) {
    if (!typed.trim()) continue;
    const n = toNumber(typed);
    if (n === null) badVital ??= `${t('notNumber')} «${VITALS[key][lang]}»`;
    else vitals[key] = n;
  }

  const missing = [
    form.sex === null && t('needSex'),
    form.age === '' && t('needAge'),
    form.age !== '' && form.unit === 'years' && Number(form.age) === 0 && t('needMonths'),
    form.symptoms.length === 0 && drafts.symptom.trim().length < 2 && t('needSymptom'),
    badVital ?? vitalsProblem(vitals, lang),
  ].filter((x): x is string => !!x);

  async function run() {
    if (missing.length > 0) {
      setShowMissing(true);
      return;
    }
    const full = {
      ...form,
      symptoms: addSymptom(form.symptoms, drafts.symptom),
      conditions: withWord(form.conditions, drafts.condition),
      allergies: withWord(form.allergies, drafts.allergy),
      medicines: withWord(form.medicines, drafts.drug),
    };
    setForm(full);
    setDrafts(NO_DRAFTS);
    setShowMissing(false);
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/doctor/quick-intake', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          biological_sex: full.sex,
          age: Number(full.age),
          age_unit: full.unit,
          pregnant: askPregnant ? full.pregnant : null,
          is_smoker: full.smoker,
          chronic_conditions: full.conditions,
          allergies: full.allergies,
          medicines: full.medicines,
          vitals,
          symptoms: full.symptoms,
          answers: currentAnswers(full.answers, full.symptoms, who),
          as_assistant: asAssistant,
          locale: lang,
        }),
      });
      if (!res.ok) {
        const failed = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(failed?.error || t('failed'));
        return;
      }
      setResult((await res.json()) as Result);
      window.scrollTo({ top: 0 });
    } catch {
      setError(t('offline'));
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setForm(EMPTY);
    setDrafts(NO_DRAFTS);
    setResult(null);
    setError('');
    setShowMissing(false);
  }

  const reading = (key: VitalKey, className = '') => (
    <div className={`relative ${className}`}>
      <input
        type="text"
        inputMode="decimal"
        dir="ltr"
        value={form.vitals[key] ?? ''}
        onChange={(e) => setVital(key, e.target.value)}
        aria-label={`${VITALS[key][lang]} (${VITALS[key].unit})`}
        className={`${FIELD} pr-16 text-left`}
      />
      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-gray-500" dir="ltr">{VITALS[key].unit}</span>
    </div>
  );
  const vital = (key: VitalKey) => (
    <div key={key}>
      <span className={LABEL}>{VITALS[key][lang]}</span>
      {reading(key)}
    </div>
  );

  const typedConditions = form.conditions.filter((c) => !(CONDITION_KEYS as string[]).includes(c));

  return (
    <div className="space-y-6" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <div className="relative overflow-hidden rounded-3xl bg-brand-gradient p-5 sm:p-6 text-white shadow-raised before:pointer-events-none before:absolute before:-top-16 before:end-[-3rem] before:h-48 before:w-48 before:rounded-full before:bg-white/10 before:content-['']">
        <h1 className="flex items-center gap-2 text-2xl font-bold text-white"><span aria-hidden>⚡</span>{t('title')}</h1>
        <p className="text-sm text-white/85 mt-1">{t('subtitle')}</p>
      </div>

      {!result ? (
        <div className="space-y-6">
          <section className={CARD}>
            <h2 className="text-lg font-bold text-navy">{t('basics')}</h2>
            <div className="grid gap-5 sm:grid-cols-2">
              <Pick label={t('sex')} value={form.sex} options={[['male', t('male')], ['female', t('female')]]} onChange={(sex) => set({ sex })} />
              <div>
                <span className={LABEL}>{t('age')}</span>
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={form.age}
                    onChange={(e) => set({ age: onlyDigits(e.target.value).slice(0, 3) })}
                    placeholder={t('ageHint')}
                    aria-label={t('age')}
                    className={`${FIELD} min-w-0 flex-1`}
                  />
                  <div className="flex shrink-0 overflow-hidden rounded-xl border border-gray-200">
                    {(['years', 'months'] as const).map((u) => (
                      <button key={u} type="button" aria-pressed={form.unit === u} onClick={() => set({ unit: u })} className={`px-3 text-sm font-semibold transition-colors ${form.unit === u ? 'bg-teal-700 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}>
                        {t(u)}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <Pick label={t('smoker')} value={form.smoker} options={[[true, t('yes')], [false, t('no')]]} onChange={(smoker) => set({ smoker })} />
              {askPregnant && <Pick label={t('pregnant')} value={form.pregnant} options={[[true, t('yes')], [false, t('no')]]} onChange={(pregnant) => set({ pregnant })} />}
            </div>
          </section>

          <section className={CARD}>
            <h2 className="text-lg font-bold text-navy">{t('symptoms')}</h2>
            <SymptomList lang={lang} value={form.symptoms} onChange={(symptoms) => set({ symptoms })} questions={questionsFor(form.symptoms, who)} answers={form.answers} onAnswer={(key, a) => setForm((f) => ({ ...f, answers: { ...f.answers, [key]: a } }))} draft={drafts.symptom} onDraft={(symptom) => setDraft({ symptom })} />
          </section>

          <section className={CARD}>
            <div>
              <h2 className="text-lg font-bold text-navy">{t('vitals')}</h2>
              <p className="mt-1 text-xs text-gray-500">{t('vitalsHint')}</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <span className={LABEL}>{t('pressure')}</span>
                <div className="flex items-center gap-2" dir="ltr">
                  <div className="w-20 shrink-0">
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="120"
                      value={form.vitals.systolic ?? ''}
                      onChange={(e) => setVital('systolic', e.target.value)}
                      aria-label={VITALS.systolic[lang]}
                      className={`${FIELD} text-center`}
                    />
                  </div>
                  <span className="text-gray-500">/</span>
                  {reading('diastolic', 'min-w-0 flex-1')}
                </div>
              </div>
              {(['pulse', 'temperature', 'oxygen', 'sugar', 'pain'] as const).map(vital)}
            </div>
          </section>

          <section className={CARD}>
            <h2 className="text-lg font-bold text-navy">{t('history')}</h2>
            <div>
              <span className={LABEL}>{t('conditions')}</span>
              <div className="mb-3 flex flex-wrap gap-2">
                {CONDITION_KEYS.map((key) => {
                  const on = form.conditions.includes(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={on}
                      onClick={() => set({ conditions: on ? form.conditions.filter((c) => c !== key) : [...form.conditions, key] })}
                      className={`rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${on ? 'border-teal-700 bg-teal-700 text-white' : 'border-gray-300 bg-white text-gray-700 hover:border-teal-500'}`}
                    >
                      {on && <span aria-hidden>✓ </span>}
                      {CONDITIONS[key][lang]}
                    </button>
                  );
                })}
              </div>
              <Tags
                kind="condition" lang={lang} hint={t('otherCondition')}
                value={typedConditions}
                onChange={(typed) => set({ conditions: [...form.conditions.filter((c) => !typedConditions.includes(c)), ...typed] })}
                draft={drafts.condition} onDraft={(condition) => setDraft({ condition })}
              />
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <Tags kind="allergy" lang={lang} label={t('allergies')} hint={t('allergyHint')} value={form.allergies} onChange={(allergies) => set({ allergies })} draft={drafts.allergy} onDraft={(allergy) => setDraft({ allergy })} />
              <Tags kind="drug" lang={lang} label={t('medicines')} hint={t('allergyHint')} value={form.medicines} onChange={(medicines) => set({ medicines })} draft={drafts.drug} onDraft={(drug) => setDraft({ drug })} />
            </div>
          </section>

          {error && <div role="alert" className="bg-rose-50 text-rose-700 rounded-xl p-3 text-sm">{error}</div>}
          {showMissing && missing.length > 0 && (
            <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm font-medium text-amber-900">
              {t('missing')} {missing.join(lang === 'ar' ? '، ' : ', ')}
            </p>
          )}
          <button type="button" onClick={run} disabled={busy} className="w-full bg-teal-600 text-white font-bold py-4 rounded-xl hover:bg-teal-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-base">
            {busy ? t('running') : t('run')}
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          <section className={CARD}>
            <h2 className="text-lg font-bold text-navy">{t('result')}</h2>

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
                <button type="button" onClick={run} disabled={busy} className="no-print mt-3 rounded-xl bg-amber-900 px-4 py-2 font-semibold text-white disabled:opacity-50">
                  {busy ? t('running') : t('retry')}
                </button>
              </div>
            )}
            <p className="text-center text-xs text-gray-500">{t('disclaimer')}</p>
          </section>

          {error && <div role="alert" className="bg-rose-50 text-rose-700 rounded-xl p-3 text-sm">{error}</div>}
          {result.sealed && <AssessmentToQueue key={result.sealed} lang={lang} sealed={result.sealed} complaint={complaintOf(form.symptoms, lang)} />}
          <div className="flex flex-wrap gap-3 no-print">
            <button type="button" onClick={() => setResult(null)} className="flex-1 px-2 border-2 border-gray-300 text-gray-700 font-semibold py-3 rounded-xl hover:bg-gray-50 transition-colors">{t('edit')}</button>
            <button type="button" onClick={() => window.print()} className="flex-1 px-2 border-2 border-teal-600 text-teal-600 font-semibold py-3 rounded-xl hover:bg-teal-50 transition-colors">{t('print')}</button>
            <button type="button" onClick={reset} className="flex-1 px-2 bg-teal-600 text-white font-semibold py-3 rounded-xl hover:bg-teal-700 transition-colors">{t('again')}</button>
          </div>
        </div>
      )}

      <style>{`
        @media print {
          nav, aside, button, textarea, input, .no-print { display: none !important; }
          body { background: white !important; }
          section { break-inside: avoid; page-break-inside: avoid; }
        }
      `}</style>
    </div>
  );
}
