/**
 * What the quick assessment knows about a patient. Shared by the page and
 * /api/doctor/quick-intake, so both refuse the same impossible numbers.
 */
import type { QuestionKey } from './questions';

export type Lang = 'ar' | 'en';
export type Severity = '' | 'mild' | 'moderate' | 'severe';

export interface Symptom {
  name: string;
  since: string;
  severity: Severity;
}

/** Limits a reading must fall inside to be believable at all, not normal ranges. */
export const VITALS = {
  systolic: { ar: 'الضغط الانقباضي (الكبير)', en: 'Systolic pressure (upper)', unit: 'mmHg', min: 40, max: 300 },
  diastolic: { ar: 'الضغط الانبساطي (الصغير)', en: 'Diastolic pressure (lower)', unit: 'mmHg', min: 20, max: 200 },
  pulse: { ar: 'النبض', en: 'Pulse', unit: '/min', min: 20, max: 300 },
  temperature: { ar: 'الحرارة', en: 'Temperature', unit: '°C', min: 30, max: 44 },
  oxygen: { ar: 'الأكسجين', en: 'Oxygen', unit: '%', min: 40, max: 100 },
  sugar: { ar: 'السكر في الدم', en: 'Blood sugar', unit: 'mg/dL', min: 10, max: 1000 },
  pain: { ar: 'درجة الألم', en: 'Pain score', unit: '/10', min: 0, max: 10 },
} as const;

export type VitalKey = keyof typeof VITALS;
export const VITAL_KEYS = Object.keys(VITALS) as VitalKey[];
export type Vitals = Partial<Record<VitalKey, number>>;

export const CONDITIONS = {
  hypertension: { ar: 'ضغط دم مرتفع', en: 'Hypertension' },
  diabetes: { ar: 'سكري', en: 'Diabetes' },
  heart_disease: { ar: 'أمراض قلب', en: 'Heart disease' },
  previous_stroke: { ar: 'جلطة سابقة بالمخ', en: 'Previous stroke' },
  asthma: { ar: 'ربو (حساسية صدر)', en: 'Asthma' },
  copd: { ar: 'انسداد رئوي مزمن', en: 'COPD' },
  kidney_disease: { ar: 'أمراض كلى', en: 'Kidney disease' },
  liver_disease: { ar: 'أمراض كبد', en: 'Liver disease' },
  epilepsy: { ar: 'صرع', en: 'Epilepsy' },
  cancer: { ar: 'سرطان', en: 'Cancer' },
  weak_immunity: { ar: 'ضعف مناعة', en: 'Weak immunity' },
  bleeding_disorder: { ar: 'سيولة أو نزيف وراثي', en: 'Bleeding disorder' },
} as const;
export type ConditionKey = keyof typeof CONDITIONS;
export const CONDITION_KEYS = Object.keys(CONDITIONS) as ConditionKey[];

/** Pregnancy is asked from 12 to 55. */
export const canBePregnant = (sex: string | null, ageMonths: number | null) =>
  sex === 'female' && ageMonths !== null && ageMonths >= 12 * 12 && ageMonths < 56 * 12;

/** Follow-up questions answered yes or no; the rest were not asked. */
export type Answers = Partial<Record<QuestionKey, boolean>>;

export interface Patient {
  sex: 'male' | 'female';
  ageMonths: number;
  smoker: boolean;
  /** Null: not asked, or cannot apply. */
  pregnant: boolean | null;
  /** Known keys, or free text. */
  conditions: string[];
  allergies: string[];
  medicines: string[];
  symptoms: Symptom[];
  answers: Answers;
  vitals: Vitals;
}

/** "٣٨٫٥", "38,5" and "38.5" are the same number. Null when it is not a number. */
export function toNumber(raw: string): number | null {
  const s = raw
    .trim()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٫,،]/g, '.');
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}

/** What is wrong with the readings, in words, or null. */
export function vitalsProblem(v: Vitals, lang: Lang): string | null {
  for (const key of VITAL_KEYS) {
    const n = v[key];
    const { min, max } = VITALS[key];
    if (n !== undefined && (!Number.isFinite(n) || n < min || n > max)) {
      return lang === 'ar'
        ? `راجع «${VITALS[key].ar}»: لازم يكون بين ${min} و ${max}`
        : `Check "${VITALS[key].en}": it should be between ${min} and ${max}`;
    }
  }
  if ((v.systolic === undefined) !== (v.diastolic === undefined)) {
    return lang === 'ar' ? 'اكتب رقمين الضغط: الكبير والصغير' : 'Enter both blood pressure numbers';
  }
  if (v.systolic !== undefined && v.diastolic !== undefined && v.diastolic >= v.systolic) {
    return lang === 'ar' ? 'راجع الضغط: الرقم الكبير لازم يكون أكبر من الصغير' : 'Check the blood pressure: the upper number must be higher than the lower one';
  }
  return null;
}

export function ageText(months: number, lang: Lang): string {
  if (months < 1) return lang === 'ar' ? 'أقل من شهر' : 'under 1 month';
  if (months < 24) return lang === 'ar' ? `${months} شهر` : `${months} months`;
  const years = Math.floor(months / 12);
  return lang === 'ar' ? `${years} سنة` : `${years} years`;
}

/** The symptoms as the queue's one-line complaint. */
export const complaintOf = (symptoms: Symptom[], lang: Lang) => symptoms.map((s) => s.name).join(lang === 'ar' ? '، ' : ', ').slice(0, 200);
