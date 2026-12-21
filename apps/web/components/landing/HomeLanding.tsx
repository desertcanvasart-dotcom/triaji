import Link from 'next/link';
import type { Lang } from '@triaji/shared/i18n';
import MegaNavbar from '@/components/shared/MegaNavbar';
import SiteFooter from '@/components/shared/SiteFooter';

/* ═══════════════════════════════════════════════════════════════════════════
   BILINGUAL CONTENT
   ═══════════════════════════════════════════════════════════════════════════ */

const HERO = {
  headline: { ar: 'قولِّنا بتشتكى من إيه… وهنوصلك بالدكتور المناسب فوراً', en: 'Tell us your symptoms — we\'ll find the right doctor instantly' },
  sub:      { ar: 'بناءً على الأعراض سيقوم دكتور تريو بتحديد الطبيب + حجز + تحاليل أو أشعة + تأمين — في تجربة واحدة متكاملة', en: 'Based on your symptoms, DoctorTrio identifies the doctor + booking + labs or radiology + insurance — one complete healthcare experience' },
  ctaPatient:  { ar: 'ابدأ التوجيه الطبي', en: 'Start Medical Triage' },
  ctaDoctor:   { ar: 'سجّل كطبيب', en: 'Register as Doctor' },
  ctaProvider: { ar: 'للمستشفيات والعيادات', en: 'For Hospitals & Clinics' },
  heroNote:    { ar: 'ابدأ من غير تسجيل — هتسجّل بعدين لو عايز تكمل', en: 'Start without signing up — register later to continue' },
};

const TRUST_STATS = {
  ar: [
    { icon: '🗺️', value: '27 محافظة', label: 'يغطي جميع محافظات مصر' },
    { icon: '🛡️', value: 'AXA · MetLife · Allianz · GlobeMed · Medmark', label: 'شركات التأمين المتصلة' },
    { icon: '🧪', value: 'البرج · المختبر · ألفا', label: 'سلاسل المعامل المتكاملة' },
    { icon: '🏥', value: '6 أنواع', label: 'مستشفيات · عيادات · معامل · أشعة · صيدليات · تأمين' },
  ],
  en: [
    { icon: '🗺️', value: '27 Governorates', label: 'Covering all of Egypt' },
    { icon: '🛡️', value: 'AXA · MetLife · Allianz · GlobeMed · Medmark', label: 'Connected insurance providers' },
    { icon: '🧪', value: 'Al-Borg · Al-Mokhtabar · Alfa', label: 'Integrated lab chains' },
    { icon: '🏥', value: '6 Provider Types', label: 'Hospitals · Clinics · Labs · Radiology · Pharmacies · Insurance' },
  ],
};

const CHAT_MOCKUP = {
  header: { ar: 'دكتور تريو', en: 'DoctorTrio' },
  subtitle: { ar: 'مساعدك الصحي الذكي', en: 'Your AI health assistant' },
  online: { ar: 'متصل الآن', en: 'Online now' },
  inputPlaceholder: { ar: 'اكتب رسالة...', en: 'Type a message...' },
  messages: {
    ar: [
      { role: 'assistant', text: 'مرحباً! احكيلي إيه اللي بتحس بيه؟', time: '9:41 ص' },
      { role: 'user', text: 'عندي صداع شديد من امبارح وحرارة', time: '9:41 ص' },
      { role: 'assistant', text: 'فاهم. الحرارة كام تقريباً؟ وعندك ألم في الرقبة أو حساسية للضوء؟', time: '9:42 ص' },
      { role: 'user', text: 'الحرارة 38.5 ومش عندي ألم في الرقبة', time: '9:42 ص' },
      { role: 'assistant', text: '✓ تقييمك جاهز — حالة متوسطة، مناسب تشوف دكتور باطنة النهارده', time: '9:42 ص', isResult: true },
    ],
    en: [
      { role: 'assistant', text: 'Hello! Tell me what symptoms you\'re experiencing.', time: '9:41 AM' },
      { role: 'user', text: 'I have a severe headache since yesterday and a fever', time: '9:41 AM' },
      { role: 'assistant', text: 'Understood. What\'s your temperature approximately? Any neck pain or light sensitivity?', time: '9:42 AM' },
      { role: 'user', text: 'Temperature is 38.5°C and no neck pain', time: '9:42 AM' },
      { role: 'assistant', text: '✓ Assessment complete — moderate severity, recommend seeing an internist today', time: '9:42 AM', isResult: true },
    ],
  },
  ctaInChat: { ar: 'احجز مع دكتور باطنة →', en: 'Book an internist →' },
};


/* ═══════════════════════════════════════════════════════════════════════════
   PAGE COMPONENT
   ═══════════════════════════════════════════════════════════════════════════ */

const STAT_TILE = ['bg-teal-100 text-teal-800', 'bg-violet-100 text-violet-800', 'bg-sky-100 text-sky-800', 'bg-coral-100 text-coral-800'];

export default function HomeLanding({ lang }: { lang: Lang }) {
  const isRtl = lang === 'ar';

  return (
    <main className="min-h-screen bg-canvas" dir={isRtl ? 'rtl' : 'ltr'}>

      {/* ═══ 1. NAVBAR ═══════════════════════════════════════════════════ */}
      <MegaNavbar lang={lang} />

      {/* ═══ 2. HERO ═════════════════════════════════════════════════════ */}
      <section className="relative overflow-hidden bg-brand-deep px-4 pb-24 pt-12 text-white md:pb-32 md:pt-20">
        {/* Soft light and a warm glow, so the band has depth rather than a flat fill */}
        <div aria-hidden className="pointer-events-none absolute -top-40 end-[-10rem] h-[32rem] w-[32rem] rounded-full bg-teal-300/25 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-48 start-[-8rem] h-[28rem] w-[28rem] rounded-full bg-coral-400/20 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_1px_1px,rgb(255_255_255/0.08)_1px,transparent_0)] [background-size:22px_22px]" />

        <div className="relative max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-5 gap-10 items-center">
          {/* Text column (60%) */}
          <div className="md:col-span-3 text-center md:text-start">
            <h1 className="text-3xl md:text-5xl font-bold mb-4 leading-relaxed md:leading-snug">
              {HERO.headline[lang]}
            </h1>
            <p className="text-lg text-teal-50/90 mb-8 max-w-xl mx-auto md:mx-0">
              {HERO.sub[lang]}
            </p>

            <div className="flex flex-col sm:flex-row items-center sm:items-start gap-3">
              <Link
                href={`/${lang}/chat`}
                className="bg-coral-600 hover:bg-coral-700 text-white font-bold text-lg px-8 py-4 rounded-2xl transition-all shadow-glow-coral hover:-translate-y-0.5 w-full sm:w-auto text-center"
              >
                {HERO.ctaPatient[lang]}
              </Link>
            </div>
            <p className="text-teal-50/75 text-xs mt-2 text-center sm:text-start">
              {HERO.heroNote[lang]}
            </p>
            {/* Secondary audiences — de-emphasized text links (full routing lives in the section below) */}
            <p className="mt-2 text-sm text-center sm:text-start">
              <Link href={`/${lang}/doctor`} className="text-white font-semibold underline-offset-4 hover:underline">{HERO.ctaDoctor[lang]}</Link>
              <span className="mx-2 text-white/40">·</span>
              <Link href={`/${lang}/providers`} className="text-white font-semibold underline-offset-4 hover:underline">{HERO.ctaProvider[lang]}</Link>
            </p>

            {/* Emergency disclaimer — visible at the triage entry point, not just the footer */}
            <div className="mt-5 inline-flex items-start gap-2 rounded-xl bg-white/10 ring-1 ring-white/20 backdrop-blur px-3 py-2 text-start max-w-xl mx-auto md:mx-0">
              <span aria-hidden="true" className="leading-5">⚠️</span>
              <p className="text-white/90 text-xs leading-5">
                {lang === 'ar'
                  ? 'دكتور تريو مش بديل عن الطوارئ. لو الحالة خطيرة اتصل بـ '
                  : 'DoctorTrio is not a substitute for emergency care. In an emergency, call '}
                <a href="tel:123" dir="ltr" className="font-bold text-amber-200 underline underline-offset-2">123</a>
              </p>
            </div>
          </div>

          {/* Chat mockup column (40%) */}
          <div className="md:col-span-2 flex justify-center">
            <div className="w-full max-w-xs md:-rotate-2 rounded-[2rem] bg-white shadow-raised ring-8 ring-white/15 overflow-hidden text-gray-800">
              {/* Status bar */}
              <div className="bg-white px-4 py-1.5 flex items-center justify-between">
                <div className="flex gap-1">
                  <span className="w-2 h-2 rounded-full bg-coral-300" />
                  <span className="w-2 h-2 rounded-full bg-amber-300" />
                  <span className="w-2 h-2 rounded-full bg-teal-300" />
                </div>
                <span className="text-[10px] text-gray-400">9:41</span>
              </div>

              {/* Chat header */}
              <div className="bg-brand-gradient px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20 text-sm" aria-hidden>🩺</span>
                  <div className="flex-1">
                    <p className="text-white font-bold text-sm">{CHAT_MOCKUP.header[lang]}</p>
                    <p className="text-white/75 text-[10px]">{CHAT_MOCKUP.subtitle[lang]}</p>
                  </div>
                  <span className="flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-300" />
                    <span className="text-white/75 text-[9px]">{CHAT_MOCKUP.online[lang]}</span>
                  </span>
                </div>
              </div>

              {/* Messages */}
              <div className="p-3 flex flex-col gap-2 max-h-72 overflow-y-auto bg-canvas">
                {CHAT_MOCKUP.messages[lang].map((msg, i) => {
                  const isUser = msg.role === 'user';
                  const isResult = 'isResult' in msg && msg.isResult;
                  return (
                    <div key={i} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[80%] p-2.5 text-xs leading-relaxed ${
                          isResult
                            ? 'bg-white text-gray-800 rounded-2xl ring-2 ring-teal-200 shadow-card'
                            : isUser
                              ? 'bg-teal-600 text-white rounded-2xl rounded-se-sm'
                              : 'bg-white text-gray-800 rounded-2xl rounded-ss-sm shadow-card'
                        }`}
                      >
                        <p className={isResult ? 'font-semibold text-teal-800' : undefined}>{msg.text}</p>
                        {isResult && (
                          <span className="mt-2 inline-block text-[10px] font-bold bg-coral-600 text-white px-3 py-1 rounded-full">
                            {CHAT_MOCKUP.ctaInChat[lang]}
                          </span>
                        )}
                        <p className={`text-[9px] mt-1 ${isUser ? 'text-white/60' : 'text-gray-400'}`}>
                          {msg.time}
                        </p>
                      </div>
                    </div>
                  );
                })}

                {/* Typing indicator */}
                <div className="flex justify-start">
                  <div className="bg-white rounded-2xl rounded-ss-sm shadow-card px-4 py-3 flex gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-teal-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                    <span className="w-1.5 h-1.5 rounded-full bg-teal-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                    <span className="w-1.5 h-1.5 rounded-full bg-teal-400 animate-bounce" style={{ animationDelay: '300ms' }} />
                  </div>
                </div>
              </div>

              {/* Input bar */}
              <div className="bg-white border-t border-gray-100 px-3 py-2 flex items-center gap-2">
                <div className="flex-1 bg-gray-100 rounded-full px-3 py-1.5 text-xs text-gray-400">
                  {CHAT_MOCKUP.inputPlaceholder[lang]}
                </div>
                <div className="w-7 h-7 rounded-full bg-teal-600 flex items-center justify-center">
                  <span className="text-white text-xs">{isRtl ? '←' : '→'}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ═══ TRUST STRIP — white cards lifted over the bottom of the hero ═════ */}
      <section className="relative -mt-14 px-4 md:-mt-20">
        <div className="max-w-6xl mx-auto flex gap-4 overflow-x-auto pb-4 no-scrollbar md:grid md:grid-cols-4 md:overflow-visible">
          {TRUST_STATS[lang].map((stat, i) => (
            <div
              key={i}
              style={{ animationDelay: `${i * 120}ms` }}
              className="group flex-shrink-0 bg-white rounded-2xl px-4 py-4 flex items-start gap-3 min-w-[220px] shadow-card animate-fade-in-up transition-all duration-300 ease-out hover:-translate-y-1 hover:shadow-raised"
            >
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-xl transition-transform duration-300 group-hover:scale-110 ${STAT_TILE[i % STAT_TILE.length]}`}>
                {stat.icon}
              </span>
              <div className="min-w-0">
                <p className="text-ink font-bold text-sm leading-snug">{stat.value}</p>
                <p className="text-gray-500 text-xs mt-0.5">{stat.label}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ═══ AUDIENCE ROUTER ═════════════════════════════════════════════ */}
      <section className="py-16 px-4">
        <div className="max-w-5xl mx-auto">
          <h2 className="text-3xl font-bold text-ink text-center mb-2">
            {lang === 'ar' ? 'إنت مين؟' : 'Who are you?'}
          </h2>
          <p className="text-gray-500 text-center mb-10">
            {lang === 'ar' ? 'اختار مسارك وهنوصلك للمكان الصح' : "Choose your path and we'll take you to the right place"}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Patients */}
            <Link href={`/${lang}/patients`} className="group relative overflow-hidden rounded-3xl bg-white p-6 text-start shadow-card transition-all hover:-translate-y-1 hover:shadow-raised">
              <span aria-hidden className="absolute -top-10 end-[-2.5rem] h-28 w-28 rounded-full bg-teal-100/70 transition-transform group-hover:scale-125" />
              <span className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-100 text-3xl">🧑‍⚕️</span>
              <h3 className="relative text-xl font-bold text-ink mt-4 mb-1">{lang === 'ar' ? 'للمرضى' : 'For Patients'}</h3>
              <p className="relative text-gray-600 text-sm mb-4">
                {lang === 'ar' ? 'فرز طبي، حجز، سجلك الطبي، تحاليل وأدوية — في مكان واحد' : 'Triage, booking, records, labs and meds — all in one place'}
              </p>
              <span className="relative text-teal-700 font-semibold text-sm group-hover:underline">{lang === 'ar' ? 'ابدأ ←' : 'Get started →'}</span>
            </Link>

            {/* Doctors */}
            <Link href={`/${lang}/doctor`} className="group relative overflow-hidden rounded-3xl bg-white p-6 text-start shadow-card transition-all hover:-translate-y-1 hover:shadow-raised">
              <span aria-hidden className="absolute -top-10 end-[-2.5rem] h-28 w-28 rounded-full bg-indigo-100/70 transition-transform group-hover:scale-125" />
              <span className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-100 text-3xl">👨‍⚕️</span>
              <h3 className="relative text-xl font-bold text-ink mt-4 mb-1">{lang === 'ar' ? 'للأطباء' : 'For Doctors'}</h3>
              <p className="relative text-gray-600 text-sm mb-4">
                {lang === 'ar' ? 'ملخص قبل الكشف، إدارة عيادتك، ومكالمات فيديو مع مرضاك' : 'Pre-visit summaries, clinic management, and video calls with your patients'}
              </p>
              <span className="relative text-indigo-700 font-semibold text-sm group-hover:underline">{lang === 'ar' ? 'سجّل كطبيب ←' : 'Register as a doctor →'}</span>
            </Link>

            {/* Providers */}
            <Link href={`/${lang}/providers`} className="group relative overflow-hidden rounded-3xl bg-white p-6 text-start shadow-card transition-all hover:-translate-y-1 hover:shadow-raised">
              <span aria-hidden className="absolute -top-10 end-[-2.5rem] h-28 w-28 rounded-full bg-violet-100/70 transition-transform group-hover:scale-125" />
              <span className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-100 text-3xl">🏥</span>
              <h3 className="relative text-xl font-bold text-ink mt-4 mb-1">{lang === 'ar' ? 'لمقدمي الخدمة' : 'For Providers'}</h3>
              <p className="relative text-gray-600 text-sm mb-4">
                {lang === 'ar' ? 'مستشفيات، عيادات، معامل، أشعة، صيدليات، وتأمين' : 'Hospitals, clinics, labs, radiology, pharmacies, and insurance'}
              </p>
              <span className="relative text-violet-700 font-semibold text-sm group-hover:underline">{lang === 'ar' ? 'سجّل مؤسستك ←' : 'Register your facility →'}</span>
            </Link>
          </div>

          {/* ICU bed finder — reframed for doctors & hospitals (the audience that can actually use it) */}
          <div className="mt-6 rounded-3xl bg-gradient-to-br from-coral-50 to-white ring-1 ring-coral-100 p-6 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-card">
            <div className="flex items-start gap-4 text-start">
              <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-coral-100 text-2xl">🚨</span>
              <div>
                <p className="text-ink font-bold">
                  {lang === 'ar' ? 'للأطباء والمستشفيات: البحث عن سرير عناية' : 'For doctors & hospitals: ICU bed finder'}
                </p>
                <p className="text-gray-600 text-sm mt-1 max-w-xl">
                  {lang === 'ar'
                    ? 'أداة للأطباء المسجّلين للبحث عن أقرب سرير عناية متاح لحظياً — والمستشفيات تسجّل أسرّتها في دكتور تريو.'
                    : 'A tool for registered doctors to find the nearest available ICU bed in real time — and for hospitals to register their beds on DoctorTrio.'}
                </p>
              </div>
            </div>
            <div className="flex gap-3 flex-shrink-0">
              <Link href={`/${lang}/icu`} className="bg-teal-600 hover:bg-teal-700 text-white font-bold px-5 py-2.5 rounded-xl text-sm transition-colors shadow-glow">
                {lang === 'ar' ? 'للأطباء: ابحث' : 'Doctors: search'}
              </Link>
              <Link href={`/${lang}/register/provider`} className="bg-white ring-1 ring-inset ring-teal-200 text-teal-700 hover:bg-teal-50 font-bold px-5 py-2.5 rounded-xl text-sm transition-colors">
                {lang === 'ar' ? 'سجّل مستشفاك' : 'Register hospital'}
              </Link>
            </div>
          </div>
        </div>
      </section>

      <SiteFooter lang={lang} />
    </main>
  );
}
