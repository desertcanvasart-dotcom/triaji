/**
 * What a patient agrees to before a health chat starts.
 *
 * DRAFT: an Egyptian lawyer must approve this wording before it goes live.
 * Change CONSENT_VERSION whenever the wording changes: it is saved with each
 * agreement and says which text the patient saw.
 */
export const CONSENT_VERSION = '2026-12-draft-1';

export const CHAT_CONSENT = {
  title: { ar: 'قبل ما نبدأ', en: 'Before we start' },
  points: {
    ar: [
      'دكتور تريو هيحفظ اللي بتكتبه عن صحتك.',
      'هنستخدم خدمة ذكاء اصطناعي عشان نوجهك للدكتور المناسب.',
      'لو دخلت من رابط مستشفى، المستشفى دي تقدر تشوف ملخص المحادثة.',
    ],
    en: [
      'DoctorTrio will store what you write about your health.',
      'We use an AI service to help guide you to the right doctor.',
      'If you came through a hospital’s link, that hospital can see a summary of this conversation.',
    ],
  },
  policy: { ar: 'سياسة الخصوصية', en: 'Privacy Policy' },
  agree: { ar: 'أوافق، ابدأ المحادثة', en: 'I agree, start the chat' },
  emergency: { ar: 'في حالة الطوارئ اتصل بـ 123 فوراً', en: 'In an emergency, call 123 now' },
} as const;
