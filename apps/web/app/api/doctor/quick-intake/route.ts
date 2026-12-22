import { NextRequest, NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { CLAUDE_MODEL } from '@triaji/shared/constants';
import { authenticateDoctorWorkspace } from '@/lib/auth/doctor-account';

export const dynamic = 'force-dynamic';

interface QuickIntakeBody {
  sex: 'male' | 'female';
  age: number;
  is_smoker: boolean;
  conditions: string[];
  symptoms_text: string;
}

type Locale = 'ar' | 'en';

const URGENCY = {
  emergency: { ar: 'طوارئ', en: 'Emergency' },
  urgent: { ar: 'عاجل', en: 'Urgent' },
  routine: { ar: 'عادي', en: 'Routine' },
} as const;

/** What the intake page shows. */
interface IntakeResult {
  urgency_level: keyof typeof URGENCY;
  urgency_label_ar: string;
  specialty_name_ar: string;
  risk_factors: string[];
  summary_ar: string;
  next_steps: string[];
  red_flags: { flag: string; explanation: string }[];
}

const T = {
  unauthorized: { ar: 'غير مصرح', en: 'Not signed in' },
  sex: { ar: 'اختار نوع المريض', en: "Choose the patient's sex" },
  symptoms: { ar: 'يرجى كتابة وصف الأعراض (5 حروف على الأقل)', en: 'Describe the symptoms (at least 5 characters)' },
  age: { ar: 'يرجى إدخال عمر صحيح', en: 'Enter a valid age' },
  config: { ar: 'خطأ في إعدادات الخادم', en: 'The assessment is not set up on the server' },
  failed: { ar: 'حدث خطأ أثناء التحليل. يرجى المحاولة مرة أخرى.', en: 'The assessment failed. Please try again.' },
} as const;

const ENGLISH_OUTPUT = '\n\nاكتب كل القيم النصية داخل JSON باللغة الإنجليزية (بما فيها اسم التخصص في specialty_ar)، مع الإبقاء على أسماء الحقول وقيم urgency كما هي.';

/** The page's field names; `sex` and `conditions` are the older ones. */
function readBody(raw: Record<string, unknown>): QuickIntakeBody {
  const conditions = raw.chronic_conditions ?? raw.conditions;
  return {
    sex: (raw.biological_sex ?? raw.sex) as QuickIntakeBody['sex'],
    age: typeof raw.age === 'number' ? raw.age : NaN,
    is_smoker: raw.is_smoker === true,
    conditions: Array.isArray(conditions) ? conditions.filter((c): c is string => typeof c === 'string') : [],
    symptoms_text: typeof raw.symptoms_text === 'string' ? raw.symptoms_text.trim() : '',
  };
}

/** The model's JSON in the page's shape, or null when it is not a usable assessment. */
function toResult(text: string, locale: Locale): IntakeResult | null {
  const json = text.match(/\{[\s\S]*\}/);
  if (!json) return null;
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(json[0]) as Record<string, unknown>;
  } catch {
    return null;
  }
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const list = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);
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
    next_steps: list(raw.suggested_next_steps),
    red_flags: list(raw.red_flags).map((flag) => ({ flag, explanation: '' })),
  };
}

const QUICK_INTAKE_SYSTEM_PROMPT = `أنت نظام فرز طبي متخصص. سيعطيك الطبيب معلومات مريضه مباشرة.
مهمتك: تحليل هذه المعلومات وإعطاء تقييم طبي منظم في رد واحد.

لا تطرح أسئلة. حلل ما هو موجود وأعط نتيجة واضحة.

أعط النتيجة بتنسيق JSON فقط بدون أي نص إضافي:
{
  "urgency": "emergency|urgent|routine",
  "specialty_ar": "اسم التخصص بالعربي",
  "risk_factors": ["عامل خطورة 1", "عامل خطورة 2"],
  "summary_ar": "ملخص الحالة للطبيب في 2-3 جمل",
  "suggested_next_steps": ["خطوة 1", "خطوة 2"],
  "red_flags": ["أي علامات خطيرة إن وجدت — اتركها فارغة لو مفيش"]
}`;

function buildPatientDescription(body: QuickIntakeBody): string {
  const sexAr = body.sex === 'male' ? 'ذكر' : 'أنثى';
  const smokerAr = body.is_smoker ? 'مدخن' : 'غير مدخن';

  const conditionsMap: Record<string, string> = {
    hypertension: 'ضغط دم',
    blood_pressure: 'ضغط دم',
    diabetes: 'سكري',
    heart_disease: 'أمراض قلب',
    heart: 'أمراض قلب',
  };

  const conditionsAr = body.conditions.length > 0
    ? body.conditions.map((c) => conditionsMap[c] ?? c).join('، ')
    : 'لا يوجد أمراض مزمنة';

  return `بيانات المريض:
- الجنس: ${sexAr}
- العمر: ${body.age} سنة
- التدخين: ${smokerAr}
- أمراض مزمنة: ${conditionsAr}

الأعراض التي يشكو منها:
${body.symptoms_text}`;
}

/** POST /api/doctor/quick-intake — single-pass triage analysis */
export async function POST(request: NextRequest) {
  const raw = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const locale: Locale = raw.locale === 'en' ? 'en' : 'ar';
  const fail = (key: keyof typeof T, status: number) => NextResponse.json({ error: T[key][locale] }, { status });

  // The doctor or one of their assistants (a walk-in's intake is front-desk work).
  const workspace = await authenticateDoctorWorkspace(request);
  if (!workspace) return fail('unauthorized', 401);

  const body = readBody(raw);
  if (body.sex !== 'male' && body.sex !== 'female') return fail('sex', 400);
  if (body.symptoms_text.length < 5) return fail('symptoms', 400);
  // 0 is a baby under one year.
  if (!Number.isFinite(body.age) || body.age < 0 || body.age > 150) return fail('age', 400);

  const anthropicKey = process.env['ANTHROPIC_API_KEY'];
  if (!anthropicKey) {
    console.error('[quick-intake] ANTHROPIC_API_KEY is not set');
    return fail('config', 500);
  }

  try {
    const message = await new Anthropic({ apiKey: anthropicKey }).messages.create({
      model: CLAUDE_MODEL,
      // The model thinks before it answers, and that counts here too.
      max_tokens: 8000,
      system: QUICK_INTAKE_SYSTEM_PROMPT + (locale === 'en' ? ENGLISH_OUTPUT : ''),
      messages: [{ role: 'user', content: buildPatientDescription(body) }],
    });

    // The answer is not always the first block: a thinking block can precede it.
    const text = message.content.find((b) => b.type === 'text');
    const result = toResult(text?.type === 'text' ? text.text : '', locale);
    if (!result) {
      console.error('[quick-intake] no usable assessment, stop_reason:', message.stop_reason);
      return fail('failed', 502);
    }
    return NextResponse.json(result);
  } catch (err) {
    console.error('[quick-intake] failed:', err instanceof Error ? err.message : err);
    return fail('failed', 500);
  }
}
