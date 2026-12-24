'use client';

import type { Answers, Severity, Symptom } from '@/lib/doctor/quick-assessment/input';
import { GROUPS, QUESTIONS, type QuestionKey } from '@/lib/doctor/quick-assessment/questions';
import { readyChoices } from '@/lib/doctor/choices/lists';
import ChoiceInput from './ChoiceInput';

/**
 * Symptoms as a list: pick or type one, Enter adds it, and each can say since
 * when and how bad. Some ask short yes/no questions, and a group adds several
 * symptoms in one tap.
 */

type Lang = 'ar' | 'en';

const T = {
  placeholder: { ar: 'اختار العرض أو اكتبه، ودوس Enter', en: 'Pick or type a symptom, then press Enter' },
  add: { ar: 'إضافة', en: 'Add' },
  since: { ar: 'من إمتى؟', en: 'Since when?' },
  severity: { ar: 'الشدة', en: 'How bad?' },
  mild: { ar: 'خفيف', en: 'Mild' },
  moderate: { ar: 'متوسط', en: 'Moderate' },
  severe: { ar: 'شديد', en: 'Severe' },
  ask: { ar: 'اسأل المريض', en: 'Ask the patient' },
  yes: { ar: 'نعم', en: 'Yes' },
  no: { ar: 'لا', en: 'No' },
  groups: { ar: 'إضافة سريعة:', en: 'Quick add:' },
  remove: { ar: 'شيل', en: 'Remove' },
  hint: { ar: 'كل عرض في سطر لوحده. المدة والشدة والأسئلة اختياريين، بس بيخلّوا التقييم أدق.', en: 'One symptom per line. Since when, how bad and the questions are optional, but make the assessment more accurate.' },
} as const;

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Adds a symptom once; the same one again changes nothing. */
export function addSymptom(list: Symptom[], name: string): Symptom[] {
  const n = clean(name);
  return !n || list.some((s) => s.name.toLowerCase() === n.toLowerCase()) ? list : [...list, { name: n, since: '', severity: '' }];
}

/** Every symptom of a group, in the page's language, skipping any already there. */
export function addGroup(list: Symptom[], group: (typeof GROUPS)[number], lang: Lang): Symptom[] {
  const ready = readyChoices('complaint');
  return group.symptoms.reduce((all, ar) => addSymptom(all, ready.find((c) => c.ar === ar)?.[lang] ?? ar), list);
}

export default function SymptomList({
  lang,
  value,
  onChange,
  questions,
  answers,
  onAnswer,
  draft,
  onDraft,
  suggestions,
}: {
  lang: Lang;
  value: Symptom[];
  onChange: (next: Symptom[]) => void;
  /** The questions each symptom asks, in the same order as `value`. */
  questions: QuestionKey[][];
  answers: Answers;
  /** Undefined takes the answer back. */
  onAnswer: (key: QuestionKey, answer: boolean | undefined) => void;
  /** Typed but not added yet; the page includes it when the assessment starts. */
  draft: string;
  onDraft: (next: string) => void;
  /** Ready symptoms for the doctor's specialty; one tap adds one. */
  suggestions?: { title: string; names: string[] };
}) {
  const t = (k: keyof typeof T) => T[k][lang];
  const input = 'w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm outline-none transition-colors focus:border-teal-500';

  const add = (name: string) => {
    onChange(addSymptom(value, name));
    onDraft('');
  };
  const set = (i: number, patch: Partial<Symptom>) => onChange(value.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  return (
    <div className="space-y-3">
      {value.length > 0 && (
        <ul className="space-y-2">
          {value.map((s, i) => (
            <li key={s.name} className="grid grid-cols-[1fr_auto] items-center gap-2 rounded-xl bg-teal-50/60 p-3 sm:grid-cols-[1fr_12rem_9rem_auto]">
              <span className="font-semibold text-navy">
                <bdi>{s.name}</bdi>
              </span>
              <button
                type="button"
                onClick={() => onChange(value.filter((_, j) => j !== i))}
                aria-label={`${t('remove')}: ${s.name}`}
                title={t('remove')}
                className="h-8 w-8 rounded-lg text-lg text-gray-500 hover:bg-rose-50 hover:text-rose-700 sm:order-last"
              >
                ×
              </button>
              <ChoiceInput
                kind="since"
                side={lang}
                lang={lang}
                value={s.since}
                onChange={(v) => set(i, { since: v })}
                placeholder={t('since')}
                ariaLabel={`${t('since')} ${s.name}`}
                maxLength={100}
                className={input}
                wrapperClassName="col-span-2 sm:col-span-1"
              />
              <select
                value={s.severity}
                onChange={(e) => set(i, { severity: e.target.value as Severity })}
                aria-label={`${t('severity')} ${s.name}`}
                className={`${input} col-span-2 sm:col-span-1`}
              >
                <option value="">{t('severity')}</option>
                {(['mild', 'moderate', 'severe'] as const).map((v) => (
                  <option key={v} value={v}>
                    {t(v)}
                  </option>
                ))}
              </select>
              {(questions[i]?.length ?? 0) > 0 && (
                <div className="order-last col-span-full border-t border-teal-100 pt-2">
                  <p className="text-xs font-semibold text-gray-600">{t('ask')}</p>
                  <ul className="mt-1 grid gap-x-6 lg:grid-cols-2">
                    {questions[i]!.map((key) => (
                      <li key={key} role="group" aria-label={QUESTIONS[key][lang]} className="flex items-center justify-between gap-3 py-1">
                        <span className="text-sm text-gray-800">{QUESTIONS[key][lang]}</span>
                        <span className="flex shrink-0 gap-1.5">
                          {[true, false].map((a) => {
                            const on = answers[key] === a;
                            return (
                              <button
                                key={String(a)}
                                type="button"
                                aria-pressed={on}
                                onClick={() => onAnswer(key, on ? undefined : a)}
                                className={`min-w-12 rounded-lg border px-3 py-1.5 text-sm font-semibold transition-colors ${
                                  !on ? 'border-gray-300 bg-white text-gray-600 hover:border-teal-500' : a ? 'border-orange-600 bg-orange-100 text-orange-900' : 'border-teal-700 bg-teal-700 text-white'
                                }`}
                              >
                                {t(a ? 'yes' : 'no')}
                              </button>
                            );
                          })}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <ChoiceInput
          kind="complaint"
          side={lang}
          lang={lang}
          addOnly
          value={draft}
          onChange={onDraft}
          onPick={(c) => add(c[lang] || c.ar || c.en)}
          onEnter={() => add(draft)}
          placeholder={t('placeholder')}
          ariaLabel={t('placeholder')}
          maxLength={200}
          className={input}
          wrapperClassName="min-w-0 flex-1"
        />
        <button
          type="button"
          onClick={() => add(draft)}
          disabled={!draft.trim()}
          className="shrink-0 rounded-xl border border-teal-600 px-4 text-sm font-semibold text-teal-700 hover:bg-teal-50 disabled:border-gray-200 disabled:text-gray-400"
        >
          {t('add')}
        </button>
      </div>
      {suggestions && suggestions.names.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-gray-600">{suggestions.title}</span>
          {suggestions.names.map((name) => {
            const on = value.some((s) => s.name.toLowerCase() === name.toLowerCase());
            return (
              <button
                key={name}
                type="button"
                aria-pressed={on}
                onClick={() => onChange(on ? value.filter((s) => s.name.toLowerCase() !== name.toLowerCase()) : addSymptom(value, name))}
                className={`rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${on ? 'border-teal-700 bg-teal-700 text-white' : 'border-gray-300 bg-white text-gray-700 hover:border-teal-500'}`}
              >
                {on && <span aria-hidden>✓ </span>}
                {name}
              </button>
            );
          })}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-gray-600">{t('groups')}</span>
        {GROUPS.map((g) => (
          <button
            key={g.en}
            type="button"
            onClick={() => onChange(addGroup(value, g, lang))}
            className="rounded-full border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 transition-colors hover:border-teal-500"
          >
            + {g[lang]}
          </button>
        ))}
      </div>
      <p className="text-xs text-gray-500">{t('hint')}</p>
    </div>
  );
}
