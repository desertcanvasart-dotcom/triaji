import { EMERGENCY_RULES, type RulesInput } from '@triaji/rules-engine';
import { normalise } from '@/lib/doctor/choices/lists';
import type { Lang, Patient, Symptom } from './input';
import { QUESTION_KEYS, QUESTIONS, type Question } from './questions';

/**
 * Fixed safety checks for the quick assessment. They run before the AI, never
 * depend on it, and set the lowest urgency the result may show: the AI can
 * raise it, not lower it.
 *
 * CLINICAL CONTENT: every limit and pairing here needs a doctor's review before
 * it is changed. Adult limits follow the single-reading "red score" of NEWS2
 * where one exists; children's blood pressure follows the PALS limits.
 */
export type Urgency = 'routine' | 'urgent' | 'emergency';
const RANK: Record<Urgency, number> = { routine: 0, urgent: 1, emergency: 2 };
export const higher = (a: Urgency, b: Urgency): Urgency => (RANK[a] >= RANK[b] ? a : b);

export interface Finding {
  level: 'urgent' | 'emergency';
  ar: string;
  en: string;
}

// ─── Words to signs ─────────────────────────────────────────────────────────
// Matched against normalise(): bare alef, ه for ة, ي for ى, lower case.

const SIGNS: [codes: string[], pattern: RegExp][] = [
  [['cardiac_arrest'], /مش بيتنفس|مفيش نبض|لا يوجد نبض|لا يستجيب|توقف (ال)?قلب|not breathing|no pulse|unresponsive|cardiac arrest/],
  [['chest_pain'], /(الم|وجع|ضغط|نغز|نغزه|تقل|ضيق)( شديد)?( في| علي)? ?(ب)?(ال)?(صدر|قلب)|(صدر|قلب)(ي|ه|ها) (ب|و)[^ ]*وجع|chest (pain|tightness|pressure|discomfort)|pain in (the |my |his |her )?chest|angina/],
  [['shortness_of_breath'], /(ضيق|صعوبه)( شديده?)?( في)? ?(ب)?(ال)?(تنفس|نفس)|كتمه|نهجان|مش (قادر|عارف)[^ ]* [^ ]*(تنفس|(خد|اخد) نفس)|نفس[^ ]* مخنوق|short(ness)? of breath|breathless|(difficulty|trouble) (in )?breathing|can(no|')?t breathe|dyspn/],
  [['wheezing'], /صفير|تزييق|wheez/],
  [['blue_lips'], /زرقان|(شفايف|شفاه)[^ ]* (زرق|مزرق)|(blue|bluish) (lips|skin)|cyanos/],
  [['fever'], /سخون|سخن|حمي( |$)|(ارتفاع|ارتفعت)( في)? (درجه )?(ال)?حراره|حرار(ه|ته|تها|تي) (عالي|مرتفع)|(?<!hay )fever|high temp/],
  [['seizure', 'convulsion'], /تشنج(ات)?(?= |$)(?! (في |ب)?(ال)?(عضل|معد|بطن|رجل|ساق|رقب|ضهر|ظهر|قولون|دراع))|نوب(ه|ات) صرع|seizure|convulsion|\bfits\b/],
  [['syncope'], /اغماء|اغم[يا] علي|(فقد|فقدان|فقدت)( ال)? ?وعي|غاب عن الوعي|faint|syncope|passed out|unconscious|loss of consciousness|blacked out/],
  [['confusion'], /تشوش|هذيان|(تغير|اضطراب|تدهور)( في)? (ال)?(وعي|درجه الوعي)|confus|drows|delirium|altered (mental|conscious)/],
  [['facial_droop'], /(ميل|اعوجاج|ارتخاء|شلل)( في)? ?(ب)?(ال)?(وش|وجه|فم|بق)|(وش|وجه)[^ ]* (مايل|معووج|ملخبط)|facial (droop|weakness|paralysis|palsy)|face (droop|drooping)/],
  [['unilateral_weakness'], /(ضعف|تقل|شلل|تنميل).*(ناحيه|نص الجسم|جنب|جانب)|شلل نصفي|(ايد|رجل|دراع)[^ ]* مش بتتحرك|(one|left|right)[- ]sided? .*(weak|numb)|(weak|numb).*(one|left|right) side|hemipar|hemipleg/],
  [['speech_difficulty', 'cannot_speak'], /(صعوبه|تقل|تلعثم|لخبطه)( في)? ?(ب)?(ال)?(كلام|نطق|لسان)|مش (قادر|عارف)[^ ]* [^ ]*تكلم|slurred|(difficulty|trouble) (in )?speaking|can(no|')?t speak/],
  [['neck_stiffness'], /(تيبس|تصلب)( في)? ?(ب)?(ال)?رقب|رقب[^ ]* (متيبس|ناشف)|stiff neck|neck stiffness/],
  [['photophobia'], /(حساسيه|انزعاج|الم)( من| في)? (ال)?(ضوء|نور)|النور بي[^ ]*وجع|photophobia|sensitiv\w* to light|light sensitiv/],
  [['throat_swelling'], /(تورم|ورم)( في)? ?(ب)?(ال)?(حلق|زور|لسان|شفايف|شفاه)|حلق[^ ]* مقفل|(swelling of|swollen) (the )?(lips|tongue)|(lip|tongue|throat) swelling|throat closing|anaphyla/],
  [['rash'], /طفح|ارتيكاريا|\brash|hives|urticaria/],
  [['headache'], /صداع|headache|migraine/],
  [['worst_headache'], /(اسوا|اشد) صداع|worst (ever )?headache|thunderclap/],
  [['vision'], /زغلله|(فقدان|ضعف) (مفاجئ )?(في )?(ال)?(نظر|بصر|رؤيه)|blurred vision|(loss of|vision) (vision|loss)/],
  [['vomiting_blood'], /(قيء|ترجيع|استفراغ|بيرجع|بترجع|يتقيا).*دم(وي)?( |$)|vomit\w* .*blood|blood\w* vomit|hematemesis/],
  [['coughing_blood'], /(كح|سعال|بلغم).*دم(وي)?( |$)|cough\w* .*blood|blood\w* (cough|sputum)|hemoptysis/],
  [['black_stool'], /براز (اسود|مدمم)|(براز).*دم(وي)?( |$)|نزيف شرجي|black stool|melena|blood\w* .*stool|rectal bleeding/],
  [['bleeding'], /نزيف|بينزف|بتنزف|bleed|h(a)?emorrhage/],
  [['vomiting'], /قيء|ترجيع|استفراغ|vomit/],
  [['abdominal_pain'], /(الم|وجع|مغص)( شديد)?( في)? ?(ب)?(ال)?(بطن|معده)|مغص|abdominal pain|stomach (pain|ache)|belly pain/],
  [['self_harm'], /انتحار|(ايذاء|اذي) (ال)?نفس|suicid|self[- ]harm/],
];

/** "مفيش سخونية" is not a fever: only the words before a denial count. */
const DENIAL = /(?:^|\s)(?:مفيش|بدون|من غير|لا يوجد|لا توجد|no(?! pulse)|without|denies|denied)(?=\s|$)/;
const SUDDEN = /فجاه|مفاجئ|sudden/;
const RECENT = /ساع|دقيق|دقايق|النهارده|hour|minute|today/;

/** The words before a denial, normalised. */
export const affirmed = (name: string) => normalise(name).split(DENIAL)[0] ?? '';

export function signsOf(symptoms: Symptom[]): Set<string> {
  const found = new Set<string>();
  for (const s of symptoms) {
    const full = normalise(s.name);
    // Checked on the whole line: "مفيش نبض" is a sign, not a denial.
    if (SIGNS[0]![1].test(full)) found.add('cardiac_arrest');
    const text = affirmed(s.name);
    const when = normalise(s.since);
    const codes = SIGNS.filter(([, p]) => p.test(text)).flatMap(([c]) => c);
    codes.forEach((c) => found.add(c));

    const sudden = SUDDEN.test(`${text} ${when}`);
    const has = (c: string) => codes.includes(c);
    const severe = s.severity === 'severe' || /شديد|severe/.test(text);
    if (sudden || ((has('facial_droop') || has('unilateral_weakness') || has('speech_difficulty')) && RECENT.test(when))) found.add('sudden_onset');
    if (has('headache') && ((sudden && severe) || has('worst_headache'))) found.add('thunderclap_headache');
    if (has('headache') && severe) found.add('severe_headache');
    if (has('fever') && s.severity === 'severe') found.add('high_fever');
    if (has('bleeding') && severe) found.add('severe_bleeding');
    if (has('shortness_of_breath') && severe) found.add('severe_breathlessness');
  }
  return found;
}

// ─── The patient chat's emergency rules, in words for a doctor ──────────────

/** Rules whose own text says "today", not "now". */
const URGENT_RULES = new Set(['paediatric_fever_infant', 'paediatric_rash_fever']);

export const RULE_NAMES: Record<string, { ar: string; en: string }> = {
  cardiac_arrest: { ar: 'علامات توقف القلب أو التنفس', en: 'Signs of cardiac or respiratory arrest' },
  stroke_signs: { ar: 'علامات جلطة في المخ', en: 'Signs of a stroke' },
  chest_pain_with_sob: { ar: 'ألم في الصدر مع ضيق في التنفس', en: 'Chest pain with shortness of breath' },
  severe_allergic_reaction: { ar: 'علامات حساسية شديدة', en: 'Signs of a severe allergic reaction' },
  sob_preventing_speech: { ar: 'ضيق تنفس مع صعوبة في الكلام', en: 'Breathlessness with difficulty speaking' },
  febrile_seizure: { ar: 'تشنج مع حرارة عند طفل', en: 'Seizure with fever in a child' },
  infant_high_fever: { ar: 'حرارة عند رضيع أقل من 3 شهور', en: 'Fever in a baby under 3 months' },
  loss_of_consciousness: { ar: 'إغماء أو فقدان وعي', en: 'Fainting or loss of consciousness' },
  meningism_signs: { ar: 'اشتباه التهاب سحائي: حرارة مع تيبس الرقبة', en: 'Possible meningitis: fever with a stiff neck' },
  severe_bleeding: { ar: 'نزيف شديد', en: 'Severe bleeding' },
  thunderclap_headache: { ar: 'صداع شديد ومفاجئ', en: 'Sudden severe headache' },
  diabetic_emergency: { ar: 'مريض سكر عنده تشوش أو أعراض هبوط سكر', en: 'Diabetic with confusion or signs of low sugar' },
  paediatric_fever_neonate: { ar: 'حرارة عند رضيع أقل من 3 شهور', en: 'Fever in a baby under 3 months' },
  paediatric_fever_infant: { ar: 'حرارة عالية عند طفل أقل من 3 سنين', en: 'High fever in a child under 3 years' },
  paediatric_seizure: { ar: 'تشنج عند طفل', en: 'Seizure in a child' },
  paediatric_breathing: { ar: 'صعوبة في التنفس عند طفل', en: 'Breathing difficulty in a child' },
  paediatric_rash_fever: { ar: 'طفح جلدي مع حرارة عند طفل', en: 'Rash with fever in a child' },
};

// ─── All checks ─────────────────────────────────────────────────────────────

export function safetyFindings(p: Patient): Finding[] {
  const signs = signsOf(p.symptoms);
  const v = p.vitals;
  const child = p.ageMonths < 16 * 12;
  const years = p.ageMonths / 12;
  const diabetic = p.conditions.some((c) => c === 'diabetes' || /سكر|diabet/.test(normalise(c)));
  const out: Finding[] = [];
  const add = (level: Finding['level'], ar: string, en: string) => out.push({ level, ar, en });
  const has = (...c: string[]) => c.some((x) => signs.has(x));

  // A follow-up answered yes counts as the sign it asks about.
  const yes: Question[] = QUESTION_KEYS.filter((k) => p.answers[k] === true).map((k) => QUESTIONS[k]);
  for (const q of yes) {
    q.codes?.forEach((c) => signs.add(c));
    if (q.level) add(q.level, q.ar, q.en);
  }

  // A measured temperature counts as the symptom.
  if (v.temperature !== undefined && v.temperature >= 38) signs.add('fever');
  if (v.temperature !== undefined && v.temperature >= 38.5) signs.add('high_fever');

  const input: RulesInput = {
    symptoms: [...signs],
    rawText: p.symptoms.map((s) => s.name).join('\n'),
    profile: {
      age: years,
      biologicalSex: p.sex,
      smokingStatus: p.smoker ? 'current' : 'never',
      bloodPressure: 'unknown',
      diabetesType: diabetic ? 'type2' : 'none',
      diabetesControl: 'unknown',
      heartCondition: p.conditions.includes('heart_disease') ? 'known' : 'unknown',
      previousHeartAttack: false,
      brs: 0,
      riskLevel: 'low',
      isPaediatric: child,
      ageMonths: p.ageMonths,
    },
  };
  for (const rule of EMERGENCY_RULES) {
    if (!rule.check(input)) continue;
    const name = RULE_NAMES[rule.name] ?? { ar: rule.responseAr, en: rule.name.replace(/_/g, ' ') };
    add(URGENT_RULES.has(rule.name) ? 'urgent' : 'emergency', name.ar, name.en);
  }

  // Signs the shared rules do not cover.
  if (has('fever') && has('neck_stiffness')) add('emergency', RULE_NAMES.meningism_signs!.ar, RULE_NAMES.meningism_signs!.en);
  if (has('purpura')) add(has('fever') ? 'emergency' : 'urgent', 'طفح مابيختفيش مع الضغط', 'Rash that does not fade when pressed');
  if (has('seizure') && !child) add('emergency', 'تشنج', 'Seizure');
  if (has('confusion')) add('emergency', 'تشوش أو تغيّر في الوعي', 'Confusion or altered consciousness');
  if (has('blue_lips')) add('emergency', 'زرقة في الشفايف أو الجلد', 'Blue lips or skin');
  if (has('severe_breathlessness')) add('emergency', 'ضيق تنفس شديد', 'Severe shortness of breath');
  if (has('vomiting_blood')) add('emergency', 'قيء دموي', 'Vomiting blood');
  if (has('self_harm')) add('emergency', 'أفكار انتحار أو إيذاء النفس', 'Thoughts of suicide or self-harm');
  if (has('coughing_blood')) add('urgent', 'كحة بدم', 'Coughing blood');
  if (has('black_stool')) add('urgent', 'دم في البراز أو براز أسود', 'Blood in the stool or black stool');
  if (has('chest_pain') && !has('shortness_of_breath')) add('urgent', 'ألم في الصدر', 'Chest pain');
  if (has('shortness_of_breath') && !child && !has('chest_pain', 'severe_breathlessness')) add('urgent', 'ضيق في التنفس', 'Shortness of breath');

  if (p.pregnant) {
    if (has('bleeding')) add('emergency', 'نزيف أثناء الحمل', 'Bleeding in pregnancy');
    if (has('severe_headache') || (has('headache') && has('vision'))) add('emergency', 'صداع شديد أو مع زغللة أثناء الحمل', 'Severe headache, or headache with blurred vision, in pregnancy');
    if (has('abdominal_pain')) add('urgent', 'ألم بالبطن أثناء الحمل', 'Abdominal pain in pregnancy');
  }

  // Oxygen
  if (v.oxygen !== undefined) {
    if (v.oxygen <= 91) add('emergency', `أكسجين منخفض: ${v.oxygen}%`, `Low oxygen: ${v.oxygen}%`);
    else if (v.oxygen <= 93) add('urgent', `أكسجين أقل من الطبيعي: ${v.oxygen}%`, `Oxygen below normal: ${v.oxygen}%`);
  }

  // Blood pressure
  if (v.systolic !== undefined && v.diastolic !== undefined) {
    const bp = `${v.systolic}/${v.diastolic}`;
    const low = !child || years >= 10 ? 90 : years >= 1 ? 70 + 2 * Math.floor(years) : p.ageMonths >= 1 ? 70 : 60;
    if (child ? v.systolic < low : v.systolic <= low) add('emergency', `ضغط منخفض: ${bp}`, `Low blood pressure: ${bp}`);
    else if (!child && v.systolic <= 100) add('urgent', `ضغط أقل من الطبيعي: ${bp}`, `Blood pressure below normal: ${bp}`);
    if (p.pregnant && (v.systolic >= 160 || v.diastolic >= 110)) add('emergency', `ضغط عالي جداً أثناء الحمل: ${bp}`, `Very high blood pressure in pregnancy: ${bp}`);
    else if (p.pregnant && (v.systolic >= 140 || v.diastolic >= 90)) add('urgent', `ضغط عالي أثناء الحمل: ${bp}`, `High blood pressure in pregnancy: ${bp}`);
    else if (!child && (v.systolic >= 180 || v.diastolic >= 120)) {
      const organ = has('chest_pain', 'shortness_of_breath', 'severe_headache', 'vision', 'confusion', 'facial_droop', 'unilateral_weakness', 'speech_difficulty', 'seizure');
      if (organ) add('emergency', `ضغط عالي جداً مع أعراض خطيرة: ${bp}`, `Very high blood pressure with danger signs: ${bp}`);
      else add('urgent', `ضغط عالي جداً: ${bp}`, `Very high blood pressure: ${bp}`);
    }
  }

  // Pulse
  if (v.pulse !== undefined) {
    const [slow, fast, veryFast] = !child ? [40, 111, 131] : years < 1 ? [59, 180, 220] : years < 5 ? [59, 160, 180] : [59, 140, 180];
    if (v.pulse <= slow) add('emergency', `نبض بطيء جداً: ${v.pulse}`, `Very slow pulse: ${v.pulse}`);
    else if (v.pulse >= veryFast) add('emergency', `نبض سريع جداً: ${v.pulse}`, `Very fast pulse: ${v.pulse}`);
    else if (v.pulse >= fast) add('urgent', `نبض سريع: ${v.pulse}`, `Fast pulse: ${v.pulse}`);
  }

  // Temperature
  if (v.temperature !== undefined) {
    if (v.temperature <= 35) add('emergency', `حرارة منخفضة: ${v.temperature}°`, `Low temperature: ${v.temperature}°C`);
    else if (v.temperature >= 41) add('emergency', `حرارة عالية جداً: ${v.temperature}°`, `Very high temperature: ${v.temperature}°C`);
    else if (v.temperature >= 39) add('urgent', `حرارة عالية: ${v.temperature}°`, `High temperature: ${v.temperature}°C`);
    if (v.temperature >= 38 && p.conditions.some((c) => c === 'weak_immunity' || c === 'cancer')) {
      add('emergency', 'حرارة عند مريض مناعته ضعيفة أو عنده سرطان', 'Fever in a patient with weak immunity or cancer');
    }
  }

  // Blood sugar
  if (v.sugar !== undefined) {
    if (v.sugar < 54) add('emergency', `سكر منخفض جداً: ${v.sugar}`, `Very low blood sugar: ${v.sugar}`);
    else if (v.sugar < 70) add('urgent', `سكر منخفض: ${v.sugar}`, `Low blood sugar: ${v.sugar}`);
    else if (v.sugar >= 250 && has('vomiting', 'abdominal_pain', 'shortness_of_breath', 'confusion')) {
      add('emergency', `سكر عالي مع أعراض خطيرة: ${v.sugar}`, `High blood sugar with danger signs: ${v.sugar}`);
    } else if (v.sugar >= 300) add('urgent', `سكر عالي جداً: ${v.sugar}`, `Very high blood sugar: ${v.sugar}`);
  }

  if (v.pain !== undefined && v.pain >= 8) add('urgent', `ألم شديد: ${v.pain}/10`, `Severe pain: ${v.pain}/10`);

  // Most serious first, each said once.
  const seen = new Set<string>();
  return out
    .sort((a, b) => RANK[b.level] - RANK[a.level])
    .filter((f) => !seen.has(f.en) && !!seen.add(f.en));
}

export const floorOf = (findings: Finding[]): Urgency => findings.reduce<Urgency>((u, f) => higher(u, f.level), 'routine');

export const findingText = (f: Finding, lang: Lang) => f[lang];
