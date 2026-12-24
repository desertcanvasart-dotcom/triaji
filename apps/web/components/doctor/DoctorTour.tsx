'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { buttonClass } from '@/components/ui/kit';

/**
 * Guided tour of the doctor portal — a numbered card walks a new doctor (or
 * assistant) through the sidebar, opening each page behind it as it goes.
 *
 * It opens by itself the first time an account lands in the portal on a device
 * (remembered in localStorage) and can be run again any time from the
 * "Take the tour" button in the sidebar.
 *
 * Steps are tied to sidebar links by the last segment of their href
 * (`data-tour="today"`), so a step simply drops out when its link is not in
 * the menu — an assistant only gets the pages an assistant can open.
 */

type Lang = 'ar' | 'en';

interface Step {
  /** Last segment of the sidebar href; null for a card with nothing to point at. */
  page: string | null;
  icon: string;
  title: Record<Lang, string>;
  body: Record<Lang, string>;
}

const WELCOME: Step = {
  page: null,
  icon: '👋',
  title: { ar: 'أهلاً بيك في دكتور تريو', en: 'Welcome to DoctorTrio' },
  body: {
    ar: 'هناخدك في جولة سريعة على البوابة، خطوة بخطوة، عشان تعرف كل صفحة بتعمل إيه. تقدر تتخطاها في أي وقت وترجعلها بعدين من زرار «جولة في البوابة».',
    en: 'This short tour takes you through the portal one step at a time, so you know what each page is for. You can skip it at any point and run it again later from the "Take the tour" button.',
  },
};

const PAGE_STEPS: Step[] = [
  {
    page: 'today',
    icon: '🩺',
    title: { ar: 'يوم العمل', en: 'Today' },
    body: {
      ar: 'دي شاشتك الأساسية كل يوم: مرضى النهارده بالترتيب. سجّل حضور المريض، نادي على اللي عليه الدور، افتح الكشف، واعمل الفاتورة واستلم الفلوس — كله من هنا. والمريض اللي جاي من غير حجز تضيفه بضغطة.',
      en: 'Your main screen every day: today\'s patients in order. Check a patient in, call the next one, open the exam, then bill and take payment — all from here. A walk-in is added with one click.',
    },
  },
  {
    page: 'screen',
    icon: '🖥️',
    title: { ar: 'شاشة المساعد', en: 'Assistant screen' },
    body: {
      ar: 'نفس يوم العمل لكن معمولة لمكتب الاستقبال: الطابور، مين في الانتظار ومين دخل، من غير أي تفاصيل طبية. سيبها مفتوحة على جهاز المساعد.',
      en: 'The same working day, laid out for the front desk: the queue, who is waiting and who is in, with no clinical details. Leave it open on your assistant\'s computer.',
    },
  },
  {
    page: 'messages',
    icon: '💬',
    title: { ar: 'الرسائل', en: 'Messages' },
    body: {
      ar: 'كلّم مرضاك بأمان من غير ما تدّي رقمك الشخصي. الرسايل الجديدة بتظهر برقم أحمر جنب «الرسائل» في القايمة.',
      en: 'Talk to your patients safely, without giving out your own number. New messages show as a red count next to "Messages" in the menu.',
    },
  },
  {
    page: 'dashboard',
    icon: '📅',
    title: { ar: 'مواعيدي', en: 'My Appointments' },
    body: {
      ar: 'نظرة سريعة على مواعيدك الجاية، وملخص شكوى كل مريض اللي اتجمع من الفرز الذكي قبل ما يدخلّك — فتبقى عارف الحالة قبل الكشف.',
      en: 'A quick look at your upcoming appointments, each with the complaint summary the AI triage collected beforehand — so you know the case before the patient walks in.',
    },
  },
  {
    page: 'appointments',
    icon: '📋',
    title: { ar: 'كل المواعيد', en: 'All appointments' },
    body: {
      ar: 'كل حجوزاتك في مكان واحد، القديم والجاي. دوّر باسم المريض، صفّي بالحالة والتاريخ، وأكّد أو الغي أو احجز ميعاد جديد لمريض.',
      en: 'Every booking in one place, past and future. Search by patient, filter by status and date, and confirm, cancel or book a new appointment for a patient.',
    },
  },
  {
    page: 'calendar',
    icon: '📆',
    title: { ar: 'التقويم', en: 'Calendar' },
    body: {
      ar: 'مواعيدك وأيام شغلك وإجازاتك في شهر واحد. اضغط على أي يوم تشوف تفاصيله، أو تسجّل يوم إجازة.',
      en: 'Your appointments, working days and time off for the whole month. Tap any day to see its details or to mark a day off.',
    },
  },
  {
    page: 'availability',
    icon: '🗓️',
    title: { ar: 'مواعيدي المتاحة', en: 'My Availability' },
    body: {
      ar: 'من أول الحاجات اللي تظبّطها: المواعيد اللي المرضى يقدروا يحجزوا فيها. اختار الأيام والساعات مرة واحدة وكرّرها كل أسبوع. من غيرها مفيش حد هيقدر يحجز معاك أونلاين.',
      en: 'One of the first things to set up: the times patients can book. Pick your days and hours once and repeat them every week. Without them, nobody can book you online.',
    },
  },
  {
    page: 'patients',
    icon: '👥',
    title: { ar: 'المرضى المتابعين', en: 'Followed Patients' },
    body: {
      ar: 'المرضى اللي بتتابعهم بشكل مستمر: مين محتاج اهتمام، ومين فات ميعاد متابعته. افتح أي مريض تشوف ملفه كامل — زياراته، روشتاته، تحاليله وقياساته.',
      en: 'The patients you follow over time: who needs attention and whose follow-up is overdue. Open any patient for the full file — visits, prescriptions, lab results and vitals.',
    },
  },
  {
    page: 'patient-summaries',
    icon: '📋',
    title: { ar: 'ملخصات المرضى', en: 'Patient Summaries' },
    body: {
      ar: 'كل مريض كشف عندك في سطر واحد: عدد زياراته، آخر تشخيص وخطة علاج، وميعاده الجاي. أسرع طريقة توصل لمريض قديم.',
      en: 'Every patient you have seen, one line each: number of visits, the latest assessment and plan, and their next appointment. The fastest way to find a past patient.',
    },
  },
  {
    page: 'quick-intake',
    icon: '⚡',
    title: { ar: 'فرز سريع', en: 'Quick Intake' },
    body: {
      ar: 'تقييم سريع لمريض جاي من غير حجز: اكتب الشكوى والأعراض، والنظام يطلّعلك درجة الخطورة وتضيفه على طابور النهارده.',
      en: 'A quick assessment for a walk-in: enter the complaint and symptoms, get an urgency level, and add the patient to today\'s queue.',
    },
  },
  {
    page: 'exam-fields',
    icon: '🧾',
    title: { ar: 'حقول الكشف', en: 'Exam fields' },
    body: {
      ar: 'ضيف البيانات اللي بتسجلها في كل كشف حسب تخصصك — ضغط، سكر، رقم السن، درجة الألم. هتلاقيها جاهزة في صفحة كل كشف.',
      en: 'Add the details you record at every visit for your specialty — blood pressure, sugar, tooth number, pain score. They are then ready on every exam page.',
    },
  },
  {
    page: 'visit-types',
    icon: '🏷️',
    title: { ar: 'أنواع الكشف والأسعار', en: 'Visit types & prices' },
    body: {
      ar: 'كل نوع زيارة ليه سعره: كشف، استشارة، إعادة. السعر بيتكتب لوحده في الفاتورة من شاشة يوم العمل، فظبّطها بدري.',
      en: 'Give each kind of visit its own price: consultation, follow-up, procedure. The price fills in the invoice on the Today screen by itself, so set these up early.',
    },
  },
  {
    page: 'reports',
    icon: '📊',
    title: { ar: 'التقارير', en: 'Reports' },
    body: {
      ar: 'أرقام عيادتك في الفترة اللي تختارها: عدد المرضى والمواعيد، الدخل، وصافي الربح بعد المصروفات.',
      en: 'Your practice in numbers for the period you pick: patients and appointments, income, and net profit after expenses.',
    },
  },
  {
    page: 'expenses',
    icon: '💸',
    title: { ar: 'المصروفات', en: 'Expenses' },
    body: {
      ar: 'سجّل اللي العيادة بتصرفه — إيجار، رواتب، مستلزمات — عشان التقارير تحسبلك صافي الربح الحقيقي.',
      en: 'Record what the practice spends — rent, salaries, supplies — so your reports show the real net profit.',
    },
  },
  {
    page: 'insurance',
    icon: '🛡️',
    title: { ar: 'التأمين', en: 'Insurance' },
    body: {
      ar: 'تابع حصة شركة التأمين في كل فاتورة لحد ما تتحصّل: المطالبات اللي اتبعتت، اللي اتدفع، واللي اترفض.',
      en: 'Follow the insurer\'s share of every invoice until it is collected: claims sent, payments received and rejections.',
    },
  },
  {
    page: 'assistants',
    icon: '🧑‍💼',
    title: { ar: 'المساعدون', en: 'Assistants' },
    body: {
      ar: 'اعمل حساب للسكرتير أو المساعد. بيدخل بإيميله ويمسك الاستقبال — الطابور والحجوزات والفواتير — من غير ما يشوف الكشف أو الروشتات أو التقارير.',
      en: 'Create a login for your secretary or assistant. They sign in with their own email and run the front desk — queue, bookings, invoices — without ever seeing exams, prescriptions or reports.',
    },
  },
  {
    page: 'clinics',
    icon: '🏥',
    title: { ar: 'عياداتي', en: 'My clinics' },
    body: {
      ar: 'الأماكن اللي بتكشف فيها: العنوان والمكان على الخريطة والأسعار ومواعيد العمل لكل عيادة. لو عندك أكتر من عيادة، بدّل بينهم من فوق في القايمة.',
      en: 'The places you work: address, map pin, prices and working hours for each clinic. With more than one clinic, switch between them at the top of the menu.',
    },
  },
  {
    page: 'settings',
    icon: '⚙️',
    title: { ar: 'إعداداتي', en: 'Settings' },
    body: {
      ar: 'بياناتك، وتوقيعك وختمك اللي بيظهروا على الروشتات، وإعدادات المحادثة والمكالمات مع المرضى.',
      en: 'Your details, the signature and stamp that appear on prescriptions, and your settings for patient chat and calls.',
    },
  },
];

const FINISH: Step = {
  page: null,
  icon: '🎉',
  title: { ar: 'كده خلصنا الجولة', en: 'That\'s the tour' },
  body: {
    ar: 'ابدأ بتظبيط «مواعيدي المتاحة» و«أنواع الكشف والأسعار»، وبعدها شغلك اليومي كله من «يوم العمل». عايز تشوف الجولة تاني؟ دوس «جولة في البوابة» تحت في القايمة في أي وقت.',
    en: 'Start by setting up "My Availability" and "Visit types & prices" — after that, your daily work happens on "Today". Want to see this again? Press "Take the tour" at the bottom of the menu any time.',
  },
};

const UI = {
  step: { ar: 'خطوة', en: 'Step' },
  of: { ar: 'من', en: 'of' },
  next: { ar: 'التالي', en: 'Next' },
  back: { ar: 'السابق', en: 'Back' },
  skip: { ar: 'تخطي الجولة', en: 'Skip tour' },
  start: { ar: 'يلا نبدأ', en: 'Start the tour' },
  done: { ar: 'تمام، خلصت', en: 'Done' },
  label: { ar: 'جولة في البوابة', en: 'Portal tour' },
} as const;

const NUM = (n: number, lang: Lang) => (lang === 'ar' ? n.toLocaleString('ar-EG') : String(n));

/** localStorage key remembering that this account has already had the tour. */
export function tourSeenKey(role: 'doctor' | 'assistant', id: string) {
  return `doctortrio:portal-tour-seen:${role}:${id}`;
}

interface Rect { top: number; left: number; width: number; height: number }

const CARD_WIDTH = 360;
const GAP = 16;

export default function DoctorTour({
  lang,
  open,
  pages,
  onClose,
}: {
  lang: Lang;
  open: boolean;
  /** Last href segments of the sidebar links on show, in menu order. */
  pages: string[];
  onClose: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [cardTop, setCardTop] = useState<number | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const rtl = lang === 'ar';

  const steps = useMemo(() => {
    const onMenu = new Set(pages);
    return [WELCOME, ...PAGE_STEPS.filter((s) => s.page && onMenu.has(s.page)), FINISH];
  }, [pages]);

  const step = steps[Math.min(index, steps.length - 1)] ?? WELCOME;
  const isFirst = index === 0;
  const isLast = index >= steps.length - 1;

  // Every run starts from the welcome card.
  useEffect(() => {
    if (open) setIndex(0);
  }, [open]);

  // Show the page a step talks about behind the card.
  useEffect(() => {
    if (!open || !step.page) return;
    const href = `/${lang}/doctor/${step.page}`;
    if (pathname !== href) router.push(href);
    // Only when the step changes — the doctor's own navigation is not undone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, step.page, lang]);

  // Find the sidebar link the step points at. It is skipped when the link is
  // off screen (the menu is a drawer on phones) — the card then sits centred.
  const measure = useCallback(() => {
    if (!step.page) {
      setRect(null);
      return;
    }
    const el = document.querySelector<HTMLElement>(`[data-tour="${step.page}"]`);
    if (!el) {
      setRect(null);
      return;
    }
    const r = el.getBoundingClientRect();
    const visible = r.width > 0 && r.right > 0 && r.left < window.innerWidth && window.innerWidth >= 768;
    setRect(visible ? { top: r.top, left: r.left, width: r.width, height: r.height } : null);
  }, [step.page]);

  useLayoutEffect(() => {
    if (!open) return;
    if (step.page) {
      document.querySelector(`[data-tour="${step.page}"]`)?.scrollIntoView({ block: 'nearest' });
    }
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open, step.page, measure]);

  // Keep the card level with its link, but always fully on screen.
  useLayoutEffect(() => {
    if (!open || !rect) {
      setCardTop(null);
      return;
    }
    const height = cardRef.current?.offsetHeight ?? 260;
    const wanted = rect.top + rect.height / 2 - 56;
    setCardTop(Math.max(GAP, Math.min(wanted, window.innerHeight - height - GAP)));
  }, [open, rect, index]);

  const next = useCallback(() => {
    if (isLast) onClose();
    else setIndex((i) => i + 1);
  }, [isLast, onClose]);
  const back = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);

  useEffect(() => {
    if (!open) return;
    primaryRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === (rtl ? 'ArrowLeft' : 'ArrowRight')) next();
      else if (e.key === (rtl ? 'ArrowRight' : 'ArrowLeft')) back();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, index, rtl, next, back, onClose]);

  if (!open) return null;

  const anchored = rect !== null && cardTop !== null;
  const cardStyle: React.CSSProperties = anchored
    ? {
        position: 'fixed',
        top: cardTop,
        width: CARD_WIDTH,
        ...(rtl
          ? { right: window.innerWidth - rect.left + GAP }
          : { left: rect.left + rect.width + GAP }),
      }
    : {};

  return (
    <div className="fixed inset-0 z-[70]" dir={rtl ? 'rtl' : 'ltr'}>
      {/* Dim the page; with a link to point at, the dimming is drawn around it. */}
      {rect ? (
        <div
          aria-hidden
          className="pointer-events-none fixed rounded-xl ring-2 ring-coral-500 transition-all duration-200"
          style={{
            top: rect.top - 4,
            left: rect.left - 4,
            width: rect.width + 8,
            height: rect.height + 8,
            boxShadow: '0 0 0 9999px rgb(8 40 40 / 0.5)',
          }}
        />
      ) : (
        <div aria-hidden className="fixed inset-0 bg-teal-950/50" />
      )}

      <div
        className={anchored ? '' : 'fixed inset-0 flex items-end justify-center p-4 sm:items-center'}
      >
        <div
          ref={cardRef}
          role="dialog"
          aria-modal="true"
          aria-label={UI.label[lang]}
          style={cardStyle}
          className={`rounded-2xl bg-white p-5 shadow-raised ring-1 ring-teal-100 ${anchored ? '' : 'w-full max-w-md'}`}
        >
          <div className="flex items-center justify-between gap-3">
            <span className="rounded-full bg-teal-50 px-2.5 py-1 text-xs font-bold text-teal-700">
              {UI.step[lang]} {NUM(index + 1, lang)} {UI.of[lang]} {NUM(steps.length, lang)}
            </span>
            {!isLast && (
              <button
                type="button"
                onClick={onClose}
                className="text-xs font-medium text-gray-500 underline-offset-2 hover:text-gray-700 hover:underline"
              >
                {UI.skip[lang]}
              </button>
            )}
          </div>

          <h2 className="mt-3 flex items-center gap-2 text-lg font-bold text-navy">
            <span aria-hidden>{step.icon}</span>
            {step.title[lang]}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-gray-600">{step.body[lang]}</p>

          {/* Progress */}
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-gray-100" aria-hidden>
            <div
              className="h-full rounded-full bg-teal-600 transition-all duration-200"
              style={{ width: `${((index + 1) / steps.length) * 100}%` }}
            />
          </div>

          <div className="mt-4 flex items-center justify-between gap-2">
            {isFirst ? (
              <span />
            ) : (
              <button type="button" onClick={back} className={buttonClass('ghost', 'sm')}>
                {UI.back[lang]}
              </button>
            )}
            <button ref={primaryRef} type="button" onClick={next} className={buttonClass('primary', 'sm')}>
              {isFirst ? UI.start[lang] : isLast ? UI.done[lang] : UI.next[lang]}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
