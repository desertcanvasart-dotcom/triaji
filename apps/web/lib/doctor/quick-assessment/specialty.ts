import { normalise } from '@/lib/doctor/choices/lists';
import { CONDITIONS, type ConditionKey, type Lang, type Symptom } from './input';

/**
 * Ready-made lists for the quick assessment, per specialty: the background
 * conditions that matter in that specialty's history, and the symptoms its
 * clinic sees most. The page shows the signed-in doctor's own lists.
 *
 * Source of the names: section and chapter headings of the MSD Manual
 * Professional Edition (msdmanuals.com/professional) and, where MSD has no
 * symptom chapter (psychiatry, oncology, parts of urology), the NHS conditions
 * pages (nhs.uk). The selection within each specialty is editorial — it is not
 * ranked by prevalence and uses no Egypt-specific epidemiology. Items marked
 * `// added` were not taken from those headings: they are common clinical
 * history items added by hand (and the endocrinology and physiotherapy lists
 * are composed from the other sections). Have a clinician review before
 * relying on a list as complete.
 *
 * A ticked item is sent as its name in the page's language, like a condition
 * or symptom the doctor typed — except the few that are one of the fixed
 * CONDITIONS, which are sent as that key.
 */

export interface IntakeItem {
  readonly ar: string;
  readonly en: string;
}

const i = (ar: string, en: string): IntakeItem => ({ ar, en });

export const INTAKE_ITEMS = {
  // ── Conditions / history ──────────────────────────────────────────────────
  hypertension: i('ضغط دم مرتفع', 'Hypertension'),
  diabetes: i('سكري', 'Diabetes mellitus'),
  diabetes_t1: i('سكري النوع الأول', 'Type 1 diabetes'),
  diabetes_t2: i('سكري النوع الثاني', 'Type 2 diabetes'),
  dyslipidemia: i('ارتفاع الدهون والكوليسترول', 'Dyslipidemia'),
  obesity: i('سمنة', 'Obesity'),
  hypothyroidism: i('خمول الغدة الدرقية', 'Hypothyroidism'),
  hyperthyroidism: i('نشاط زائد بالغدة الدرقية', 'Hyperthyroidism'),
  anemia: i('أنيميا', 'Anemia'),
  ckd: i('قصور كلوي مزمن', 'Chronic kidney disease'), // added
  cad_mi: i('قصور الشرايين التاجية / جلطة قلب سابقة', 'Coronary artery disease / previous MI'),
  heart_failure: i('هبوط عضلة القلب', 'Heart failure'),
  atrial_fibrillation: i('رجفان أذيني', 'Atrial fibrillation'),
  valvular_disease: i('أمراض صمامات القلب', 'Valvular heart disease'),
  cardiomyopathy: i('اعتلال عضلة القلب', 'Cardiomyopathy'),
  pad: i('قصور الشرايين الطرفية', 'Peripheral artery disease'),
  dvt: i('جلطة وريدية عميقة', 'Deep venous thrombosis'),
  stroke_tia: i('جلطة دماغية / قصور دموي عابر', 'Stroke / TIA'),
  epilepsy: i('صرع / تشنجات', 'Seizure disorder (epilepsy)'),
  migraine: i('صداع نصفي', 'Migraine'),
  parkinson: i('الشلل الرعاش (باركنسون)', 'Parkinson disease'),
  multiple_sclerosis: i('التصلب المتعدد (MS)', 'Multiple sclerosis'),
  dementia: i('خرف / ألزهايمر', 'Dementia (Alzheimer disease)'),
  peripheral_neuropathy: i('التهاب الأعصاب الطرفية', 'Peripheral neuropathy'),
  myasthenia_gravis: i('الوهن العضلي الوبيل', 'Myasthenia gravis'),
  osteoarthritis: i('خشونة المفاصل', 'Osteoarthritis'),
  rheumatoid_arthritis: i('روماتويد', 'Rheumatoid arthritis'),
  osteoporosis: i('هشاشة العظام', 'Osteoporosis'),
  gout: i('نقرس', 'Gout'),
  disc_herniation: i('انزلاق غضروفي', 'Lumbar disc herniation'),
  ankylosing_spondylitis: i('التهاب الفقار التيبسي', 'Ankylosing spondylitis'),
  previous_fracture: i('كسر سابق', 'Previous fracture'),
  joint_replacement: i('مفصل صناعي', 'Joint replacement'),
  atopic_dermatitis: i('إكزيما', 'Atopic dermatitis (eczema)'),
  psoriasis: i('صدفية', 'Psoriasis'),
  acne: i('حب الشباب', 'Acne'),
  chronic_urticaria: i('أرتيكاريا مزمنة', 'Chronic urticaria'),
  vitiligo: i('بهاق', 'Vitiligo'),
  contact_dermatitis: i('حساسية جلدية تلامسية', 'Contact dermatitis'),
  drug_reaction: i('حساسية من أدوية', 'Drug reaction history'),
  skin_cancer: i('سرطان جلد', 'Skin cancer'),
  chronic_otitis_media: i('التهاب مزمن بالأذن الوسطى', 'Chronic otitis media'),
  sinusitis: i('التهاب الجيوب الأنفية', 'Sinusitis'),
  nasal_polyps: i('لحمية بالأنف', 'Nasal polyps'),
  septal_deviation: i('اعوجاج الحاجز الأنفي', 'Septal deviation'),
  meniere: i('مرض مينيير', 'Meniere disease'),
  adenoid_hypertrophy: i('تضخم اللحمية خلف الأنف', 'Adenoid hypertrophy'),
  allergic_rhinitis: i('حساسية الأنف', 'Allergic rhinitis'), // added
  glaucoma: i('مياه زرقاء (جلوكوما)', 'Glaucoma'),
  cataract: i('مياه بيضاء (كتاراكت)', 'Cataract'),
  diabetic_retinopathy: i('اعتلال الشبكية السكري', 'Diabetic retinopathy'),
  hypertensive_retinopathy: i('اعتلال الشبكية بسبب الضغط', 'Hypertensive retinopathy'),
  macular_degeneration: i('ضمور مركز الإبصار (الماكيولا)', 'Age-related macular degeneration'),
  refractive_error: i('ضعف نظر / عدسات لاصقة', 'Refractive error / contact lens use'),
  uveitis: i('التهاب القزحية', 'Uveitis'),
  refractive_surgery: i('عملية تصحيح نظر سابقة', 'Previous refractive surgery'),
  bph: i('تضخم البروستاتا الحميد', 'Benign prostatic hyperplasia'),
  kidney_stones: i('حصوات بالكلى أو المسالك', 'Urinary calculi (kidney stones)'),
  recurrent_uti: i('التهابات بولية متكررة', 'Recurrent urinary tract infection'),
  prostatitis: i('التهاب البروستاتا', 'Prostatitis'),
  neurogenic_bladder: i('مثانة عصبية', 'Neurogenic bladder'),
  urinary_incontinence: i('سلس بول', 'Urinary incontinence'),
  urethral_stricture: i('ضيق مجرى البول', 'Urethral stricture'),
  urinary_catheter: i('قسطرة بولية مركبة', 'Urinary catheter in place'),
  gerd: i('ارتجاع المريء', 'Gastroesophageal reflux disease'),
  peptic_ulcer: i('قرحة المعدة / جرثومة المعدة', 'Peptic ulcer / H. pylori'),
  ibs: i('القولون العصبي', 'Irritable bowel syndrome'),
  crohn: i('مرض كرون', 'Crohn disease'),
  ulcerative_colitis: i('التهاب القولون التقرحي', 'Ulcerative colitis'),
  celiac: i('حساسية القمح (سيلياك)', 'Celiac disease'),
  cirrhosis: i('تليف الكبد', 'Cirrhosis'),
  chronic_hepatitis: i('التهاب كبدي مزمن (فيروس B أو C)', 'Chronic hepatitis B or C'),
  asthma: i('ربو (حساسية صدر)', 'Asthma'),
  copd: i('السدة الرئوية المزمنة (COPD)', 'COPD'),
  asthma_copd: i('ربو أو سدة رئوية', 'Asthma or COPD'),
  bronchiectasis: i('توسع الشعب الهوائية', 'Bronchiectasis'),
  interstitial_lung_disease: i('تليف رئوي', 'Interstitial lung disease / pulmonary fibrosis'),
  sleep_apnea: i('انقطاع النفس أثناء النوم', 'Sleep apnea'),
  pulmonary_embolism: i('جلطة رئوية', 'Pulmonary embolism'),
  pulmonary_hypertension: i('ارتفاع ضغط الشريان الرئوي', 'Pulmonary hypertension'),
  sarcoidosis: i('ساركويدوزيس', 'Sarcoidosis'),
  tuberculosis: i('درن (سل)', 'Tuberculosis'), // added
  congenital_heart: i('عيب خلقي بالقلب', 'Congenital heart anomaly'),
  cerebral_palsy: i('شلل دماغي', 'Cerebral palsy'),
  febrile_seizures: i('تشنجات حرارية', 'Febrile seizures'),
  adhd: i('فرط الحركة وتشتت الانتباه', 'ADHD'),
  autism: i('طيف التوحد', 'Autism spectrum disorder'),
  down_syndrome: i('متلازمة داون', 'Down syndrome'),
  previous_cs: i('ولادة قيصرية سابقة', 'Previous caesarean section'), // added
  gestational_diabetes: i('سكر الحمل', 'Diabetes in pregnancy (gestational)'),
  preeclampsia: i('تسمم الحمل', 'Preeclampsia / eclampsia'),
  pregnancy_hypertension: i('ضغط الحمل', 'Hypertension in pregnancy'),
  preterm_labor: i('ولادة مبكرة سابقة', 'Preterm labor history'),
  recurrent_miscarriage: i('إجهاض متكرر', 'Recurrent pregnancy loss'),
  pcos: i('تكيس المبايض', 'Polycystic ovary syndrome'),
  fibroids: i('أورام ليفية بالرحم', 'Uterine fibroids'),
  endometriosis: i('بطانة الرحم المهاجرة', 'Endometriosis'),
  depression: i('اكتئاب', 'Depressive disorder'),
  bipolar: i('اضطراب ثنائي القطب', 'Bipolar disorder'),
  gad: i('قلق عام', 'Generalized anxiety disorder'),
  panic_disorder: i('اضطراب الهلع', 'Panic disorder'),
  schizophrenia: i('فصام', 'Schizophrenia'),
  ocd: i('وسواس قهري', 'Obsessive-compulsive disorder'),
  ptsd: i('اضطراب ما بعد الصدمة', 'Posttraumatic stress disorder'),
  substance_use: i('إدمان كحول أو مواد مخدرة', 'Alcohol or opioid use disorder'),
  hernia: i('فتق', 'Inguinal / abdominal wall hernia'),
  gallstones: i('حصوات بالمرارة', 'Gallstones'),
  hemorrhoids: i('بواسير', 'Hemorrhoids'),
  anal_fissure_fistula: i('شرخ أو ناسور شرجي', 'Anal fissure or fistula'),
  diverticular_disease: i('جيوب القولون', 'Diverticular disease'),
  thyroid_nodule: i('عقدة أو تضخم بالغدة الدرقية', 'Thyroid nodule / goiter'),
  previous_abdominal_surgery: i('عملية سابقة في البطن', 'Previous abdominal surgery'), // added
  anticoagulants: i('أدوية سيولة', 'Anticoagulant use'), // added
  breast_cancer: i('سرطان الثدي', 'Breast cancer'),
  lung_cancer: i('سرطان الرئة', 'Lung cancer'),
  colorectal_cancer: i('سرطان القولون والمستقيم', 'Colorectal cancer'),
  prostate_cancer: i('سرطان البروستاتا', 'Prostate cancer'),
  liver_cancer: i('سرطان الكبد', 'Liver cancer'),
  lymphoma: i('ليمفوما', 'Lymphoma'),
  leukemia: i('لوكيميا', 'Leukaemia'),
  chemo_radio: i('علاج كيماوي أو إشعاعي حالي', 'Current chemotherapy or radiotherapy'),
  dental_caries: i('تسوس الأسنان', 'Dental caries'),
  periodontitis: i('التهاب الأنسجة حول الأسنان', 'Periodontitis'),
  gingivitis: i('التهاب اللثة', 'Gingivitis'),
  dental_appliances: i('تركيبات / تقويم / زراعة', 'Dentures / braces / implants'),
  tmd: i('اضطراب مفصل الفك', 'Temporomandibular disorder'),
  bruxism: i('الجز على الأسنان', 'Bruxism'),
  xerostomia: i('جفاف الفم', 'Xerostomia (dry mouth)'),
  bisphosphonates: i('أدوية هشاشة (بيسفوسفونات)', 'Bisphosphonate / antiresorptive use'),

  // ── Symptoms ──────────────────────────────────────────────────────────────
  fatigue: i('إرهاق', 'Fatigue'),
  weight_loss: i('نقص وزن غير مقصود', 'Involuntary weight loss'),
  weight_gain: i('زيادة وزن', 'Weight gain'), // added
  chest_pain: i('ألم في الصدر', 'Chest pain'),
  dyspnea: i('ضيق نفس', 'Dyspnea'),
  cough: i('كحة', 'Cough'),
  edema: i('تورم الرجلين', 'Edema'),
  palpitations: i('خفقان', 'Palpitations'),
  nausea_vomiting: i('غثيان وترجيع', 'Nausea and vomiting'),
  headache: i('صداع', 'Headache'),
  dizziness: i('دوخة / دوار', 'Dizziness and vertigo'),
  syncope: i('إغماء', 'Syncope'),
  orthostatic_hypotension: i('هبوط ضغط عند الوقوف', 'Orthostatic hypotension'),
  limb_pain: i('ألم في الأطراف', 'Limb pain'),
  weakness: i('ضعف في العضلات أو الأطراف', 'Weakness'),
  numbness: i('تنميل', 'Numbness'),
  memory_loss: i('نسيان', 'Memory loss'),
  muscle_cramps: i('شد عضلي', 'Muscle cramps'),
  tremor: i('رعشة', 'Tremor'),
  seizures: i('تشنجات', 'Seizures'),
  insomnia: i('أرق / اضطراب النوم', 'Insomnia / sleep problems'),
  neuropathic_pain: i('ألم أعصاب (حرقان أو كهربا)', 'Neuropathic pain'),
  joint_pain_single: i('ألم في مفصل واحد', 'Pain in a single joint'),
  joint_pain_multiple: i('ألم في أكتر من مفصل', 'Pain in multiple joints'),
  neck_pain: i('ألم الرقبة', 'Neck pain'),
  back_pain: i('ألم الضهر', 'Back pain'),
  sciatica: i('عرق النسا', 'Sciatica'),
  fracture: i('كسر', 'Fracture'),
  dislocation: i('خلع', 'Dislocation'),
  sprain: i('التواء / إصابة أنسجة', 'Sprain / soft-tissue injury'),
  joint_stiffness: i('تورم أو تيبس المفاصل', 'Joint swelling or stiffness'), // added
  limited_movement: i('محدودية الحركة', 'Limited range of movement'), // added
  balance_problems: i('مشاكل في الاتزان', 'Balance problems'), // added
  itching: i('هرش', 'Itching (pruritus)'),
  hives: i('أرتيكاريا', 'Hives (urticaria)'),
  rash: i('طفح جلدي', 'Rash'),
  skin_growth: i('زوائد / شامة / سنط', 'Skin growth / mole / wart'),
  hair_loss: i('تساقط الشعر', 'Hair loss'),
  hyperpigmentation: i('تصبغات', 'Hyperpigmentation'),
  nail_disorder: i('مشاكل الأظافر', 'Nail disorder'),
  hyperhidrosis: i('عرق زائد', 'Excessive sweating'),
  photosensitivity: i('حساسية من الشمس / حروق شمس', 'Photosensitivity / sunburn'),
  skin_infection: i('عدوى فطرية أو طفيلية (تينيا / جرب)', 'Fungal or parasitic skin infection'),
  ear_pain: i('ألم الأذن', 'Ear pain'),
  ear_discharge: i('إفرازات من الأذن', 'Ear discharge'),
  hearing_loss: i('ضعف السمع', 'Hearing loss'),
  tinnitus: i('طنين', 'Tinnitus'),
  epistaxis: i('نزيف من الأنف', 'Nosebleed (epistaxis)'),
  nasal_congestion: i('انسداد ورشح بالأنف', 'Nasal congestion and discharge'),
  sore_throat: i('التهاب الزور', 'Sore throat'),
  neck_mass: i('كتلة في الرقبة', 'Neck mass'),
  anosmia: i('فقدان الشم', 'Loss of smell'),
  blurred_vision: i('زغللة', 'Blurred vision'),
  vision_loss: i('فقدان مفاجئ للنظر', 'Acute vision loss'),
  eye_pain: i('ألم العين', 'Eye pain'),
  red_eye: i('احمرار العين', 'Red eye'),
  diplopia: i('ازدواج الرؤية', 'Double vision'),
  floaters: i('ذبابة طايرة (عوائم)', 'Floaters'),
  tearing: i('دموع زائدة', 'Tearing'),
  eyelid_swelling: i('تورم الجفن', 'Eyelid swelling'),
  proptosis: i('جحوظ العين', 'Proptosis'),
  anisocoria: i('اختلاف حجم الحدقتين', 'Unequal pupils'),
  dysuria: i('حرقان في البول', 'Dysuria'),
  urinary_frequency: i('كثرة التبول', 'Urinary frequency'),
  urinary_urgency: i('عدم القدرة على حبس البول', 'Urinary urgency'),
  nocturia: i('تبول ليلي', 'Nocturia'),
  hematuria: i('دم في البول', 'Hematuria'),
  urinary_retention: i('احتباس البول', 'Urinary retention'),
  scrotal_pain: i('ألم في الخصية', 'Scrotal pain'),
  scrotal_mass: i('كتلة غير مؤلمة في الخصية', 'Painless scrotal mass'),
  erectile_dysfunction: i('ضعف الانتصاب', 'Erectile dysfunction'),
  flank_pain: i('ألم في الجنب', 'Flank pain'),
  polyuria_polydipsia: i('عطش وكثرة تبول', 'Excessive thirst and urination'), // added
  temperature_intolerance: i('عدم تحمل الحر أو البرد', 'Heat or cold intolerance'), // added
  abdominal_pain: i('ألم في البطن', 'Abdominal pain'),
  abdominal_pain_chronic: i('ألم بطن مزمن أو متكرر', 'Chronic / recurrent abdominal pain'),
  abdominal_pain_acute: i('ألم بطن حاد', 'Acute abdominal pain'),
  dyspepsia: i('عسر هضم / حموضة', 'Dyspepsia'),
  constipation: i('إمساك', 'Constipation'),
  diarrhea: i('إسهال', 'Diarrhea'),
  bloating: i('انتفاخ وغازات', 'Bloating / gas'),
  dysphagia: i('صعوبة البلع', 'Dysphagia'),
  gi_bleeding: i('قيء دموي أو براز أسود', 'Gastrointestinal bleeding'),
  jaundice: i('صفرا', 'Jaundice'),
  ascites: i('استسقاء', 'Ascites'),
  wheezing: i('تزييق في الصدر', 'Wheezing'),
  hemoptysis: i('كحة بدم', 'Hemoptysis'),
  stridor: i('صوت صفير مع الشهيق', 'Stridor'),
  chest_tightness: i('كتمة في الصدر', 'Chest tightness'),
  hyperventilation: i('تنفس سريع / نهجان', 'Hyperventilation'),
  snoring: i('شخير', 'Snoring'),
  fever: i('سخونية', 'Fever'),
  crying_colic: i('بكاء مستمر / مغص', 'Crying / colic'),
  dehydration: i('جفاف', 'Dehydration'),
  growth_faltering: i('تأخر النمو أو الوزن', 'Growth and weight faltering'),
  pelvic_pain: i('ألم الحوض', 'Pelvic pain'),
  vaginal_bleeding: i('نزيف مهبلي', 'Vaginal bleeding'),
  vaginal_discharge: i('إفرازات أو هرش مهبلي', 'Vaginal discharge or itching'),
  pelvic_mass: i('كتلة في الحوض', 'Pelvic mass'),
  amenorrhea: i('انقطاع الدورة', 'Amenorrhea'),
  dysmenorrhea: i('آلام الدورة', 'Dysmenorrhea'),
  abnormal_uterine_bleeding: i('اضطراب أو غزارة الدورة', 'Abnormal uterine bleeding'),
  pregnancy_vomiting: i('ترجيع الحمل', 'Nausea and vomiting in early pregnancy'),
  pregnancy_bleeding: i('نزيف أثناء الحمل', 'Vaginal bleeding during pregnancy'),
  pregnancy_edema: i('تورم الرجلين في آخر الحمل', 'Leg edema in late pregnancy'),
  low_mood: i('حزن / مزاج مكتئب', 'Low mood'),
  anxiety: i('قلق وخوف', 'Anxiety and fear'),
  panic_attacks: i('نوبات هلع', 'Panic attacks'),
  hallucinations: i('هلاوس / سماع أصوات', 'Hallucinations / hearing voices'),
  anger: i('عصبية وغضب', 'Anger'),
  stress: i('ضغط نفسي', 'Stress'),
  suicidal_thoughts: i('أفكار انتحارية', 'Suicidal thoughts'),
  self_harm: i('إيذاء النفس', 'Self-harm'),
  bowel_obstruction: i('إمساك شديد / انسداد معوي', 'Constipation / intestinal obstruction'),
  rectal_bleeding: i('نزيف شرجي', 'Rectal bleeding'),
  anorectal_complaint: i('هرش أو ألم شرجي', 'Anal itching or pain'),
  anorectal_abscess: i('خراج شرجي', 'Anorectal abscess'),
  lump: i('كتلة أو تورم', 'Lump or swelling'),
  breast_lump: i('كتلة في الثدي', 'Breast lump'), // added
  trauma: i('إصابة / كسر', 'Trauma / fracture'),
  head_injury: i('إصابة في الرأس', 'Head injury'),
  burns: i('حروق', 'Burns'),
  poisoning: i('تسمم', 'Poisoning'),
  lacerations: i('جروح قطعية', 'Lacerations'),
  bites_stings: i('عضات ولدغات', 'Bites and stings'),
  reduced_appetite: i('فقدان الشهية', 'Reduced appetite'),
  unexplained_pain: i('ألم بدون سبب واضح', 'Unexplained pain'),
  bruising_bleeding: i('كدمات أو نزيف غير معتاد', 'Unusual bruising or bleeding'),
  night_sweats: i('عرق ليلي', 'Night sweats'),
  persistent_fever: i('سخونية مستمرة', 'Persistent high temperature'),
  urination_changes: i('تغير في التبول', 'Changes in urination'),
  toothache: i('ألم الأسنان', 'Toothache'),
  dental_abscess: i('خراج / عدوى في السن', 'Tooth infection / abscess'),
  halitosis: i('رائحة الفم', 'Bad breath'),
  mouth_ulcers: i('قرح الفم', 'Mouth ulcers'),
  oral_growths: i('زوائد في الفم', 'Oral growths'),
  broken_tooth: i('سن مكسور أو مخلوع', 'Fractured or knocked-out tooth'),
  malocclusion: i('سوء إطباق الأسنان', 'Malocclusion'),
  jaw_pain: i('ألم الفك', 'Jaw pain'),
  lip_swelling: i('تورم الشفايف', 'Lip swelling'),
  post_extraction: i('مشاكل بعد الخلع', 'Post-extraction problems'),
} as const satisfies Record<string, IntakeItem>;

export type IntakeItemKey = keyof typeof INTAKE_ITEMS;

export interface IntakePreset {
  /** Must match `specialties.name_ar` / `doctor_accounts.specialty_ar`. */
  readonly specialty_ar: string;
  readonly specialty_en: string;
  readonly conditions: readonly IntakeItemKey[];
  readonly symptoms: readonly IntakeItemKey[];
}

export const INTAKE_PRESETS: readonly IntakePreset[] = [
  {
    specialty_ar: 'طب الأسرة',
    specialty_en: 'Family Medicine',
    conditions: ['hypertension', 'diabetes_t2', 'dyslipidemia', 'obesity', 'asthma', 'hypothyroidism', 'depression', 'osteoarthritis'],
    symptoms: ['fever', 'cough', 'sore_throat', 'fatigue', 'headache', 'back_pain', 'abdominal_pain', 'diarrhea', 'rash', 'dysuria'],
  },
  {
    specialty_ar: 'باطنة',
    specialty_en: 'Internal Medicine',
    conditions: ['hypertension', 'diabetes_t2', 'dyslipidemia', 'obesity', 'hypothyroidism', 'hyperthyroidism', 'anemia', 'ckd'],
    symptoms: ['fatigue', 'weight_loss', 'chest_pain', 'dyspnea', 'cough', 'edema', 'palpitations', 'nausea_vomiting', 'headache', 'dizziness'],
  },
  {
    specialty_ar: 'قلب وأوعية دموية',
    specialty_en: 'Cardiology',
    conditions: ['hypertension', 'cad_mi', 'heart_failure', 'atrial_fibrillation', 'valvular_disease', 'cardiomyopathy', 'pad', 'dvt'],
    symptoms: ['chest_pain', 'palpitations', 'syncope', 'edema', 'orthostatic_hypotension', 'limb_pain', 'dyspnea', 'fatigue'],
  },
  {
    specialty_ar: 'مخ وأعصاب',
    specialty_en: 'Neurology',
    conditions: ['stroke_tia', 'epilepsy', 'migraine', 'parkinson', 'multiple_sclerosis', 'dementia', 'peripheral_neuropathy', 'myasthenia_gravis'],
    symptoms: ['headache', 'weakness', 'numbness', 'memory_loss', 'muscle_cramps', 'tremor', 'seizures', 'dizziness', 'insomnia', 'neuropathic_pain'],
  },
  {
    specialty_ar: 'عظام',
    specialty_en: 'Orthopedics',
    conditions: ['osteoarthritis', 'rheumatoid_arthritis', 'osteoporosis', 'gout', 'disc_herniation', 'ankylosing_spondylitis', 'previous_fracture', 'joint_replacement'],
    symptoms: ['joint_pain_single', 'joint_pain_multiple', 'neck_pain', 'back_pain', 'sciatica', 'limb_pain', 'fracture', 'dislocation', 'sprain', 'joint_stiffness'],
  },
  {
    specialty_ar: 'جلدية',
    specialty_en: 'Dermatology',
    conditions: ['atopic_dermatitis', 'psoriasis', 'acne', 'chronic_urticaria', 'vitiligo', 'contact_dermatitis', 'drug_reaction', 'skin_cancer'],
    symptoms: ['itching', 'hives', 'rash', 'skin_growth', 'hair_loss', 'hyperpigmentation', 'nail_disorder', 'hyperhidrosis', 'photosensitivity', 'skin_infection'],
  },
  {
    specialty_ar: 'أنف وأذن وحنجرة',
    specialty_en: 'ENT',
    conditions: ['chronic_otitis_media', 'hearing_loss', 'sinusitis', 'nasal_polyps', 'septal_deviation', 'meniere', 'adenoid_hypertrophy', 'allergic_rhinitis'],
    symptoms: ['ear_pain', 'ear_discharge', 'hearing_loss', 'tinnitus', 'dizziness', 'epistaxis', 'nasal_congestion', 'sore_throat', 'neck_mass', 'anosmia'],
  },
  {
    specialty_ar: 'عيون',
    specialty_en: 'Ophthalmology',
    conditions: ['glaucoma', 'cataract', 'diabetic_retinopathy', 'hypertensive_retinopathy', 'macular_degeneration', 'refractive_error', 'uveitis', 'refractive_surgery'],
    symptoms: ['blurred_vision', 'vision_loss', 'eye_pain', 'red_eye', 'diplopia', 'floaters', 'tearing', 'eyelid_swelling', 'proptosis', 'anisocoria'],
  },
  {
    specialty_ar: 'مسالك بولية',
    specialty_en: 'Urology',
    conditions: ['bph', 'kidney_stones', 'recurrent_uti', 'prostatitis', 'neurogenic_bladder', 'urinary_incontinence', 'urethral_stricture', 'urinary_catheter'],
    symptoms: ['dysuria', 'urinary_frequency', 'urinary_urgency', 'nocturia', 'hematuria', 'urinary_retention', 'scrotal_pain', 'scrotal_mass', 'erectile_dysfunction', 'flank_pain'],
  },
  {
    specialty_ar: 'جهاز هضمي',
    specialty_en: 'Gastroenterology',
    conditions: ['gerd', 'peptic_ulcer', 'ibs', 'crohn', 'ulcerative_colitis', 'celiac', 'cirrhosis', 'chronic_hepatitis'],
    symptoms: ['abdominal_pain_chronic', 'dyspepsia', 'nausea_vomiting', 'constipation', 'diarrhea', 'bloating', 'dysphagia', 'gi_bleeding', 'jaundice', 'ascites'],
  },
  {
    specialty_ar: 'صدر',
    specialty_en: 'Pulmonology',
    conditions: ['asthma', 'copd', 'bronchiectasis', 'interstitial_lung_disease', 'sleep_apnea', 'pulmonary_embolism', 'pulmonary_hypertension', 'sarcoidosis', 'tuberculosis'],
    symptoms: ['cough', 'dyspnea', 'wheezing', 'hemoptysis', 'stridor', 'chest_tightness', 'chest_pain', 'hyperventilation', 'snoring'],
  },
  {
    specialty_ar: 'أطفال',
    specialty_en: 'Pediatrics',
    conditions: ['asthma', 'diabetes_t1', 'congenital_heart', 'cerebral_palsy', 'febrile_seizures', 'adhd', 'autism', 'down_syndrome'],
    symptoms: ['fever', 'cough', 'diarrhea', 'nausea_vomiting', 'constipation', 'rash', 'crying_colic', 'wheezing', 'dehydration', 'growth_faltering'],
  },
  {
    specialty_ar: 'نساء وتوليد',
    specialty_en: 'Obstetrics & Gynecology',
    conditions: ['previous_cs', 'gestational_diabetes', 'preeclampsia', 'pregnancy_hypertension', 'preterm_labor', 'recurrent_miscarriage', 'pcos', 'fibroids', 'endometriosis'],
    symptoms: ['pelvic_pain', 'vaginal_bleeding', 'vaginal_discharge', 'pelvic_mass', 'amenorrhea', 'dysmenorrhea', 'abnormal_uterine_bleeding', 'pregnancy_vomiting', 'pregnancy_bleeding', 'pregnancy_edema'],
  },
  {
    specialty_ar: 'نفسية',
    specialty_en: 'Psychiatry',
    conditions: ['depression', 'bipolar', 'gad', 'panic_disorder', 'schizophrenia', 'ocd', 'ptsd', 'substance_use'],
    symptoms: ['low_mood', 'anxiety', 'panic_attacks', 'hallucinations', 'memory_loss', 'anger', 'stress', 'insomnia', 'suicidal_thoughts', 'self_harm'],
  },
  {
    specialty_ar: 'جراحة عامة',
    specialty_en: 'General Surgery',
    conditions: ['hernia', 'gallstones', 'hemorrhoids', 'anal_fissure_fistula', 'diverticular_disease', 'thyroid_nodule', 'previous_abdominal_surgery', 'anticoagulants'],
    symptoms: ['abdominal_pain_acute', 'nausea_vomiting', 'bowel_obstruction', 'rectal_bleeding', 'anorectal_complaint', 'lump', 'neck_mass', 'jaundice', 'anorectal_abscess', 'breast_lump'],
  },
  {
    specialty_ar: 'طوارئ',
    specialty_en: 'Emergency Medicine',
    conditions: ['cad_mi', 'heart_failure', 'hypertension', 'diabetes', 'asthma_copd', 'epilepsy', 'stroke_tia', 'anticoagulants'],
    symptoms: ['chest_pain', 'dyspnea', 'syncope', 'abdominal_pain_acute', 'trauma', 'head_injury', 'burns', 'poisoning', 'lacerations', 'bites_stings'],
  },
  {
    specialty_ar: 'أورام',
    specialty_en: 'Oncology',
    conditions: ['breast_cancer', 'lung_cancer', 'colorectal_cancer', 'prostate_cancer', 'liver_cancer', 'lymphoma', 'leukemia', 'chemo_radio'],
    symptoms: ['lump', 'weight_loss', 'reduced_appetite', 'fatigue', 'unexplained_pain', 'bruising_bleeding', 'night_sweats', 'persistent_fever', 'urination_changes'],
  },
  {
    // Composed from the endocrine and other sections; not a sourced list of its own.
    specialty_ar: 'غدد صماء',
    specialty_en: 'Endocrinology',
    conditions: ['diabetes_t1', 'diabetes_t2', 'hypothyroidism', 'hyperthyroidism', 'thyroid_nodule', 'obesity', 'pcos', 'osteoporosis'],
    symptoms: ['fatigue', 'weight_loss', 'weight_gain', 'polyuria_polydipsia', 'temperature_intolerance', 'palpitations', 'tremor', 'neck_mass', 'hair_loss', 'amenorrhea'],
  },
  {
    specialty_ar: 'أسنان',
    specialty_en: 'Dentistry',
    conditions: ['dental_caries', 'periodontitis', 'gingivitis', 'dental_appliances', 'tmd', 'bruxism', 'xerostomia', 'bisphosphonates', 'diabetes', 'anticoagulants'],
    symptoms: ['toothache', 'dental_abscess', 'halitosis', 'mouth_ulcers', 'oral_growths', 'broken_tooth', 'malocclusion', 'jaw_pain', 'lip_swelling', 'post_extraction'],
  },
  {
    // Composed from the musculoskeletal and neurologic sections; not a sourced list of its own.
    specialty_ar: 'علاج طبيعي',
    specialty_en: 'Physiotherapy',
    conditions: ['osteoarthritis', 'disc_herniation', 'stroke_tia', 'previous_fracture', 'joint_replacement', 'rheumatoid_arthritis', 'cerebral_palsy', 'multiple_sclerosis'],
    symptoms: ['back_pain', 'neck_pain', 'joint_pain_single', 'sciatica', 'limb_pain', 'weakness', 'numbness', 'joint_stiffness', 'limited_movement', 'balance_problems'],
  },
];

/** The ready-made lists for a specialty, by its Arabic name; null when it has none. */
export function presetFor(specialtyAr: string | null | undefined): IntakePreset | null {
  const name = specialtyAr?.trim();
  return (name && INTAKE_PRESETS.find((p) => p.specialty_ar === name)) || null;
}

/** Items that are one of the fixed conditions are stored as that key, so the safety checks see them. */
const SAME_AS: Partial<Record<IntakeItemKey, ConditionKey>> = {
  hypertension: 'hypertension',
  diabetes: 'diabetes',
  asthma: 'asthma',
  copd: 'copd',
  epilepsy: 'epilepsy',
};

/** What a ticked condition is stored as: a fixed condition's key, or its name in the page's language. */
export const conditionValue = (key: IntakeItemKey, lang: Lang): string => SAME_AS[key] ?? INTAKE_ITEMS[key][lang];

/** What a chip shows. */
export const itemLabel = (key: IntakeItemKey, lang: Lang): string => {
  const same = SAME_AS[key];
  return same ? CONDITIONS[same][lang] : INTAKE_ITEMS[key][lang];
};

/**
 * A specific condition that also counts as one of the fixed ones for the
 * safety checks: heart failure is heart disease, lymphoma is cancer.
 */
const IMPLIES: Partial<Record<IntakeItemKey, ConditionKey>> = {
  cad_mi: 'heart_disease',
  heart_failure: 'heart_disease',
  atrial_fibrillation: 'heart_disease',
  valvular_disease: 'heart_disease',
  cardiomyopathy: 'heart_disease',
  congenital_heart: 'heart_disease',
  breast_cancer: 'cancer',
  lung_cancer: 'cancer',
  colorectal_cancer: 'cancer',
  prostate_cancer: 'cancer',
  liver_cancer: 'cancer',
  lymphoma: 'cancer',
  leukemia: 'cancer',
  skin_cancer: 'cancer',
  chemo_radio: 'weak_immunity',
};

const IMPLIED_BY_NAME = new Map<string, ConditionKey>(
  (Object.entries(IMPLIES) as [IntakeItemKey, ConditionKey][]).flatMap(([key, implied]) => [
    [normalise(INTAKE_ITEMS[key].ar), implied] as const,
    [normalise(INTAKE_ITEMS[key].en), implied] as const,
  ]),
);

/** The conditions as the safety checks should read them: with the fixed condition each specific one implies. */
export function withImpliedConditions(conditions: string[]): string[] {
  const all = [...conditions];
  for (const c of conditions) {
    const implied = IMPLIED_BY_NAME.get(normalise(c));
    if (implied && !all.includes(implied)) all.push(implied);
  }
  return all;
}

/**
 * Dictated speech as symptoms: one per sentence or comma-separated part, since
 * the list holds one symptom per line. The doctor removes what does not apply.
 */
export function dictatedSymptoms(list: Symptom[], spoken: string): Symptom[] {
  let all = list;
  for (const part of spoken.split(/[،,؛;\n]+|\.(?!\d)/)) {
    const name = part.replace(/\s+/g, ' ').trim().slice(0, 200);
    if (name.length < 2 || all.some((s) => s.name.toLowerCase() === name.toLowerCase())) continue;
    all = [...all, { name, since: '', severity: '' }];
  }
  return all;
}
