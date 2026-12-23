/**
 * The emergency check, for a patient who may be a child.
 *
 * Patients chat as guests, so there is usually no profile that says "child".
 * The parent's own words are the only sign ("ابني عنده 3 سنين"), and the
 * children's emergency rules depend on them.
 */

import { normalize } from '@triaji/normalization';
import { evaluate } from '@triaji/rules-engine';
import type { RulesInput, RulesResult } from '@triaji/rules-engine';
import type { PatientProfile } from '@triaji/shared/types';

export interface Child {
  /** Full months; undefined when nobody said the age. */
  ageMonths?: number;
}

/** From this age the adult rules apply, as in the doctor's quick assessment. */
const ADULT_MONTHS = 16 * 12;

/** Full months lived, so a baby of 2 months and 29 days is still under 3 months. */
export function monthsSince(dateOfBirth: string, now = new Date()): number | undefined {
  const dob = new Date(dateOfBirth);
  if (Number.isNaN(dob.getTime())) return undefined;
  const months =
    (now.getUTCFullYear() - dob.getUTCFullYear()) * 12 +
    (now.getUTCMonth() - dob.getUTCMonth()) -
    (now.getUTCDate() < dob.getUTCDate() ? 1 : 0);
  return Math.max(0, months);
}

/** One spelling for alef and taa marbuta, western digits, no diacritics. */
function simplify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

const CHILD_WORD =
  /(?:^|[^\p{L}])[ولب]?(?:ابني|بنتي|ابننا|بنتنا|(?:ال)?طفل(?:ي|تي|ه|نا)?|(?:ال)?رضيع(?:ي|ه|تي)?|(?:ال)?بيبي|(?:ال)?مولود(?:ه)?|حفيد(?:ي|تي)|my (?:[\w-]+ ){0,4}(?:son|daughter|baby|child|kid|toddler|newborn|infant|grandson|granddaughter)|(?:the|a) (?:baby|child|toddler|newborn|infant))(?![\p{L}])/u;

/** The word is there, but the patient is the adult who is writing. */
const NOT_THE_PATIENT = /انا طفل|حامل|when i was a child|pregnant/;

const NUMBERS: Record<string, number> = {
  تلات: 3, ثلاث: 3, تلت: 3, اربع: 4, خمس: 5, ست: 6, سبع: 7, تمن: 8, ثمان: 8, تسع: 9, عشر: 10,
};
const NUMBER = `\\d{1,2}|${Object.keys(NUMBERS).join('|')}`;
const AGE_AR = new RegExp(
  `(?:عنده|عندها|عمره|عمرها|سنه|سنها|ابني|بنتي|طفل|طفله|رضيع|رضيعه)\\s+(?:(${NUMBER})\\s*(شهر|شهور|اشهر|سنه|سنين|سنوات)|(شهرين|سنتين|شهر|سنه))(?![\\p{L}])`,
  'u'
);
const AGE_EN = /(\d{1,2})[\s-]*(months?|mo|years?|yrs?|y)[\s-]*(?:old|o)\b/;

function statedAge(text: string): number | undefined {
  const en = text.match(AGE_EN);
  if (en) return Number(en[1]) * (en[2]!.startsWith('m') ? 1 : 12);
  const ar = text.match(AGE_AR);
  if (!ar) return undefined;
  const unit = ar[2] ?? ar[3]!;
  if (unit === 'شهرين') return 2;
  if (unit === 'سنتين') return 24;
  const count = ar[1] ? NUMBERS[ar[1]] ?? Number(ar[1]) : 1;
  return count * (/^(شه|اشهر)/.test(unit) ? 1 : 12);
}

/** Whether the patient's messages, oldest first, are about a child. */
export function childFromMessages(messages: string[]): Child | null {
  const texts = messages.map(simplify);
  if (texts.some((t) => NOT_THE_PATIENT.test(t)) || !texts.some((t) => CHILD_WORD.test(t))) {
    return null;
  }
  const ageMonths = texts.map(statedAge).filter((a) => a !== undefined).pop();
  if (ageMonths !== undefined && ageMonths >= ADULT_MONTHS) return null;
  return { ageMonths };
}

/** "مفيش تشنج ولا كتمة": signs the parent says the child does not have. */
const DENIED =
  /(?:مفيش|مافيش|معندوش|معندهاش|من غير|بدون)\s+(?:اي\s+)?[\p{L}]+(?:\s+ولا\s+[\p{L}]+)*/gu;

/**
 * Run the rules, adding the children's rules when the patient is a child.
 * An ambulance call from the general rules always stands, so recognising a
 * child can add an emergency but never replace it with a weaker one.
 */
export function checkRules(
  input: RulesInput,
  profile: PatientProfile | null,
  earlierMessages: string[]
): RulesResult {
  const general = evaluate(input);
  if (general.emergency.escalationType === 'call_ambulance') return general;

  const stored = profile as unknown as { is_paediatric?: boolean; date_of_birth?: string } | null;
  const child: Child | null = stored?.is_paediatric
    ? { ageMonths: stored.date_of_birth ? monthsSince(stored.date_of_birth) : undefined }
    : profile
      ? null
      : childFromMessages([...earlierMessages, input.rawText]);
  if (!child) return general;

  const symptoms = normalize(simplify(input.rawText).replace(DENIED, ' ')).symptoms;
  const asChild = evaluate({
    ...input,
    symptoms,
    profile: { ...input.profile, isPaediatric: true, ageMonths: child.ageMonths },
  });
  return asChild.emergency.triggered ? { ...general, emergency: asChild.emergency, urgencyLevel: 'emergency' } : general;
}
