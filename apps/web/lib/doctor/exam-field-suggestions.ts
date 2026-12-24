/**
 * Suggested exam fields per specialty: a starting point a doctor can add to
 * their own exam fields with one tap, then rename, reorder or archive.
 *
 * Nothing here is added on its own. The specialty names are the ones the
 * registration form and the quick assessment lists use
 * (lib/doctor/quick-assessment/specialty.ts).
 *
 * The choice of fields is editorial: common measurements and findings of each
 * specialty's routine exam, written from general clinical references. It has
 * not been reviewed by a clinician of each specialty and should be before
 * doctors rely on it.
 */
import type { ExamFieldType } from './exam-fields';

type Lang = 'ar' | 'en';

export interface SuggestedField {
  ar: string;
  en: string;
  type: ExamFieldType;
  /** For numbers; the same in both languages. */
  unit?: string;
  /** For choice lists. */
  options?: { ar: string[]; en: string[] };
}

const num = (ar: string, en: string, unit?: string): SuggestedField => ({ ar, en, type: 'number', ...(unit ? { unit } : {}) });
const text = (ar: string, en: string): SuggestedField => ({ ar, en, type: 'text' });
const long = (ar: string, en: string): SuggestedField => ({ ar, en, type: 'long_text' });
const yesNo = (ar: string, en: string): SuggestedField => ({ ar, en, type: 'boolean' });
const file = (ar: string, en: string): SuggestedField => ({ ar, en, type: 'file' });
const pick = (ar: string, en: string, optionsAr: string[], optionsEn: string[]): SuggestedField => ({
  ar,
  en,
  type: 'select',
  options: { ar: optionsAr, en: optionsEn },
});

// Reused across specialties.
const BP = text('ضغط الدم', 'Blood pressure');
const PULSE = num('النبض', 'Pulse', 'bpm');
const TEMP = num('درجة الحرارة', 'Temperature', '°C');
const WEIGHT = num('الوزن', 'Weight', 'kg');
const HEIGHT = num('الطول', 'Height', 'cm');
const SPO2 = num('تشبع الأكسجين', 'Oxygen saturation', '%');
const SUGAR = num('سكر عشوائي', 'Random blood glucose', 'mg/dL');
const PAIN = num('درجة الألم (٠–١٠)', 'Pain score (0–10)');
const SIDE = (ar: string, en: string) => pick(ar, en, ['يمين', 'شمال', 'الاتنين'], ['Right', 'Left', 'Both']);

/** Vital signs, offered to every doctor. */
export const GENERAL_FIELDS: SuggestedField[] = [BP, PULSE, TEMP, WEIGHT, HEIGHT, SPO2];

export const SPECIALTY_FIELDS: { specialty_ar: string; specialty_en: string; fields: SuggestedField[] }[] = [
  {
    specialty_ar: 'طب الأسرة',
    specialty_en: 'Family medicine',
    fields: [BP, PULSE, TEMP, WEIGHT, HEIGHT, SUGAR, num('محيط الوسط', 'Waist circumference', 'cm')],
  },
  {
    specialty_ar: 'باطنة',
    specialty_en: 'Internal medicine',
    fields: [BP, PULSE, TEMP, WEIGHT, SPO2, SUGAR, yesNo('تورم بالساقين', 'Leg swelling'), long('فحص البطن', 'Abdominal exam')],
  },
  {
    specialty_ar: 'قلب وأوعية دموية',
    specialty_en: 'Cardiology',
    fields: [
      BP,
      PULSE,
      SPO2,
      WEIGHT,
      pick('انتظام النبض', 'Heart rhythm', ['منتظم', 'غير منتظم'], ['Regular', 'Irregular']),
      pick('درجة النهجان (NYHA)', 'NYHA class', ['I', 'II', 'III', 'IV'], ['I', 'II', 'III', 'IV']),
      yesNo('تورم بالساقين', 'Leg swelling'),
      num('كفاءة عضلة القلب (EF)', 'Ejection fraction', '%'),
      file('رسم القلب', 'ECG'),
    ],
  },
  {
    specialty_ar: 'مخ وأعصاب',
    specialty_en: 'Neurology',
    fields: [
      BP,
      num('مقياس جلاسكو (GCS)', 'Glasgow Coma Scale'),
      text('قوة العضلات', 'Muscle power'),
      text('المنعكسات', 'Reflexes'),
      pick('الإحساس', 'Sensation', ['سليم', 'ناقص', 'مفقود'], ['Normal', 'Reduced', 'Absent']),
      text('المشي والاتزان', 'Gait and balance'),
      text('معدل النوبات أو الصداع', 'Seizure or headache frequency'),
      file('أشعة المخ', 'Brain imaging'),
    ],
  },
  {
    specialty_ar: 'عظام',
    specialty_en: 'Orthopaedics',
    fields: [
      text('المفصل أو المكان المصاب', 'Joint or site affected'),
      SIDE('الجهة', 'Side'),
      PAIN,
      text('مدى الحركة', 'Range of motion'),
      yesNo('تورم', 'Swelling'),
      yesNo('ألم عند الضغط', 'Tenderness'),
      pick('تحميل الوزن', 'Weight bearing', ['كامل', 'جزئي', 'لا يحمل'], ['Full', 'Partial', 'None']),
      file('الأشعة', 'X-ray'),
    ],
  },
  {
    specialty_ar: 'جلدية',
    specialty_en: 'Dermatology',
    fields: [
      text('مكان الإصابة', 'Site of the lesion'),
      text('شكل الإصابة', 'Lesion type'),
      text('الحجم', 'Size'),
      text('المدة', 'Duration'),
      yesNo('حكة', 'Itching'),
      pick('الانتشار', 'Distribution', ['موضعي', 'منتشر'], ['Localised', 'Widespread']),
      file('صورة الإصابة', 'Photo of the lesion'),
    ],
  },
  {
    specialty_ar: 'أنف وأذن وحنجرة',
    specialty_en: 'ENT',
    fields: [
      SIDE('الأذن المصابة', 'Ear affected'),
      text('فحص الأذن وطبلة الأذن', 'Ear and eardrum exam'),
      text('فحص الأنف', 'Nasal exam'),
      text('فحص الحلق واللوزتين', 'Throat and tonsils'),
      pick('السمع', 'Hearing', ['طبيعي', 'ضعف بسيط', 'ضعف شديد'], ['Normal', 'Mild loss', 'Severe loss']),
      yesNo('غدد ليمفاوية بالرقبة', 'Neck lymph nodes'),
      file('مقياس السمع', 'Audiogram'),
    ],
  },
  {
    specialty_ar: 'عيون',
    specialty_en: 'Ophthalmology',
    fields: [
      text('حدة الإبصار — العين اليمنى', 'Visual acuity — right eye'),
      text('حدة الإبصار — العين اليسرى', 'Visual acuity — left eye'),
      num('ضغط العين — اليمنى', 'Eye pressure — right', 'mmHg'),
      num('ضغط العين — اليسرى', 'Eye pressure — left', 'mmHg'),
      text('مقاس النظارة', 'Refraction'),
      text('فحص قاع العين', 'Fundus exam'),
      file('صورة أو أشعة العين', 'Eye image or scan'),
    ],
  },
  {
    specialty_ar: 'مسالك بولية',
    specialty_en: 'Urology',
    fields: [
      BP,
      text('عدد مرات التبول بالليل', 'Night-time urination'),
      yesNo('حرقان في البول', 'Burning on urination'),
      yesNo('دم في البول', 'Blood in urine'),
      text('تحليل البول', 'Urine dipstick'),
      num('PSA', 'PSA', 'ng/mL'),
      text('حجم البروستاتا', 'Prostate size'),
      file('السونار', 'Ultrasound'),
    ],
  },
  {
    specialty_ar: 'جهاز هضمي',
    specialty_en: 'Gastroenterology',
    fields: [
      WEIGHT,
      long('فحص البطن', 'Abdominal exam'),
      text('مكان الألم', 'Site of pain'),
      text('عدد مرات التبرز في اليوم', 'Bowel movements per day'),
      yesNo('دم في البراز', 'Blood in stool'),
      yesNo('اصفرار', 'Jaundice'),
      file('المنظار أو السونار', 'Endoscopy or ultrasound'),
    ],
  },
  {
    specialty_ar: 'صدر',
    specialty_en: 'Chest',
    fields: [
      SPO2,
      num('معدل التنفس', 'Respiratory rate', '/min'),
      TEMP,
      num('أقصى تدفق للزفير', 'Peak flow', 'L/min'),
      text('سماع الصدر', 'Chest auscultation'),
      pick('التدخين', 'Smoking', ['غير مدخن', 'مدخن', 'مدخن سابق'], ['Never', 'Current', 'Former']),
      file('أشعة الصدر', 'Chest X-ray'),
    ],
  },
  {
    specialty_ar: 'أطفال',
    specialty_en: 'Paediatrics',
    fields: [
      WEIGHT,
      HEIGHT,
      num('محيط الرأس', 'Head circumference', 'cm'),
      TEMP,
      pick('التطعيمات', 'Vaccinations', ['كاملة', 'ناقصة', 'غير معروف'], ['Up to date', 'Incomplete', 'Unknown']),
      pick('الرضاعة', 'Feeding', ['طبيعية', 'صناعية', 'مختلطة', 'أكل عادي'], ['Breast', 'Formula', 'Mixed', 'Solid food']),
      text('التطور والنمو', 'Development'),
    ],
  },
  {
    specialty_ar: 'نساء وتوليد',
    specialty_en: 'Obstetrics & gynaecology',
    fields: [
      BP,
      WEIGHT,
      text('تاريخ آخر دورة', 'Last menstrual period'),
      num('عمر الحمل', 'Gestational age', 'weeks'),
      text('عدد مرات الحمل والولادة', 'Gravida / para'),
      num('نبض الجنين', 'Fetal heart rate', 'bpm'),
      num('ارتفاع قاع الرحم', 'Fundal height', 'cm'),
      text('زلال البول', 'Urine protein'),
      file('السونار', 'Ultrasound'),
    ],
  },
  {
    specialty_ar: 'نفسية',
    specialty_en: 'Psychiatry',
    fields: [
      text('المزاج', 'Mood'),
      text('النوم', 'Sleep'),
      text('الشهية', 'Appetite'),
      yesNo('أفكار إيذاء النفس', 'Thoughts of self-harm'),
      num('PHQ-9', 'PHQ-9 score'),
      num('GAD-7', 'GAD-7 score'),
      pick('الالتزام بالعلاج', 'Taking medication', ['منتظم', 'غير منتظم', 'متوقف'], ['Regular', 'Irregular', 'Stopped']),
    ],
  },
  {
    specialty_ar: 'جراحة عامة',
    specialty_en: 'General surgery',
    fields: [
      BP,
      PULSE,
      TEMP,
      long('فحص البطن', 'Abdominal exam'),
      text('مكان الورم أو الفتق', 'Site of lump or hernia'),
      text('الحجم', 'Size'),
      pick('حالة الجرح', 'Wound', ['نظيف', 'ملتهب', 'به إفرازات'], ['Clean', 'Inflamed', 'Discharging']),
      file('السونار أو الأشعة', 'Ultrasound or imaging'),
    ],
  },
  {
    specialty_ar: 'طوارئ',
    specialty_en: 'Emergency medicine',
    fields: [
      BP,
      PULSE,
      num('معدل التنفس', 'Respiratory rate', '/min'),
      SPO2,
      TEMP,
      num('مقياس جلاسكو (GCS)', 'Glasgow Coma Scale'),
      PAIN,
      SUGAR,
    ],
  },
  {
    specialty_ar: 'أورام',
    specialty_en: 'Oncology',
    fields: [
      WEIGHT,
      num('الحالة العامة (ECOG)', 'ECOG performance status'),
      text('التشخيص والمرحلة', 'Diagnosis and stage'),
      text('رقم دورة العلاج', 'Treatment cycle'),
      PAIN,
      long('الأعراض الجانبية', 'Side effects'),
      file('التحاليل أو الأشعة', 'Labs or imaging'),
    ],
  },
  {
    specialty_ar: 'غدد صماء',
    specialty_en: 'Endocrinology',
    fields: [
      WEIGHT,
      HEIGHT,
      BP,
      num('محيط الوسط', 'Waist circumference', 'cm'),
      num('سكر صائم', 'Fasting blood glucose', 'mg/dL'),
      num('السكر التراكمي', 'HbA1c', '%'),
      yesNo('نوبات هبوط سكر', 'Low-sugar episodes'),
      text('فحص القدم', 'Foot exam'),
      text('فحص الغدة الدرقية', 'Thyroid exam'),
    ],
  },
  {
    specialty_ar: 'أسنان',
    specialty_en: 'Dentistry',
    fields: [
      text('رقم السن', 'Tooth number'),
      PAIN,
      text('الإجراء', 'Procedure'),
      pick('حالة اللثة', 'Gums', ['سليمة', 'التهاب بسيط', 'التهاب شديد'], ['Healthy', 'Mild inflammation', 'Severe inflammation']),
      yesNo('حساسية من البنج', 'Allergy to anaesthetic'),
      pick('نظافة الفم', 'Oral hygiene', ['جيدة', 'متوسطة', 'ضعيفة'], ['Good', 'Fair', 'Poor']),
      file('أشعة الأسنان', 'Dental X-ray'),
    ],
  },
  {
    specialty_ar: 'علاج طبيعي',
    specialty_en: 'Physiotherapy',
    fields: [
      text('المكان المصاب', 'Area treated'),
      PAIN,
      text('مدى الحركة', 'Range of motion'),
      text('قوة العضلات', 'Muscle strength'),
      num('رقم الجلسة', 'Session number'),
      text('التمارين المطلوبة', 'Exercises given'),
      text('الوسيلة المستخدمة', 'Modality used'),
    ],
  },
];

/** The suggestions for a doctor's specialty, or null when there are none. */
export function suggestionsFor(specialtyAr: string | null | undefined): (typeof SPECIALTY_FIELDS)[number] | null {
  const name = specialtyAr?.trim();
  return (name && SPECIALTY_FIELDS.find((s) => s.specialty_ar === name)) || null;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The suggestions the doctor does not have yet, under either language's name. */
export function notYetAdded(fields: SuggestedField[], existingLabels: string[]): SuggestedField[] {
  return fields.filter((f) => !existingLabels.some((l) => same(l, f.ar) || same(l, f.en)));
}

/** What POST /api/doctor/exam-fields takes for a suggestion, in the page's language. */
export function suggestionBody(field: SuggestedField, lang: Lang) {
  return {
    label: field[lang],
    field_type: field.type,
    ...(field.options ? { options: field.options[lang] } : {}),
    ...(field.unit ? { unit: field.unit } : {}),
    is_required: false,
  };
}
