import { marketingMetadata } from '@/lib/seo';

export const metadata = marketingMetadata('ar', 'providers/insurance');

import ProviderPageTemplate from '@/components/providers/ProviderPageTemplate';
import type { ProviderContent } from '@/components/providers/ProviderPageTemplate';

const CONTENT: ProviderContent = {
  hero: {
    badge: 'لشركات التأمين',
    title: 'مكان واحد لمراجعة البوليصات والموافقات المسبقة والمطالبات',
    subtitle: 'لوحة شركات التأمين في دكتور تريو جاهزة لفريقك. إرسال الطلبات ليها من العيادات والمعامل والصيدليات لسه مش متاح: هنجهّزه مع أول الشركات اللي هتنضم.',
    cta: 'ابعتلنا إيميل',
    ctaHref: 'mailto:support@doctortrio.online?subject=Insurance%20company',
  },
  painPoints: [
    { icon: '📞', title: 'تحقق يدوي من البوليصات', description: 'العيادة بتتصل للتحقق — وأحياناً الخط مشغول والمريض واقف ينتظر' },
    { icon: '📄', title: 'مطالبات ورقية', description: 'كومة فواتير ورقية تحتاج مراجعة يدوية — بطيء وعرضة للأخطاء' },
    { icon: '🏝️', title: 'انفصال عن مقدمي الخدمة', description: 'مفيش قناة موحدة مع المستشفيات والعيادات والمعامل' },
  ],
  solutionTitle: 'اللوحة بتعمل إيه النهارده',
  features: [
    { icon: '🪪', title: 'مراجعة البوليصات', description: 'فريقك يراجع بوليصة العميل، يحدد إذا كانت سارية أو موقوفة أو منتهية، ويسجّل التغطية والحد السنوي' },
    { icon: '📋', title: 'الموافقات المسبقة', description: 'موافقة أو موافقة جزئية أو رفض، والوقت المتبقي للرد ظاهر على كل طلب' },
    { icon: '📄', title: 'المطالبات', description: 'موافقة أو موافقة جزئية أو رفض بسبب، والرد على التظلمات' },
    { icon: '💰', title: 'تسجيل السداد', description: 'شوف المستحق لكل مقدم خدمة وسجّل سداد واحد لأكتر من مطالبة. التحويل نفسه بيتم بره دكتور تريو' },
    { icon: '📊', title: 'لوحة التحكم', description: 'اللي مستني رد، والموافقات العاجلة، ومطالبات آخر 7 أيام' },
    { icon: '👥', title: 'صلاحيات الفريق', description: 'دخول منفصل للإدارة والمراجعين والحسابات' },
  ],
  steps: [
    { number: '١', title: 'ابعتلنا', description: 'احكيلنا عن شركتك وبتتعامل إزاي مع مقدمي الخدمة دلوقتي' },
    { number: '٢', title: 'شوف اللوحة', description: 'هنعرضها على فريقك ببيانات تجريبية' },
    { number: '٣', title: 'نتفق على أول تجربة', description: 'نحدد سوا نوصّل إيه الأول ومع أنهي عيادة' },
  ],
  closing: {
    title: 'مهتم تكون من أول شركات التأمين معانا؟',
    subtitle: 'محتاج حاجة اللوحة لسه ما بتعملهاش، زي الربط بنظامكم؟ ابعت على support@doctortrio.online وهنقولك الممكن.',
  },
};

function InsuranceSVG() {
  return (
    <svg
      viewBox="0 0 200 200"
      className="w-64 h-64 animate-[float_4s_ease-in-out_infinite]"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      {/* Shield */}
      <path
        d="M100 30 L150 55 V110 C150 140 130 165 100 175 C70 165 50 140 50 110 V55 Z"
        fill="white"
        fillOpacity="0.15"
        stroke="#B45309"
        strokeWidth="2"
      />
      {/* Checkmark */}
      <path d="M80 100 L95 115 L125 80" stroke="#B45309" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      {/* Connected nodes */}
      <circle cx="30" cy="60" r="8" fill="#B45309" fillOpacity="0.3" />
      <circle cx="170" cy="60" r="8" fill="#B45309" fillOpacity="0.3" />
      <circle cx="30" cy="150" r="8" fill="#B45309" fillOpacity="0.3" />
      <circle cx="170" cy="150" r="8" fill="#B45309" fillOpacity="0.3" />
      {/* Connection lines */}
      <line x1="38" y1="60" x2="50" y2="65" stroke="#B45309" strokeWidth="1" strokeDasharray="3 3" strokeOpacity="0.4" />
      <line x1="162" y1="60" x2="150" y2="65" stroke="#B45309" strokeWidth="1" strokeDasharray="3 3" strokeOpacity="0.4" />
      <line x1="38" y1="150" x2="50" y2="130" stroke="#B45309" strokeWidth="1" strokeDasharray="3 3" strokeOpacity="0.4" />
      <line x1="162" y1="150" x2="150" y2="130" stroke="#B45309" strokeWidth="1" strokeDasharray="3 3" strokeOpacity="0.4" />
    </svg>
  );
}

export default function InsurancePageAr() {
  return (
    <ProviderPageTemplate
      lang="ar"
      content={CONTENT}
      illustration={<InsuranceSVG />}
      accentColor="#B45309"
      accentClass="bg-amber-800"
      accentLight="bg-amber-50"
      accentText="text-amber-800"
    />
  );
}
