/**
 * A saved quick assessment, prepared for the visit: words in the page's
 * language, and a draft for the visit summary. The draft holds only what was
 * entered, never the AI's part, because the summary can be sent to the patient.
 */
import type { ChoiceKind } from '@/lib/doctor/choices/kinds';
import { normalise, readyChoices } from '@/lib/doctor/choices/lists';
import { ageText, CONDITIONS, VITAL_KEYS, VITALS, type ConditionKey, type Lang, type Patient } from './input';
import { QUESTION_KEYS, QUESTIONS } from './questions';

const SEVERITY = {
  mild: { ar: 'خفيف', en: 'mild' },
  moderate: { ar: 'متوسط', en: 'moderate' },
  severe: { ar: 'شديد', en: 'severe' },
} as const;

/** The other language of a ready choice; anything typed by hand stays as typed. */
function word(kind: ChoiceKind, text: string, lang: Lang): string {
  const n = normalise(text);
  const c = readyChoices(kind).find((x) => normalise(x.ar) === n || normalise(x.en) === n);
  return c?.[lang] || text;
}

const conditionName = (c: string, lang: Lang) =>
  Object.hasOwn(CONDITIONS, c) ? CONDITIONS[c as ConditionKey][lang] : word('condition', c, lang);

export interface EnteredView {
  who: string;
  symptoms: string[];
  present: string[];
  absent: string[];
  vitals: string[];
  conditions: string[];
  allergies: string[];
  medicines: string[];
}

export function entered(p: Patient, lang: Lang): EnteredView {
  const ar = lang === 'ar';
  const comma = ar ? '، ' : ', ';
  const answered = (a: boolean) => QUESTION_KEYS.filter((k) => p.answers[k] === a).map((k) => QUESTIONS[k][lang]);
  const { systolic, diastolic } = p.vitals;
  return {
    who: [
      p.sex === 'male' ? (ar ? 'ذكر' : 'Male') : ar ? 'أنثى' : 'Female',
      ageText(p.ageMonths, lang),
      p.smoker && (ar ? 'مدخن' : 'smoker'),
      p.pregnant && (ar ? 'حامل' : 'pregnant'),
    ]
      .filter(Boolean)
      .join(comma),
    symptoms: p.symptoms.map((s) => [word('complaint', s.name, lang), s.since && word('since', s.since, lang), s.severity && SEVERITY[s.severity][lang]].filter(Boolean).join(comma)),
    present: answered(true),
    absent: answered(false),
    vitals: [
      ...(systolic !== undefined && diastolic !== undefined ? [`${ar ? 'الضغط' : 'Blood pressure'}: ${systolic}/${diastolic} mmHg`] : []),
      ...VITAL_KEYS.filter((k) => k !== 'systolic' && k !== 'diastolic' && p.vitals[k] !== undefined).map(
        (k) => `${VITALS[k][lang]}: ${p.vitals[k]}${/^[%/]/.test(VITALS[k].unit) ? '' : ' '}${VITALS[k].unit}`
      ),
    ],
    conditions: p.conditions.map((c) => conditionName(c, lang)),
    allergies: p.allergies.map((a) => word('allergy', a, lang)),
    medicines: p.medicines,
  };
}

export interface VisitDraft {
  historyAr: string;
  historyEn: string;
  examinationAr: string;
  examinationEn: string;
}

export function visitDraft(p: Patient): VisitDraft {
  const write = (lang: Lang) => {
    const e = entered(p, lang);
    const ar = lang === 'ar';
    const list = (title: string, items: string[]) => (items.length ? [`${title}: ${items.join(ar ? '، ' : ', ')}`] : []);
    return {
      history: [
        ...e.symptoms.map((s) => `- ${s}`),
        ...list(ar ? 'موجود' : 'Present', e.present),
        ...list(ar ? 'غير موجود' : 'Not present', e.absent),
        ...list(ar ? 'أمراض مزمنة' : 'Chronic conditions', e.conditions),
        ...list(ar ? 'حساسية' : 'Allergies', e.allergies),
        ...list(ar ? 'أدوية حالية' : 'Current medicines', e.medicines),
      ].join('\n'),
      examination: e.vitals.join('\n'),
    };
  };
  const a = write('ar');
  const e = write('en');
  return { historyAr: a.history, historyEn: e.history, examinationAr: a.examination, examinationEn: e.examination };
}
