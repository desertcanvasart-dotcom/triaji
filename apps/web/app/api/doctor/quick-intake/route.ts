import { NextRequest, NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { CLAUDE_MODEL } from '@triaji/shared/constants';
import { authenticateDoctorWorkspace } from '@/lib/auth/doctor-account';
import {
  ageText, canBePregnant, CONDITIONS, VITAL_KEYS, VITALS, vitalsProblem,
  type ConditionKey, type Patient, type Symptom, type Vitals,
} from '@/lib/doctor/quick-assessment/input';
import { seal } from '@/lib/doctor/quick-assessment/saved';
import { currentAnswers, questionsFor } from '@/lib/doctor/quick-assessment/ask';
import { QUESTIONS } from '@/lib/doctor/quick-assessment/questions';
import { findingText, floorOf, higher, safetyFindings, type Finding } from '@/lib/doctor/quick-assessment/safety';
import { withImpliedConditions } from '@/lib/doctor/quick-assessment/specialty';

export const dynamic = 'force-dynamic';

type Locale = 'ar' | 'en';

const URGENCY = {
  emergency: { ar: 'طوارئ', en: 'Emergency' },
  urgent: { ar: 'عاجل', en: 'Urgent' },
  routine: { ar: 'عادي', en: 'Routine' },
} as const;

/** A diagnosis to think about. For the doctor only. */
interface PossibleCause {
  name: string;
  /** Likely, or unlikely but too dangerous to miss. */
  kind: 'likely' | 'rule_out';
  points_to: string[];
  points_against: string[];
  confirm: string[];
}

/** What the intake page shows. */
interface IntakeResult {
  urgency_level: keyof typeof URGENCY;
  urgency_label_ar: string;
  specialty_name_ar: string;
  risk_factors: string[];
  summary_ar: string;
  /** What decided the urgency, without naming a diagnosis. */
  why: string;
  /** What the desk can do before the doctor sees the patient. */
  now_steps: string[];
  next_steps: string[];
  possible_causes: PossibleCause[];
  red_flags: { flag: string; explanation: string }[];
  /** What the fixed safety checks found; they set the lowest urgency shown. */
  safety: { level: Finding['level']; text: string }[];
  /** False for an assistant: summary, causes and the doctor's steps are left out. */
  for_doctor: boolean;
  /** False when the AI did not answer and only the fixed checks are shown. */
  complete: boolean;
}

const T = {
  unauthorized: { ar: 'غير مصرح', en: 'Not signed in' },
  sex: { ar: 'اختار نوع المريض', en: "Choose the patient's sex" },
  symptoms: { ar: 'يرجى كتابة وصف الأعراض (حرفين على الأقل)', en: 'Describe the symptoms (at least 2 characters)' },
  age: { ar: 'يرجى إدخال عمر صحيح', en: 'Enter a valid age' },
  raised: {
    ar: 'فحوصات الأمان الثابتة رفعت الدرجة بسبب:',
    en: 'The fixed safety checks raised the level because of:',
  },
  partial: {
    ar: 'التحليل الذكي مشتغلش المرة دي. النتيجة دي من فحوصات الأمان الثابتة بس، فراجع الحالة بنفسك.',
    en: 'The AI analysis did not answer this time. This result comes only from the fixed safety checks, so review the patient yourself.',
  },
  config: { ar: 'خطأ في إعدادات الخادم', en: 'The assessment is not set up on the server' },
  failed: { ar: 'حدث خطأ أثناء التحليل. يرجى المحاولة مرة أخرى.', en: 'The assessment failed. Please try again.' },
} as const;

const text = (v: unknown, max = 200) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const texts = (v: unknown, most: number) => (Array.isArray(v) ? v.map((x) => text(x)).filter(Boolean).slice(0, most) : []);

/** The request as a patient; `sex`, `conditions` and `symptoms_text` are the older field names. */
function readPatient(raw: Record<string, unknown>): Patient {
  const age = typeof raw.age === 'number' ? raw.age : NaN;
  const ageMonths = raw.age_unit === 'months' ? Math.floor(age) : Math.floor(age * 12);
  const sex = (raw.biological_sex ?? raw.sex) as Patient['sex'];

  const symptoms: Symptom[] = (Array.isArray(raw.symptoms) ? raw.symptoms.slice(0, 30) : [])
    .map((s: Record<string, unknown> | null): Symptom => ({
      name: text(s?.name),
      since: text(s?.since, 100),
      severity: s?.severity === 'mild' || s?.severity === 'moderate' || s?.severity === 'severe' ? s.severity : '',
    }))
    .filter((s) => s.name);
  if (symptoms.length === 0 && typeof raw.symptoms_text === 'string') {
    for (const line of raw.symptoms_text.slice(0, 4000).split('\n')) {
      const name = text(line.replace(/^\s*-\s*/, ''));
      if (name) symptoms.push({ name, since: '', severity: '' });
    }
  }

  const given = (raw.vitals ?? {}) as Record<string, unknown>;
  const vitals: Vitals = {};
  // Anything sent that is not a number becomes NaN, which is refused, not ignored.
  for (const key of VITAL_KEYS) if (given[key] !== undefined && given[key] !== null) vitals[key] = typeof given[key] === 'number' ? (given[key] as number) : NaN;

  const pregnant = typeof raw.pregnant === 'boolean' && canBePregnant(sex, ageMonths) ? raw.pregnant : null;

  return {
    sex,
    ageMonths,
    smoker: raw.is_smoker === true,
    pregnant,
    conditions: texts(raw.chronic_conditions ?? raw.conditions, 30),
    allergies: texts(raw.allergies, 20),
    medicines: texts(raw.medicines, 40),
    symptoms,
    answers: currentAnswers((raw.answers ?? {}) as Record<string, unknown>, symptoms, { sex, ageMonths, pregnant }),
    vitals,
  };
}

/** The model's JSON in the page's shape, or null when it is not a usable assessment. */
type AiResult = Omit<IntakeResult, 'safety' | 'complete' | 'for_doctor'>;

function toResult(answer: string, locale: Locale): AiResult | null {
  const json = answer.match(/\{[\s\S]*\}/);
  if (!json) return null;
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(json[0]) as Record<string, unknown>;
  } catch {
    return null;
  }
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const list = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);
  const causes = (Array.isArray(raw.possible_causes) ? raw.possible_causes : []) as (Record<string, unknown> | null)[];
  const urgency = str(raw.urgency);
  const summary = str(raw.summary_ar);
  // Never guess an urgency: no level or no summary means no result.
  if (!Object.hasOwn(URGENCY, urgency) || !summary) return null;
  const level = urgency as keyof typeof URGENCY;
  return {
    urgency_level: level,
    urgency_label_ar: URGENCY[level][locale],
    specialty_name_ar: str(raw.specialty_ar) || '—',
    risk_factors: list(raw.risk_factors),
    summary_ar: summary,
    why: str(raw.why_urgency),
    now_steps: list(raw.do_now),
    next_steps: list(raw.suggested_next_steps),
    possible_causes: causes
      .map((c) => ({
        name: str(c?.name),
        kind: c?.kind === 'rule_out' ? ('rule_out' as const) : ('likely' as const),
        points_to: list(c?.points_to),
        points_against: list(c?.points_against),
        confirm: list(c?.confirm),
      }))
      // A cause nothing points to is a guess.
      .filter((c) => c.name && c.points_to.length > 0)
      .slice(0, 4),
    red_flags: list(raw.red_flags).map((flag) => ({ flag, explanation: '' })),
  };
}

/** Diagnoses are the doctor's: an assistant gets the urgency, the signs and what to do now. */
const forAssistant = (r: IntakeResult): IntakeResult => ({ ...r, for_doctor: false, summary_ar: r.complete ? '' : r.summary_ar, next_steps: [], possible_causes: [] });

const QUICK_INTAKE_SYSTEM_PROMPT = `أنت نظام فرز طبي متخصص. سيعطيك الطبيب معلومات مريضه مباشرة.
مهمتك: تحليل هذه المعلومات وإعطاء تقييم طبي منظم في رد واحد.

لا تطرح أسئلة. حلل ما هو موجود وأعط نتيجة واضحة.
خد في الاعتبار العلامات الحيوية والحمل والحساسية والأدوية الحالية لو مكتوبة.
القيم المكتوب عنها "لم تُقَس" غير معروفة: لا تفترض أنها طبيعية، ولو قياسها مهم للحالة اذكره في الخطوات المقترحة.
في "أسئلة المتابعة": "غير موجود" يعني المريض نفاه، فلا تذكره كعرض. "لم يُسأل عنه" غير معروف، ولو مهم اقترح السؤال عنه في الخطوات المقترحة.
لو فيه "فحوصات أمان" في البيانات، درجة الإلحاح لا تقل عن المستوى المذكور فيها.

الأسباب المحتملة (possible_causes) للطبيب فقط: من 2 إلى 4 أسباب، مرتبة بالأهم.
- "likely" للأقرب للبيانات، و"rule_out" لسبب خطير لازم يُستبعد حتى لو أقل احتمالًا. السبب غير الخطير لا يكون "rule_out" أبدًا. لا تكرر نفس المرض باسمين.
- points_to و points_against من البيانات المكتوبة فقط. لا تذكر علامة لم تُكتب، ولا تكتب في points_against شيئًا لمجرد أنه لم يُذكر أو لم يُقَس. اتركها فارغة لو مفيش.
- confirm: سؤال أو فحص أو تحليل يؤكد السبب أو يستبعده.
- كل قائمة 3 عناصر قصيرة بحد أقصى.
- لو البيانات لا تكفي لأسباب معقولة، اترك القائمة فارغة.
لا تذكر اسم أي تشخيص أو مرض محتمل في why_urgency أو do_now أو red_flags أو risk_factors، لأن المساعد يقرأها.
do_now: خطوات يقدر المساعد يعملها قبل دخول الطبيب، مثل القياس أو السؤال أو إراحة المريض أو إبلاغ الطبيب. ممنوع فيها أي دواء أو أكسجين أو إجراء علاجي. 4 خطوات قصيرة بحد أقصى، و suggested_next_steps 5 بحد أقصى.

أعط النتيجة بتنسيق JSON فقط بدون أي نص إضافي:
{
  "urgency": "emergency|urgent|routine",
  "why_urgency": "سبب درجة الإلحاح في جملة أو جملتين، بالعلامات والأرقام المكتوبة",
  "specialty_ar": "اسم التخصص بالعربي",
  "risk_factors": ["عامل خطورة 1", "عامل خطورة 2"],
  "summary_ar": "ملخص الحالة للطبيب في 2-3 جمل",
  "do_now": ["خطوة للمساعد 1", "خطوة للمساعد 2"],
  "possible_causes": [{"name": "اسم السبب", "kind": "likely|rule_out", "points_to": ["..."], "points_against": ["..."], "confirm": ["..."]}],
  "suggested_next_steps": ["خطوة 1", "خطوة 2"],
  "red_flags": ["أي علامات خطيرة إن وجدت — اتركها فارغة لو مفيش"]
}`;

// A full translation, not "answer in English" added to the Arabic prompt: with
// Arabic instructions and Arabic patient data the model still wrote some values
// (why_urgency above all) in Arabic. The JSON field names stay the same.
const QUICK_INTAKE_SYSTEM_PROMPT_EN = `You are a specialised medical triage system. A doctor gives you their patient's details directly.
Your task: analyse the information and return one structured clinical assessment in a single reply.

Do not ask questions. Analyse what is there and give a clear result.
Write every text value in the JSON in English, even where the doctor's own notes are in Arabic. Keep the field names and the values of urgency and kind exactly as shown.
Take vital signs, pregnancy, allergies and current medicines into account when they are given.
Values listed as "Not measured" are unknown: do not assume they are normal, and if measuring one matters for this case, say so in the suggested next steps.
Under "Follow-up questions": "Absent" means the patient denied it, so do not list it as a symptom. "Not asked" is unknown; if it matters, suggest asking it in the suggested next steps.
If the data has "Safety checks", the urgency must not be lower than the level stated there.

Possible causes (possible_causes) are for the doctor only: 2 to 4 causes, most important first.
- "likely" for what fits the data best, and "rule_out" for a dangerous cause that must be excluded even if less likely. A cause that is not dangerous is never "rule_out". Do not repeat one disease under two names.
- points_to and points_against come only from the data given. Do not mention a sign that was not written, and do not put something in points_against merely because it was not mentioned or not measured. Leave them empty if there is nothing.
- confirm: a question, examination or test that confirms the cause or excludes it.
- At most 3 short items in each list.
- If the data is not enough for reasonable causes, leave the list empty.
Do not name any diagnosis or possible disease in why_urgency, do_now, red_flags or risk_factors, because the assistant reads them.
do_now: steps the assistant can take before the doctor sees the patient, such as measuring, asking, resting the patient or telling the doctor. No medicine, oxygen or treatment procedure in it. At most 4 short steps, and at most 5 in suggested_next_steps.

Return JSON only, with no other text:
{
  "urgency": "emergency|urgent|routine",
  "why_urgency": "why this urgency, in one or two sentences, from the signs and numbers given",
  "specialty_ar": "the specialty name, in English",
  "risk_factors": ["risk factor 1", "risk factor 2"],
  "summary_ar": "case summary for the doctor in 2-3 sentences, in English",
  "do_now": ["step for the assistant 1", "step for the assistant 2"],
  "possible_causes": [{"name": "name of the cause", "kind": "likely|rule_out", "points_to": ["..."], "points_against": ["..."], "confirm": ["..."]}],
  "suggested_next_steps": ["step 1", "step 2"],
  "red_flags": ["any danger signs present — leave empty if none"]
}`;

const SEVERITY = {
  mild: { ar: 'خفيف', en: 'mild' },
  moderate: { ar: 'متوسط', en: 'moderate' },
  severe: { ar: 'شديد', en: 'severe' },
} as const;

/** The headings and fixed words of the patient description, per language. */
const D = {
  patient: { ar: 'بيانات المريض:', en: 'Patient details:' },
  sex: { ar: 'الجنس', en: 'Sex' },
  male: { ar: 'ذكر', en: 'male' },
  female: { ar: 'أنثى', en: 'female' },
  age: { ar: 'العمر', en: 'Age' },
  pregnant: { ar: 'حامل', en: 'Pregnant' },
  notAskedHer: { ar: 'لم تُسأل', en: 'not asked' },
  yes: { ar: 'نعم', en: 'yes' },
  no: { ar: 'لا', en: 'no' },
  smoking: { ar: 'التدخين', en: 'Smoking' },
  smoker: { ar: 'مدخن', en: 'smoker' },
  nonSmoker: { ar: 'غير مدخن', en: 'non-smoker' },
  conditions: { ar: 'أمراض مزمنة', en: 'Chronic conditions' },
  allergies: { ar: 'حساسية', en: 'Allergies' },
  medicines: { ar: 'أدوية حالية', en: 'Current medicines' },
  none: { ar: 'لم يُذكر', en: 'none mentioned' },
  vitals: { ar: 'العلامات الحيوية:', en: 'Vital signs:' },
  notMeasured: { ar: 'لم تُقَس', en: 'Not measured' },
  symptoms: { ar: 'الأعراض التي يشكو منها:', en: 'Presenting symptoms:' },
  followUps: { ar: 'أسئلة المتابعة:', en: 'Follow-up questions:' },
  present: { ar: 'موجود', en: 'Present' },
  absent: { ar: 'غير موجود', en: 'Absent' },
  notAsked: { ar: 'لم يُسأل عنه', en: 'Not asked' },
  safety: { ar: 'فحوصات أمان (أقل درجة إلحاح مسموحة: ', en: 'Safety checks (lowest urgency allowed: ' },
} as const;

function describe(p: Patient, findings: Finding[], lang: Locale): string {
  const sep = lang === 'ar' ? '، ' : ', ';
  const conditions = p.conditions.map((c) => (Object.hasOwn(CONDITIONS, c) ? CONDITIONS[c as ConditionKey][lang] : c));
  const measured = VITAL_KEYS.filter((k) => p.vitals[k] !== undefined).map((k) => `- ${VITALS[k][lang]}: ${p.vitals[k]} ${VITALS[k].unit}`);
  const missing = VITAL_KEYS.filter((k) => p.vitals[k] === undefined).map((k) => VITALS[k][lang]);
  const floor = floorOf(findings);
  const asked = questionsFor(p.symptoms, p).flat();
  const answered = (a: boolean | undefined) => asked.filter((k) => p.answers[k] === a).map((k) => QUESTIONS[k][lang]);
  const line = (title: string, list: string[]) => (list.length ? [`- ${title}: ${list.join(sep)}`] : []);
  const followUps = [...line(D.present[lang], answered(true)), ...line(D.absent[lang], answered(false)), ...line(D.notAsked[lang], answered(undefined))];
  return [
    D.patient[lang],
    `- ${D.sex[lang]}: ${p.sex === 'male' ? D.male[lang] : D.female[lang]}`,
    `- ${D.age[lang]}: ${ageText(p.ageMonths, lang)}`,
    ...(canBePregnant(p.sex, p.ageMonths) ? [`- ${D.pregnant[lang]}: ${p.pregnant === null ? D.notAskedHer[lang] : p.pregnant ? D.yes[lang] : D.no[lang]}`] : []),
    `- ${D.smoking[lang]}: ${p.smoker ? D.smoker[lang] : D.nonSmoker[lang]}`,
    `- ${D.conditions[lang]}: ${conditions.join(sep) || D.none[lang]}`,
    `- ${D.allergies[lang]}: ${p.allergies.join(sep) || D.none[lang]}`,
    `- ${D.medicines[lang]}: ${p.medicines.join(sep) || D.none[lang]}`,
    '',
    D.vitals[lang],
    ...measured,
    ...(missing.length ? [`- ${D.notMeasured[lang]}: ${missing.join(sep)}`] : []),
    '',
    D.symptoms[lang],
    ...p.symptoms.map((s) => `- ${[s.name, s.since, s.severity && SEVERITY[s.severity][lang]].filter(Boolean).join(sep)}`),
    ...(followUps.length ? ['', D.followUps[lang], ...followUps] : []),
    ...(findings.length ? ['', `${D.safety[lang]}${floor}):`, ...findings.map((f) => `- ${findingText(f, lang)}`)] : []),
  ].join('\n');
}

/** POST /api/doctor/quick-intake — single-pass triage analysis */
export async function POST(request: NextRequest) {
  const raw = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const locale: Locale = raw.locale === 'en' ? 'en' : 'ar';
  const fail = (key: keyof typeof T, status: number) => NextResponse.json({ error: T[key][locale] }, { status });

  // The doctor or one of their assistants (a walk-in's intake is front-desk work).
  const workspace = await authenticateDoctorWorkspace(request);
  if (!workspace) return fail('unauthorized', 401);

  const patient = readPatient(raw);
  if (patient.sex !== 'male' && patient.sex !== 'female') return fail('sex', 400);
  if (!patient.symptoms.some((s) => s.name.length >= 2)) return fail('symptoms', 400);
  // 0 is a newborn.
  if (!Number.isFinite(patient.ageMonths) || patient.ageMonths < 0 || patient.ageMonths > 150 * 12) return fail('age', 400);
  const problem = vitalsProblem(patient.vitals, locale);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  // Fixed checks first: they do not need the AI and it cannot lower them.
  // A specific condition from a specialty list counts as the fixed one it implies (heart failure is heart disease).
  const findings = safetyFindings({ ...patient, conditions: withImpliedConditions(patient.conditions) });
  const floor = floorOf(findings);
  const safety = findings.map((f) => ({ level: f.level, text: findingText(f, locale) }));

  // A doctor previewing the assistant's view gets exactly what the assistant gets.
  const doctor = workspace.actor.role === 'doctor' && raw.as_assistant !== true;
  // `sealed` is the full result, unreadable to the page, for saving it later.
  const send = (r: IntakeResult) =>
    NextResponse.json({
      ...(doctor ? r : forAssistant(r)),
      sealed: workspace.doctor_id ? seal({ doctor_id: workspace.doctor_id, patient, result: { ...r } }) : null,
    });

  /** No AI answer: still show what the fixed checks found, clearly marked. */
  const withoutAi = (key: 'config' | 'failed', status: number) => {
    if (floor === 'routine') return fail(key, status);
    const partial: IntakeResult = {
      urgency_level: floor,
      urgency_label_ar: URGENCY[floor][locale],
      specialty_name_ar: '',
      risk_factors: [],
      summary_ar: T.partial[locale],
      why: '',
      now_steps: [],
      next_steps: [],
      possible_causes: [],
      red_flags: [],
      safety,
      for_doctor: true,
      complete: false,
    };
    return send(partial);
  };

  const anthropicKey = process.env['ANTHROPIC_API_KEY'];
  if (!anthropicKey) {
    console.error('[quick-intake] ANTHROPIC_API_KEY is not set');
    return withoutAi('config', 500);
  }

  try {
    const message = await new Anthropic({ apiKey: anthropicKey }).messages.create({
      model: CLAUDE_MODEL,
      // The model thinks before it answers, and that counts here too.
      max_tokens: 8000,
      system: locale === 'en' ? QUICK_INTAKE_SYSTEM_PROMPT_EN : QUICK_INTAKE_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: describe(patient, findings, locale) }],
    });

    // The answer is not always the first block: a thinking block can precede it.
    const answer = message.content.find((b) => b.type === 'text');
    const result = toResult(answer?.type === 'text' ? answer.text : '', locale);
    if (!result) {
      console.error('[quick-intake] no usable assessment, stop_reason:', message.stop_reason);
      return withoutAi('failed', 502);
    }
    const level = higher(result.urgency_level, floor);
    // The AI's reason explains its own level, not one the checks raised.
    const why =
      level === result.urgency_level
        ? result.why
        : `${T.raised[locale]} ${findings.filter((f) => f.level === level).map((f) => findingText(f, locale)).join(locale === 'ar' ? '، ' : ', ')}`;
    return send({ ...result, urgency_level: level, urgency_label_ar: URGENCY[level][locale], why, safety, for_doctor: true, complete: true });
  } catch (err) {
    console.error('[quick-intake] failed:', err instanceof Error ? err.message : err);
    return withoutAi('failed', 500);
  }
}
