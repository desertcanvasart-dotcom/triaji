import { DRUGS } from './drugs';
import type { Choice, ChoiceKind } from './kinds';

/**
 * The ready choices that ship with the app. One per line:
 * Arabic | English | other words that find it.
 * The doctor's own choices (migration 098) are offered before these.
 */
const parse = (raw: string): Choice[] =>
  raw
    .trim()
    .split('\n')
    .map((line) => {
      const [ar = '', en = '', hint = ''] = line.split('|');
      return { ar, en, ...(hint ? { hint } : {}) };
    });

const DIAGNOSES = parse(`
نزلة برد|Common cold
إنفلونزا|Influenza
التهاب اللوزتين الحاد|Acute tonsillitis
التهاب الحلق الحاد|Acute pharyngitis
التهاب الجيوب الأنفية الحاد|Acute sinusitis
التهاب الجيوب الأنفية المزمن|Chronic sinusitis
حساسية الأنف|Allergic rhinitis
التهاب الأذن الوسطى الحاد|Acute otitis media
التهاب الأذن الخارجية|Otitis externa
التهاب الشعب الهوائية الحاد|Acute bronchitis
التهاب رئوي|Pneumonia
الربو الشعبي|Bronchial asthma
الانسداد الرئوي المزمن|Chronic obstructive pulmonary disease|COPD
ارتفاع ضغط الدم|Hypertension|HTN
قصور الشريان التاجي|Ischemic heart disease|IHD
ذبحة صدرية مستقرة|Stable angina
فشل القلب|Heart failure|HF
رجفان أذيني|Atrial fibrillation|AF
ارتفاع دهون الدم|Dyslipidemia
مرض السكر النوع الأول|Type 1 diabetes mellitus|T1DM
مرض السكر النوع الثاني|Type 2 diabetes mellitus|T2DM
ما قبل السكر|Prediabetes
سكر الحمل|Gestational diabetes
كسل الغدة الدرقية|Hypothyroidism
نشاط الغدة الدرقية الزائد|Hyperthyroidism
السمنة|Obesity
نقص فيتامين د|Vitamin D deficiency
نقص فيتامين ب12|Vitamin B12 deficiency
أنيميا نقص الحديد|Iron deficiency anemia
أنيميا البحر المتوسط|Thalassemia
ارتجاع المريء|Gastroesophageal reflux disease|GERD
التهاب المعدة|Gastritis
قرحة المعدة|Gastric ulcer
قرحة الاثني عشر|Duodenal ulcer
جرثومة المعدة|Helicobacter pylori infection|H. pylori
القولون العصبي|Irritable bowel syndrome|IBS
نزلة معوية حادة|Acute gastroenteritis
إمساك مزمن|Chronic constipation
البواسير|Hemorrhoids
شرخ شرجي|Anal fissure
التهاب المرارة|Cholecystitis
حصوات المرارة|Gallstones
الكبد الدهني|Fatty liver disease
التهاب الكبد الفيروسي سي|Hepatitis C|HCV
التهاب الكبد الفيروسي بي|Hepatitis B|HBV
التهاب الزائدة الدودية|Appendicitis
التهاب مجرى البول|Urinary tract infection|UTI
حصوات الكلى|Kidney stones
القصور الكلوي المزمن|Chronic kidney disease|CKD
تضخم البروستاتا الحميد|Benign prostatic hyperplasia|BPH
الصداع النصفي|Migraine
صداع التوتر|Tension headache
دوار الوضعة الحميد|Benign paroxysmal positional vertigo|BPPV
الصرع|Epilepsy
التهاب الأعصاب الطرفية|Peripheral neuropathy
متلازمة النفق الرسغي|Carpal tunnel syndrome
ألم أسفل الظهر|Low back pain
انزلاق غضروفي قطني|Lumbar disc herniation
انزلاق غضروفي عنقي|Cervical disc herniation
خشونة الركبة|Knee osteoarthritis
التهاب المفاصل الروماتويدي|Rheumatoid arthritis|RA
النقرس|Gout
الكتف المتجمد|Frozen shoulder
التهاب اللفافة الأخمصية|Plantar fasciitis
التواء الكاحل|Ankle sprain
شد عضلي|Muscle strain
هشاشة العظام|Osteoporosis
حب الشباب|Acne vulgaris
الأكزيما|Eczema
التهاب الجلد التماسي|Contact dermatitis
الصدفية|Psoriasis
الأرتكاريا|Urticaria
عدوى فطرية بالجلد|Tinea infection
الجرب|Scabies
القوباء|Impetigo
الحزام الناري|Herpes zoster
التهاب ملتحمة العين|Conjunctivitis
جفاف العين|Dry eye
المياه البيضاء|Cataract
المياه الزرقاء|Glaucoma
اكتئاب|Depression
اضطراب القلق|Anxiety disorder
الأرق|Insomnia
تكيس المبايض|Polycystic ovary syndrome|PCOS
عسر الطمث|Dysmenorrhea
التهاب المهبل|Vaginitis
متابعة حمل|Antenatal care
تسوس الأسنان|Dental caries
التهاب لب السن|Pulpitis
خراج بالأسنان|Dental abscess
التهاب اللثة|Gingivitis
جدري الماء|Chickenpox
ارتفاع درجة الحرارة لحين معرفة السبب|Fever for investigation
فحص دوري|Routine check-up
`);

const DOSES = parse(`
قرص واحد|1 tablet
نصف قرص|Half a tablet
قرصين|2 tablets
كبسولة واحدة|1 capsule
كبسولتين|2 capsules
2.5 مل|2.5 ml
5 مل|5 ml
7.5 مل|7.5 ml
10 مل|10 ml
15 مل|15 ml
كيس واحد|1 sachet
أمبول واحد|1 ampoule
فيال واحد|1 vial
لبوسة واحدة|1 suppository
بخة واحدة|1 puff
بختين|2 puffs
نقطة واحدة|1 drop
نقطتين|2 drops
3 نقاط|3 drops
طبقة رقيقة|Thin layer
لصقة واحدة|1 patch
`);

const FREQUENCIES = parse(`
مرة واحدة يوميًا|Once daily|OD
مرتين يوميًا|Twice daily|BID
3 مرات يوميًا|3 times daily|TID
4 مرات يوميًا|4 times daily|QID
كل 4 ساعات|Every 4 hours
كل 6 ساعات|Every 6 hours
كل 8 ساعات|Every 8 hours
كل 12 ساعة|Every 12 hours
كل 24 ساعة|Every 24 hours
صباحًا|Every morning
مساءً|Every evening
قبل النوم|At bedtime
صباحًا ومساءً|Morning and evening
يوم بعد يوم|Every other day
مرة أسبوعيًا|Once weekly
مرتين أسبوعيًا|Twice weekly
مرة كل أسبوعين|Every 2 weeks
مرة شهريًا|Once monthly
عند اللزوم|When needed|PRN
جرعة واحدة فقط|Single dose
`);

const DURATIONS = parse(`
يوم واحد|1 day
3 أيام|3 days
5 أيام|5 days
7 أيام|7 days
10 أيام|10 days
14 يومًا|14 days
3 أسابيع|3 weeks
شهر|1 month
6 أسابيع|6 weeks
شهرين|2 months
3 أشهر|3 months
6 أشهر|6 months
مستمر|Continuous
حتى المتابعة القادمة|Until the next visit
حتى تتحسن الأعراض|Until symptoms improve
`);

const INSTRUCTIONS = parse(`
بعد الأكل|After meals
قبل الأكل|Before meals
قبل الأكل بنصف ساعة|30 minutes before meals
مع الأكل|With meals
على معدة فارغة|On an empty stomach
صباحًا على الريق|In the morning on an empty stomach
قبل النوم|At bedtime
مع كوب ماء كبير|With a full glass of water
يذاب في نصف كوب ماء|Dissolve in half a glass of water
يرج جيدًا قبل الاستعمال|Shake well before use
لا يؤخذ مع الحليب أو منتجات الألبان|Do not take with milk or dairy
تجنب القيادة، قد يسبب النعاس|Avoid driving, may cause drowsiness
تجنب التعرض للشمس|Avoid sun exposure
أكمل المدة كاملة حتى لو تحسنت|Finish the full course even if you feel better
المضمضة بالماء بعد الاستخدام|Rinse your mouth after use
يدهن على المكان المصاب بعد تنظيفه|Apply to the affected area after cleaning
للاستعمال الخارجي فقط|For external use only
في العين المصابة|In the affected eye
في الأذن المصابة|In the affected ear
في كل فتحة أنف|In each nostril
يحفظ في الثلاجة|Keep refrigerated
عند الألم فقط|Only for pain
عند ارتفاع الحرارة فقط|Only for fever
يحقن في العضل|Intramuscular injection
يحقن تحت الجلد|Subcutaneous injection
`);

const PHARMACIST_NOTES = parse(`
برجاء عدم استبدال الدواء|Please do not substitute
يمكن صرف البديل بنفس المادة الفعالة|Generic substitution allowed
برجاء شرح طريقة الاستخدام للمريض|Please explain how to use it to the patient
برجاء توضيح طريقة استخدام البخاخ|Please show how to use the inhaler
برجاء كتابة المواعيد على العلبة|Please write the times on the box
يصرف مرة واحدة فقط|Dispense once only
يصرف شهريًا لمدة 3 أشهر|Dispense monthly for 3 months
المريض عنده حساسية من البنسلين|Patient is allergic to penicillin
المريضة حامل|Patient is pregnant
المريضة مرضعة|Patient is breastfeeding
`);

const ALLERGIES = parse(`
البنسلين|Penicillin
السيفالوسبورين|Cephalosporins
السلفا|Sulfa drugs
الأسبرين|Aspirin
مضادات الالتهاب غير الستيرويدية|NSAIDs|Ibuprofen, diclofenac, بروفين
الكينولون|Quinolones|Ciprofloxacin
الماكروليد|Macrolides|Erythromycin
التتراسيكلين|Tetracyclines
الكودايين|Codeine
البنج الموضعي|Local anesthetics
صبغة الأشعة|Contrast dye
الإنسولين|Insulin
اللاتكس|Latex
الفول السوداني|Peanuts
المكسرات|Tree nuts
البيض|Eggs
اللبن|Milk
السمك|Fish
الجمبري والمحار|Shellfish
القمح|Wheat
السمسم|Sesame
الفراولة|Strawberries
الموز|Banana
الشوكولاتة|Chocolate
التراب|Dust mites
حبوب اللقاح|Pollen
وبر الحيوانات|Animal dander
لسعة النحل|Bee stings
العطور|Perfumes
لا توجد حساسية معروفة|No known allergies|NKDA
`);

const CONDITIONS = parse(`
ارتفاع ضغط الدم|Hypertension|ضغط, HTN
مرض السكر النوع الأول|Type 1 diabetes
مرض السكر النوع الثاني|Type 2 diabetes
قصور الشريان التاجي|Ischemic heart disease
فشل القلب|Heart failure
رجفان أذيني|Atrial fibrillation
ارتفاع دهون الدم|High cholesterol
جلطة سابقة بالقلب|Previous heart attack
جلطة سابقة بالمخ|Previous stroke
الربو الشعبي|Asthma|حساسية صدر
الانسداد الرئوي المزمن|COPD
القصور الكلوي المزمن|Chronic kidney disease
غسيل كلوي|On dialysis
حصوات الكلى|Kidney stones
تليف الكبد|Liver cirrhosis
التهاب الكبد الفيروسي سي|Hepatitis C
التهاب الكبد الفيروسي بي|Hepatitis B
الكبد الدهني|Fatty liver
كسل الغدة الدرقية|Hypothyroidism
نشاط الغدة الدرقية الزائد|Hyperthyroidism
أنيميا|Anemia
أنيميا البحر المتوسط|Thalassemia
أنيميا الفول|G6PD deficiency
الصرع|Epilepsy
الصداع النصفي|Migraine
الشلل الرعاش|Parkinson's disease
الزهايمر|Alzheimer's disease
التصلب المتعدد|Multiple sclerosis
التهاب المفاصل الروماتويدي|Rheumatoid arthritis
خشونة المفاصل|Osteoarthritis
النقرس|Gout
الذئبة الحمراء|Lupus
هشاشة العظام|Osteoporosis
قرحة المعدة|Peptic ulcer
ارتجاع المريء|GERD
القولون العصبي|Irritable bowel syndrome
التهاب القولون التقرحي|Ulcerative colitis
مرض كرون|Crohn's disease
الصدفية|Psoriasis
الأكزيما|Eczema
المياه الزرقاء|Glaucoma
تضخم البروستاتا|Enlarged prostate
تكيس المبايض|PCOS
اكتئاب|Depression
اضطراب القلق|Anxiety
سمنة|Obesity
سرطان|Cancer
سيولة أو نزيف وراثي|Bleeding disorder
لا توجد أمراض مزمنة|No chronic conditions
`);

const PATIENT_NOTES = parse(`
مدخن|Smoker
مدخن سابق|Former smoker
حامل|Pregnant
مرضعة|Breastfeeding
يأخذ أدوية سيولة|Takes blood thinners
عمليات جراحية سابقة:|Previous surgery:
تاريخ عائلي لمرض السكر|Family history of diabetes
تاريخ عائلي لأمراض القلب|Family history of heart disease
تاريخ عائلي للأورام|Family history of cancer
يحتاج مرافق أثناء الكشف|Needs a companion during the visit
ضعف في السمع|Hard of hearing
يستخدم كرسي متحرك|Uses a wheelchair
لا يلتزم بالعلاج بانتظام|Does not take treatment regularly
يفضل التواصل على واتساب|Prefers WhatsApp
`);

const FILE_TITLES = parse(`
تحليل دم|Blood test
تحليل بول|Urine test
أشعة سينية|X-ray
أشعة مقطعية|CT scan
رنين مغناطيسي|MRI
موجات صوتية|Ultrasound
رسم قلب|ECG
إيكو على القلب|Echocardiogram
تقرير طبي|Medical report
تقرير خروج من المستشفى|Hospital discharge report
تقرير عملية|Operation report
روشتة قديمة|Old prescription
كارت التأمين|Insurance card
صورة البطاقة|ID card
صورة الإصابة|Photo of the condition
`);

const LAB_TESTS = parse(`
صورة دم كاملة|CBC|Complete blood count
السكر التراكمي|HbA1c
سكر صائم|Fasting glucose|FBS
سكر بعد الأكل بساعتين|2-hour postprandial glucose
سكر عشوائي|Random glucose|RBS
منحنى السكر|Oral glucose tolerance test|OGTT
دهون كاملة|Lipid profile|Cholesterol
وظائف كبد|Liver function|ALT AST
وظائف كلى|Kidney function|Creatinine Urea
كرياتينين|Creatinine
يوريا|Urea
حمض البوليك|Uric acid
أملاح الدم|Electrolytes|Na K
كالسيوم|Calcium
ماغنسيوم|Magnesium
فوسفور|Phosphorus
هرمون الغدة الدرقية المحفز|TSH
هرمون الغدة T4 الحر|Free T4
هرمون الغدة T3 الحر|Free T3
بروتين سي التفاعلي|CRP
سرعة الترسيب|ESR
مخزون الحديد|Ferritin
حديد|Serum iron
السعة الكلية لحمل الحديد|TIBC
فيتامين د|Vitamin D
فيتامين ب12|Vitamin B12
حمض الفوليك|Folate
تحليل بول كامل|Urine analysis
مزرعة بول|Urine culture
نسبة الألبومين للكرياتينين في البول|Urine albumin/creatinine ratio|ACR
تحليل براز|Stool analysis
مزرعة براز|Stool culture
دم خفي في البراز|Fecal occult blood
جرثومة المعدة في البراز|H. pylori stool antigen
نسبة السيولة|INR|PT
زمن الثرومبوبلاستين الجزئي|PTT
دي دايمر|D-dimer
تروبونين|Troponin
إنزيمات القلب|Cardiac enzymes|CK-MB
فيروس سي|HCV antibodies
فيروس بي|HBsAg
فيروس نقص المناعة|HIV antibodies
فصيلة الدم|Blood group
هرمون الحمل|Beta hCG
هرمون الحليب|Prolactin
هرمون FSH|FSH
هرمون LH|LH
إستراديول|Estradiol
بروجيستيرون|Progesterone
تستوستيرون|Testosterone
مخزون المبيض|AMH
كورتيزول|Cortisol
دلالات أورام البروستاتا|PSA
عامل الروماتويد|Rheumatoid factor|RF
الأجسام المضادة CCP|Anti-CCP
الأجسام المضادة للنواة|ANA
مزرعة حلق|Throat culture
مزرعة صديد|Pus culture
مزرعة دم|Blood culture
تحليل سائل منوي|Semen analysis
فصل كهربائي للهيموجلوبين|Hemoglobin electrophoresis
`);

const LAB_REASONS = parse(`
متابعة سكر الدم|Blood sugar monitoring
متابعة ضغط الدم|Hypertension follow-up
متابعة وظائف الكلى|Kidney function monitoring
متابعة وظائف الكبد|Liver function monitoring
متابعة دهون الدم|Lipid monitoring
متابعة الغدة الدرقية|Thyroid monitoring
متابعة السيولة|Anticoagulation monitoring
ارتفاع في درجة الحرارة|Fever
إرهاق وضعف عام|Fatigue and general weakness
اشتباه أنيميا|Suspected anemia
اشتباه عدوى|Suspected infection
ألم بالبطن|Abdominal pain
حرقان في البول|Painful urination
آلام مفاصل|Joint pain
تساقط شعر|Hair loss
نقص وزن غير مبرر|Unexplained weight loss
متابعة حمل|Antenatal follow-up
تأخر حمل|Infertility work-up
تحضير لعملية|Pre-operative assessment
فحص دوري|Routine check-up
`);

const LAB_NOTES = parse(`
صيام 8 ساعات|Fast for 8 hours
صيام 12 ساعة|Fast for 12 hours
عينة صباحية|Morning sample
قبل أخذ جرعة الدواء|Before taking the medicine
بعد الأكل بساعتين|2 hours after eating
قبل بدء المضاد الحيوي|Before starting the antibiotic
ثاني أو ثالث يوم الدورة|Day 2 or 3 of the cycle
يعاد بعد شهر|Repeat after 1 month
يعاد بعد 3 أشهر|Repeat after 3 months
`);

const IMAGING_REGIONS = parse(`
الصدر|Chest
البطن والحوض|Abdomen and pelvis
البطن|Abdomen
الحوض|Pelvis
المخ|Brain
الجيوب الأنفية|Paranasal sinuses
الفقرات العنقية|Cervical spine
الفقرات الصدرية|Thoracic spine
الفقرات القطنية|Lumbar spine
الفقرات القطنية والعجزية|Lumbosacral spine
الكتف|Shoulder
الكوع|Elbow
الرسغ|Wrist
اليد|Hand
مفصل الفخذ|Hip
الفخذ|Thigh
الركبة|Knee
الساق|Leg
الكاحل|Ankle
القدم|Foot
الرقبة|Neck
الغدة الدرقية|Thyroid gland
الثدي|Breast
الكلى والمثانة|Kidneys and bladder
الكبد والمرارة|Liver and gallbladder
البروستاتا|Prostate
الرحم والمبايض|Uterus and ovaries
الجنين|Fetus
الخصيتين|Testes
أوردة الساقين|Leg veins (Doppler)
شرايين الرقبة|Carotid arteries (Doppler)
القلب|Heart
الأسنان بانوراما|Dental panorama
كثافة عظام الفقرات والفخذ|Spine and hip bone density
`);

const IMAGING_REASONS = parse(`
ألم أسفل الظهر مزمن|Chronic lower back pain
ألم بالرقبة|Neck pain
ألم بالركبة|Knee pain
ألم بالكتف|Shoulder pain
إصابة أو سقوط|Trauma or fall
اشتباه كسر|Suspected fracture
كحة مستمرة|Persistent cough
ضيق في التنفس|Shortness of breath
ألم بالصدر|Chest pain
ألم بالبطن|Abdominal pain
اشتباه حصوات|Suspected stones
صداع مستمر|Persistent headache
دوخة|Dizziness
تنميل بالأطراف|Limb numbness
كتلة أو ورم للتقييم|Mass for evaluation
اشتباه جلطة وريدية|Suspected deep vein thrombosis
متابعة حمل|Pregnancy follow-up
متابعة بعد عملية|Post-operative follow-up
تحضير لعملية|Pre-operative assessment
متابعة حالة سابقة|Follow-up of a known condition
فحص دوري|Screening
`);

const SINCE = parse(`
من ساعات قليلة|For a few hours
من النهارده|Since today
من امبارح|Since yesterday
من يومين|For 2 days
من 3 أيام|For 3 days
من أسبوع|For a week
من أسبوعين|For 2 weeks
من شهر|For a month
من أكتر من 3 شهور|For more than 3 months
من سنة أو أكتر|For a year or more
بييجي ويروح|Comes and goes
`);

const COMPLAINTS = parse(`
صداع|Headache
ارتفاع في الحرارة|Fever
كحة|Cough
احتقان بالحلق|Sore throat
زكام ورشح|Runny nose
ضيق في التنفس|Shortness of breath
ألم بالصدر|Chest pain
خفقان بالقلب|Palpitations
ألم بالبطن|Abdominal pain
حموضة|Heartburn
غثيان|Nausea
قيء|Vomiting
إسهال|Diarrhea
إمساك|Constipation
ألم بالظهر|Back pain
ألم بالرقبة|Neck pain
ألم بالركبة|Knee pain
ألم بالمفاصل|Joint pain
ألم بالأسنان|Toothache
ألم بالأذن|Ear pain
حرقان في البول|Burning urination
كثرة التبول|Frequent urination
دوخة|Dizziness
إغماء|Fainting
إرهاق عام|General fatigue
تنميل بالأطراف|Numbness
طفح جلدي|Skin rash
حكة|Itching
احمرار بالعين|Red eye
زغللة بالنظر|Blurred vision
تورم بالقدمين|Swollen feet
نقص بالوزن|Weight loss
أرق|Trouble sleeping
قلق وتوتر|Anxiety
إصابة أو جرح|Injury or wound
تشنجات|Convulsions
تشوش أو لخبطة|Confusion
ضعف في ناحية من الجسم|Weakness on one side
صعوبة في الكلام|Difficulty speaking
اعوجاج بالوجه|Facial droop
تيبس بالرقبة|Stiff neck
حساسية من الضوء|Sensitivity to light
تورم بالشفايف أو اللسان|Swelling of the lips or tongue
صفير بالصدر|Wheezing
نزيف|Bleeding
قيء دموي|Vomiting blood
كحة بدم|Coughing blood
براز أسود أو به دم|Black or bloody stool
متابعة ضغط|Blood pressure follow-up
متابعة سكر|Diabetes follow-up
متابعة حمل|Pregnancy follow-up
نتيجة تحاليل أو أشعة|Test or scan results
تجديد روشتة|Prescription renewal
كشف دوري|Routine check-up
`);

const HISTORY = parse(`
بدأت الشكوى من يومين|Complaint started 2 days ago
بدأت الشكوى من أسبوع|Complaint started a week ago
بدأت الشكوى من شهر|Complaint started a month ago
الأعراض تزداد تدريجيًا|Symptoms are gradually getting worse
الأعراض متقطعة|Symptoms come and go
لا توجد أعراض مصاحبة|No associated symptoms
لا يوجد ارتفاع في الحرارة|No fever
تناول مسكنات دون تحسن|Took painkillers without improvement
مريض ضغط منتظم على العلاج|Hypertensive, regular on treatment
مريض سكر منتظم على العلاج|Diabetic, regular on treatment
لا توجد أمراض مزمنة|No chronic conditions
لا توجد حساسية من أدوية|No drug allergies
لا توجد عمليات سابقة|No previous surgery
مدخن|Smoker
تاريخ عائلي لنفس المرض|Family history of the same condition
`);

const EXAMINATION = parse(`
الحالة العامة جيدة|Good general condition
العلامات الحيوية طبيعية|Vital signs normal
ضغط الدم:|Blood pressure:
النبض:|Pulse:
درجة الحرارة:|Temperature:
نسبة الأكسجين:|Oxygen saturation:
الوزن:|Weight:
الصدر سليم بالسماعة|Chest clear on auscultation
أزيز بالصدر|Wheezing
أصوات القلب طبيعية|Normal heart sounds
البطن لينة وغير مؤلمة|Abdomen soft and non-tender
ألم عند الضغط على أعلى البطن|Epigastric tenderness
احتقان بالحلق|Congested throat
تضخم اللوزتين|Enlarged tonsils
تضخم بالغدد الليمفاوية بالرقبة|Enlarged cervical lymph nodes
طبلة الأذن سليمة|Normal eardrum
لا يوجد تورم بالساقين|No leg swelling
تورم بالساقين|Leg swelling
محدودية في حركة المفصل|Limited joint movement
ألم عند الحركة|Pain on movement
الفحص العصبي سليم|Normal neurological examination
لا يوجد طفح جلدي|No skin rash
شحوب|Pallor
لا يوجد اصفرار|No jaundice
`);

const PLANS = parse(`
علاج دوائي حسب الروشتة|Medication as prescribed
راحة تامة لمدة 3 أيام|Complete rest for 3 days
الإكثار من شرب السوائل|Drink plenty of fluids
تقليل الملح في الأكل|Reduce salt intake
نظام غذائي لمرضى السكر|Diabetic diet
نظام غذائي قليل الدهون|Low-fat diet
تجنب الأكل الحار والدسم|Avoid spicy and fatty food
إنقاص الوزن|Weight reduction
المشي نصف ساعة يوميًا|Walk 30 minutes daily
الامتناع عن التدخين|Stop smoking
قياس الضغط يوميًا وتسجيله|Measure and record blood pressure daily
قياس السكر وتسجيله|Measure and record blood sugar
كمادات دافئة|Warm compresses
كمادات باردة|Cold compresses
جلسات علاج طبيعي|Physiotherapy sessions
عمل التحاليل المطلوبة|Do the requested lab tests
عمل الأشعة المطلوبة|Do the requested imaging
العودة بنتائج التحاليل والأشعة|Return with the results
التحويل لاستشاري متخصص|Refer to a specialist
التوجه للطوارئ إذا ساءت الأعراض|Go to the emergency room if symptoms get worse
متابعة بعد أسبوع|Follow-up after 1 week
متابعة بعد أسبوعين|Follow-up after 2 weeks
متابعة بعد شهر|Follow-up after 1 month
`);

const BOOKING_NOTES = parse(`
أول زيارة|First visit
استشارة|Follow-up consultation
متابعة|Follow-up
يحضر معه التحاليل والأشعة|Will bring tests and scans
حالة مستعجلة|Urgent case
كبير في السن|Elderly patient
طفل|Child
معه تأمين|Has insurance
برجاء التأكيد قبل الموعد بيوم|Please confirm a day before
`);

const CANCEL_NOTES = parse(`
الدكتور عنده ظرف طارئ|The doctor has an emergency
هيتحدد موعد جديد|A new time will be set
المريض طلب التأجيل|The patient asked to postpone
المريض مردش على التليفون|The patient did not answer
حجز مكرر|Duplicate booking
`);

const DAYS_OFF = parse(`
إجازة|Holiday
إجازة رسمية|Public holiday
مؤتمر طبي|Medical conference
عمليات|Operations
ظرف عائلي|Family reasons
مرض|Illness
سفر|Travel
`);

const INVOICE_ITEMS = parse(`
كشف طبي|Medical examination
استشارة|Consultation
رسم قلب|ECG
موجات صوتية|Ultrasound
حقنة|Injection
تركيب محلول|IV drip
غيار على جرح|Wound dressing
خياطة جرح|Wound stitching
فك غرز|Stitch removal
جلسة استنشاق|Nebulizer session
قياس سكر|Blood sugar test
قياس ضغط|Blood pressure check
تنظيف أسنان|Teeth cleaning
حشو|Filling
خلع|Tooth extraction
علاج عصب|Root canal
جلسة علاج طبيعي|Physiotherapy session
جلسة ليزر|Laser session
تقرير طبي|Medical report
`);

const EXPENSES = parse(`
إيجار العيادة|Clinic rent
مرتبات|Salaries
كهرباء|Electricity
مياه|Water
غاز|Gas
إنترنت وتليفون|Internet and phone
مستلزمات طبية|Medical supplies
أدوية|Medicines
معمل|Lab fees
صيانة أجهزة|Equipment maintenance
شراء جهاز|New equipment
نظافة|Cleaning
أدوات مكتبية ومطبوعات|Stationery and printing
دعاية وإعلان|Advertising
ضرائب|Taxes
تأمينات|Social insurance
نقابة واشتراكات|Syndicate and subscriptions
مواصلات|Transport
ضيافة|Hospitality
`);

const VISIT_TYPES = parse(`
كشف|Examination
كشف مستعجل|Urgent examination
استشارة|Consultation
إعادة|Follow-up
متابعة|Check-up
كشف منزلي|Home visit
كشف أونلاين|Online visit
كشف أطفال|Child examination
متابعة حمل|Antenatal visit
جلسة|Session
عملية صغيرة|Minor procedure
غيار|Dressing
`);

const FIELD_NAMES = parse(`
ضغط الدم|Blood pressure
النبض|Pulse
درجة الحرارة|Temperature
معدل التنفس|Respiratory rate
نسبة الأكسجين|Oxygen saturation
الوزن|Weight
الطول|Height
محيط الخصر|Waist size
محيط الرأس|Head circumference
السكر العشوائي|Random blood sugar
درجة الألم|Pain score
رقم السن|Tooth number
حدة الإبصار|Visual acuity
ضغط العين|Eye pressure
آخر دورة شهرية|Last menstrual period
عمر الحمل|Gestational age
نبض الجنين|Fetal heart rate
مدى الحركة|Range of movement
الفحص الإكلينيكي|Clinical examination
نتيجة رسم القلب|ECG result
نتيجة السونار|Ultrasound result
`);

const FIELD_UNITS: Choice[] = ['mmHg', 'bpm', '°C', '%', 'kg', 'cm', 'mg/dL', 'mmol/L', 'g/dL', 'mm', 'ml', '/10', '/min', 'weeks', 'days'].map((u) => ({ ar: u, en: u }));

const REJECT_REASONS = parse(`
الخدمة غير مغطاة|Service not covered
لا توجد موافقة مسبقة|No prior approval
رقم الموافقة غير صحيح|Wrong approval number
انتهاء صلاحية الكارت|Card expired
تجاوز الحد الأقصى للتغطية|Coverage limit exceeded
مستندات ناقصة|Missing documents
التشخيص غير مطابق|Diagnosis does not match
إرسال متأخر|Submitted late
مطالبة مكررة|Duplicate claim
فرق أسعار|Price difference
`);

const MESSAGES = parse(`
أهلاً بحضرتك، إزاي أقدر أساعدك؟|Hello, how can I help you?
برجاء إرسال نتيجة التحاليل هنا.|Please send your test results here.
نتيجة التحاليل كويسة، كمّل على نفس العلاج.|Your results are fine. Please continue the same treatment.
محتاج أشوف حضرتك في العيادة، برجاء حجز موعد.|I need to see you at the clinic. Please book an appointment.
الأعراض دي محتاجة كشف في الطوارئ دلوقتي.|These symptoms need an emergency check now.
أخبار حضرتك إيه بعد العلاج؟|How are you feeling after the treatment?
برجاء الالتزام بمواعيد الدواء.|Please take your medicine on time.
متنساش موعد المتابعة.|Please remember your follow-up appointment.
ألف سلامة على حضرتك.|Get well soon.
`);

const LISTS: Partial<Record<string, Choice[]>> = {
  diagnosis: DIAGNOSES,
  drug: DRUGS,
  dose: DOSES,
  frequency: FREQUENCIES,
  duration: DURATIONS,
  instructions: INSTRUCTIONS,
  pharmacist_note: PHARMACIST_NOTES,
  allergy: ALLERGIES,
  condition: CONDITIONS,
  patient_note: PATIENT_NOTES,
  file_title: FILE_TITLES,
  lab_test: LAB_TESTS,
  lab_reason: LAB_REASONS,
  lab_note: LAB_NOTES,
  imaging_region: IMAGING_REGIONS,
  imaging_reason: IMAGING_REASONS,
  complaint: COMPLAINTS,
  since: SINCE,
  history: [...HISTORY, ...COMPLAINTS],
  examination: EXAMINATION,
  plan: PLANS,
  visit_note: [...EXAMINATION, ...PLANS],
  booking_note: BOOKING_NOTES,
  cancel_note: CANCEL_NOTES,
  day_off: DAYS_OFF,
  invoice_item: INVOICE_ITEMS,
  expense: EXPENSES,
  visit_type: VISIT_TYPES,
  field_name: FIELD_NAMES,
  field_unit: FIELD_UNITS,
  reject_reason: REJECT_REASONS,
  message: MESSAGES,
};

const NONE: Choice[] = [];
export const readyChoices = (kind: ChoiceKind): Choice[] => LISTS[kind] ?? NONE;

/** Same word typed differently: أ/ا, ة/ه, ى/ي, tashkeel, Arabic digits, case. */
export function normalise(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/\s+/g, ' ')
    .trim();
}

/** Every word typed must appear somewhere; matches at the start come first. */
export function searchChoices(list: Choice[], query: string): Choice[] {
  const q = normalise(query);
  if (!q) return list;
  const words = q.split(' ');
  const scored: { c: Choice; rank: number }[] = [];
  for (const c of list) {
    const ar = normalise(c.ar);
    const en = normalise(c.en);
    const all = `${ar} ${en} ${normalise(c.hint ?? '')}`;
    if (!words.every((w) => all.includes(w))) continue;
    scored.push({ c, rank: ar.startsWith(q) || en.startsWith(q) ? 0 : all.includes(` ${q}`) ? 1 : 2 });
  }
  return scored.sort((a, b) => a.rank - b.rank).map((s) => s.c);
}
