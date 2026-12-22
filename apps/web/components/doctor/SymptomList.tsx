'use client';

import ChoiceInput from './ChoiceInput';

/**
 * Symptoms as a list: pick or type one, Enter adds it, and each can say since
 * when and how bad. `symptomsText` turns the list into one line per symptom for
 * the assessment.
 */

type Lang = 'ar' | 'en';
type Severity = '' | 'mild' | 'moderate' | 'severe';

export interface Symptom {
  name: string;
  since: string;
  severity: Severity;
}

const T = {
  placeholder: { ar: 'اختار العرض أو اكتبه، ودوس Enter', en: 'Pick or type a symptom, then press Enter' },
  add: { ar: 'إضافة', en: 'Add' },
  since: { ar: 'من إمتى؟', en: 'Since when?' },
  severity: { ar: 'الشدة', en: 'How bad?' },
  mild: { ar: 'خفيف', en: 'Mild' },
  moderate: { ar: 'متوسط', en: 'Moderate' },
  severe: { ar: 'شديد', en: 'Severe' },
  remove: { ar: 'شيل', en: 'Remove' },
  hint: { ar: 'كل عرض في سطر لوحده. المدة والشدة اختياريين، بس بيخلّوا التقييم أدق.', en: 'One symptom per line. Since when and how bad are optional, but make the assessment more accurate.' },
} as const;

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Adds a symptom once; the same one again changes nothing. */
export function addSymptom(list: Symptom[], name: string): Symptom[] {
  const n = clean(name);
  return !n || list.some((s) => s.name.toLowerCase() === n.toLowerCase()) ? list : [...list, { name: n, since: '', severity: '' }];
}

export function symptomsText(list: Symptom[], lang: Lang): string {
  return list
    .map((s) => `- ${[s.name, clean(s.since), s.severity && T[s.severity][lang]].filter(Boolean).join(lang === 'ar' ? '، ' : ', ')}`)
    .join('\n');
}

export default function SymptomList({
  lang,
  value,
  onChange,
  draft,
  onDraft,
}: {
  lang: Lang;
  value: Symptom[];
  onChange: (next: Symptom[]) => void;
  /** Typed but not added yet; the page includes it when the assessment starts. */
  draft: string;
  onDraft: (next: string) => void;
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
      <p className="text-xs text-gray-500">{t('hint')}</p>
    </div>
  );
}
