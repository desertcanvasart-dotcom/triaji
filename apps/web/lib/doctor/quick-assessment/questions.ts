/**
 * Follow-up questions for the quick assessment: which symptom asks which, and
 * what a "yes" means. Data only; ask.ts picks them and safety.ts rates them.
 *
 * CLINICAL CONTENT: needs a doctor's review before it is changed.
 */
export interface Question {
  /** Reads both as a question with yes/no and as a finding. */
  ar: string;
  en: string;
  /** Signs a "yes" adds. Not asked when the first one is already on the list. */
  codes?: string[];
  /** For a "yes" that no rule covers. */
  level?: 'urgent' | 'emergency';
  /** Only for this group. */
  only?: 'under2' | 'may_be_pregnant';
}

const q = <K extends string>(x: Record<K, Question>) => x;

export const QUESTIONS = q({
  chest_spreads: { ar: 'ألم الصدر بيمتد للدراع أو الفك أو الضهر', en: 'Chest pain spreads to the arm, jaw or back', level: 'emergency' },
  chest_sweat: { ar: 'عرق بارد مع ألم الصدر', en: 'Cold sweat with the chest pain', level: 'emergency' },
  chest_exertion: { ar: 'ألم الصدر بيزيد مع المجهود', en: 'Chest pain gets worse with effort', level: 'urgent' },
  chest_pain: { ar: 'ألم في الصدر', en: 'Chest pain', codes: ['chest_pain'] },
  breathless: { ar: 'ضيق في التنفس', en: 'Shortness of breath', codes: ['shortness_of_breath'] },
  breathless_rest: { ar: 'ضيق التنفس موجود حتى وهو مرتاح', en: 'Short of breath even at rest', codes: ['severe_breathlessness'] },
  cannot_talk: { ar: 'مش قادر يكمّل جملة من ضيق التنفس', en: 'Too breathless to finish a sentence', level: 'emergency' },
  blue_lips: { ar: 'زرقة في الشفايف', en: 'Blue lips', codes: ['blue_lips'] },
  one_leg: { ar: 'تورم أو ألم في رجل واحدة', en: 'Swelling or pain in one leg', codes: ['one_leg'], level: 'urgent' },
  head_sudden: { ar: 'الصداع بدأ فجأة وأشد صداع في حياته', en: 'Sudden headache, the worst of their life', codes: ['thunderclap_headache'] },
  head_injury: { ar: 'خبطة في الراس', en: 'A blow to the head', codes: ['head_injury'], level: 'urgent' },
  neck_stiff: { ar: 'تيبس بالرقبة', en: 'Stiff neck', codes: ['neck_stiffness'] },
  vision: { ar: 'زغللة بالنظر', en: 'Blurred vision', codes: ['vision'] },
  vision_sudden: { ar: 'ضعف نظر مفاجئ', en: 'Sudden loss of vision', level: 'emergency' },
  eye_pain: { ar: 'ألم شديد في العين', en: 'Severe eye pain', level: 'urgent' },
  one_side: { ar: 'ضعف أو تنميل مفاجئ في ناحية من الجسم', en: 'Sudden weakness or numbness on one side', codes: ['unilateral_weakness', 'sudden_onset'] },
  face: { ar: 'اعوجاج بالوجه', en: 'Facial droop', codes: ['facial_droop'] },
  speech: { ar: 'صعوبة في الكلام', en: 'Difficulty speaking', codes: ['speech_difficulty'] },
  neuro_sudden: { ar: 'بدأ فجأة', en: 'Started suddenly', codes: ['sudden_onset'] },
  fever: { ar: 'ارتفاع في الحرارة', en: 'Fever', codes: ['fever'] },
  fever_days: { ar: 'الحرارة مستمرة أكتر من 5 أيام', en: 'Fever for more than 5 days', level: 'urgent' },
  confused: { ar: 'لخبطة أو نعاس شديد غير معتاد', en: 'Confused or unusually drowsy', codes: ['confusion'] },
  not_feeding: { ar: 'الطفل مش بيرضع أو بيشرب', en: 'The child is not feeding or drinking', level: 'urgent', only: 'under2' },
  dry: { ar: 'علامات جفاف: بول قليل جداً أو عطش شديد', en: 'Signs of dehydration: very little urine or great thirst', level: 'urgent' },
  keeps_nothing: { ar: 'مش قادر يحتفظ بأي سوايل', en: 'Cannot keep any fluids down', level: 'urgent' },
  purpura: { ar: 'طفح مابيختفيش لما تضغط عليه', en: 'Rash that does not fade when pressed', codes: ['purpura'] },
  lips_swell: { ar: 'تورم بالشفايف أو اللسان', en: 'Swelling of the lips or tongue', codes: ['throat_swelling'] },
  rash: { ar: 'طفح جلدي', en: 'Skin rash', codes: ['rash'] },
  belly_hard: { ar: 'البطن ناشفة أو الألم بيزيد جداً مع الحركة', en: 'Rigid belly, or pain much worse on moving', level: 'emergency' },
  belly_right: { ar: 'ألم البطن تحت على اليمين', en: 'Pain low on the right side of the belly', level: 'urgent' },
  no_gas: { ar: 'مفيش براز ولا غازات خالص', en: 'Passing no stool and no gas', level: 'urgent' },
  late_period: { ar: 'الدورة متأخرة', en: 'Period is late', level: 'urgent', only: 'may_be_pregnant' },
  belly_pain: { ar: 'ألم بالبطن', en: 'Abdominal pain', codes: ['abdominal_pain'] },
  blood_vomit: { ar: 'قيء دموي', en: 'Vomiting blood', codes: ['vomiting_blood'] },
  blood_stool: { ar: 'براز أسود أو به دم', en: 'Black or bloody stool', codes: ['black_stool'] },
  blood_cough: { ar: 'كحة بدم', en: 'Coughing blood', codes: ['coughing_blood'] },
  cough_weeks: { ar: 'الكحة مستمرة أكتر من 3 أسابيع', en: 'Cough for more than 3 weeks' },
  cannot_swallow: { ar: 'مش قادر يبلع ريقه', en: 'Cannot swallow their own saliva', level: 'emergency' },
  fainted: { ar: 'إغماء', en: 'Fainting', codes: ['syncope'] },
  palpitations: { ar: 'خفقان بالقلب', en: 'Palpitations', codes: ['palpitations'] },
  bladder: { ar: 'مش متحكم في البول أو البراز، أو تنميل بين الرجلين', en: 'Loss of bladder or bowel control, or numbness between the legs', level: 'emergency' },
  legs_weak: { ar: 'ضعف في الرجلين', en: 'Weakness in the legs', level: 'urgent' },
  flank: { ar: 'ألم في الجنب', en: 'Pain in the side (flank)', level: 'urgent' },
  blood_urine: { ar: 'دم في البول', en: 'Blood in the urine', level: 'urgent' },
  no_urine: { ar: 'مش قادر يتبول خالص', en: 'Cannot pass urine at all', level: 'emergency' },
  bleeding_on: { ar: 'نزيف شديد أو مابيقفش', en: 'Bleeding that is heavy or will not stop', codes: ['severe_bleeding'] },
  cannot_move: { ar: 'مش قادر يحرّك مكان الإصابة أو شكله متغيّر', en: 'Cannot move the injured part, or it looks deformed', level: 'urgent' },
  self_harm: { ar: 'أفكار في إيذاء النفس', en: 'Thoughts of self-harm', codes: ['self_harm'] },
});
export type QuestionKey = keyof typeof QUESTIONS;
export const QUESTION_KEYS = Object.keys(QUESTIONS) as QuestionKey[];

/** A symptom matches by sign, or by words when no safety rule needs one (see normalise()). */
export const TOPICS: { sign?: string[]; words?: RegExp; ask: QuestionKey[] }[] = [
  { sign: ['chest_pain'], ask: ['breathless', 'chest_spreads', 'chest_sweat', 'chest_exertion', 'fainted'] },
  { sign: ['shortness_of_breath', 'wheezing'], ask: ['breathless_rest', 'cannot_talk', 'chest_pain', 'blue_lips', 'one_leg'] },
  { sign: ['headache'], ask: ['head_sudden', 'neck_stiff', 'fever', 'vision', 'one_side', 'head_injury'] },
  { sign: ['fever'], ask: ['not_feeding', 'neck_stiff', 'confused', 'purpura', 'breathless', 'fever_days'] },
  { sign: ['abdominal_pain'], ask: ['belly_hard', 'belly_right', 'late_period', 'blood_vomit', 'blood_stool', 'no_gas'] },
  { sign: ['vomiting'], words: /غثيان|اسهال|nausea|diarrh/, ask: ['keeps_nothing', 'dry', 'blood_vomit', 'blood_stool', 'belly_pain', 'fever'] },
  { words: /امساك|constipat/, ask: ['no_gas', 'belly_pain', 'blood_stool'] },
  { sign: ['facial_droop', 'unilateral_weakness', 'speech_difficulty'], words: /تنميل|numb|tingling/, ask: ['neuro_sudden', 'one_side', 'face', 'speech'] },
  { sign: ['vision'], words: /احمرار( ب)?(ال)?عين|red eye|eye redness/, ask: ['vision_sudden', 'eye_pain', 'one_side'] },
  { sign: ['neck_stiffness'], ask: ['fever', 'head_injury', 'confused'] },
  { words: /حموضه|حرقان.*(معده|صدر)|heartburn|acid reflux/, ask: ['chest_pain', 'chest_exertion', 'blood_vomit', 'blood_stool'] },
  { sign: ['rash'], words: /حكه|itch/, ask: ['lips_swell', 'breathless', 'purpura', 'fever'] },
  { sign: ['bleeding'], ask: ['bleeding_on', 'fainted'] },
  { words: /كحه|سعال|cough/, ask: ['breathless', 'blood_cough', 'fever', 'cough_weeks'] },
  { words: /حلق|زور|sore throat/, ask: ['cannot_swallow', 'fever', 'breathless', 'rash'] },
  { words: /دوخه|دوار|dizz|vertigo/, ask: ['fainted', 'one_side', 'chest_pain', 'palpitations', 'blood_stool'] },
  { words: /خفقان|palpitation/, ask: ['chest_pain', 'breathless', 'fainted'] },
  { words: /(الم|وجع)( ب| في)? ?(ال)?(ظهر|ضهر)|back pain/, ask: ['bladder', 'legs_weak', 'fever', 'flank'] },
  { words: /حرقان.*بول|كثره التبول|burning.*urin|frequent urin|urinary frequency/, ask: ['fever', 'flank', 'blood_urine', 'no_urine'] },
  { words: /تورم.*(قدم|رجل|ساق)|swollen (feet|leg|ankle)|swelling.*(feet|foot|leg|ankle)/, ask: ['breathless', 'one_leg', 'chest_pain'] },
  { words: /اصابه|جرح|(^| )(ال)?خبط|injury|wound|trauma/, ask: ['bleeding_on', 'head_injury', 'fainted', 'cannot_move'] },
  { words: /قلق|توتر|اكتئاب|ارق( |$)|anxi|depress|insomnia|sleep/, ask: ['self_harm', 'chest_pain', 'palpitations'] },
];

/** One tap adds several ready symptoms; the doctor removes what does not apply. */
export const GROUPS: { ar: string; en: string; symptoms: string[] }[] = [
  { ar: 'برد', en: 'Cold', symptoms: ['زكام ورشح', 'احتقان بالحلق', 'كحة'] },
  { ar: 'إنفلونزا', en: 'Flu', symptoms: ['ارتفاع في الحرارة', 'كحة', 'صداع', 'إرهاق عام'] },
  { ar: 'نزلة معوية', en: 'Stomach bug', symptoms: ['إسهال', 'قيء', 'ألم بالبطن'] },
  { ar: 'التهاب بول', en: 'Urine infection', symptoms: ['حرقان في البول', 'كثرة التبول'] },
  { ar: 'حساسية جلد', en: 'Skin allergy', symptoms: ['طفح جلدي', 'حكة'] },
  { ar: 'أعراض ضغط', en: 'Blood pressure', symptoms: ['صداع', 'دوخة', 'زغللة بالنظر'] },
  { ar: 'أعراض سكر', en: 'High sugar', symptoms: ['كثرة التبول', 'إرهاق عام', 'نقص بالوزن'] },
];
