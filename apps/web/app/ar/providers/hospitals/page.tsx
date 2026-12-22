import { marketingMetadata } from '@/lib/seo';

export const metadata = marketingMetadata('ar', 'providers/hospitals');

import ProviderPageTemplate from '@/components/providers/ProviderPageTemplate';
import type { ProviderContent } from '@/components/providers/ProviderPageTemplate';

const CONTENT: ProviderContent = {
  hero: {
    badge: '\u0644\u0644\u0645\u0633\u062A\u0634\u0641\u064A\u0627\u062A',
    title: '\u062D\u0648\u0651\u0644 \u0645\u0633\u062A\u0634\u0641\u0627\u0643 \u0644\u0645\u0624\u0633\u0633\u0629 \u0635\u062D\u064A\u0629 \u0630\u0643\u064A\u0629',
    subtitle: 'ترياچي بيوصّل مرضاك بأطبائك، ينظّم العمليات، ويربطك بالمعامل — كله في نظام واحد',
    cta: '\u0633\u062C\u0651\u0644 \u0645\u0633\u062A\u0634\u0641\u0627\u0643 \u0627\u0644\u0622\u0646',
    ctaHref: '/ar/register/provider',
  },
  painPoints: [
    { icon: '\uD83D\uDCCB', title: '\u0645\u0644\u0641\u0627\u062A \u0648\u0631\u0642\u064A\u0629 \u0636\u0627\u0626\u0639\u0629', description: '\u0627\u0644\u0645\u0631\u064A\u0636 \u0628\u064A\u064A\u062C\u064A \u0645\u0646 \u063A\u064A\u0631 \u062A\u0627\u0631\u064A\u062E \u0637\u0628\u064A\u060C \u0648\u0627\u0644\u0637\u0628\u064A\u0628 \u0628\u064A\u0628\u062F\u0623 \u0645\u0646 \u0627\u0644\u0635\u0641\u0631 \u0641\u064A \u0643\u0644 \u0632\u064A\u0627\u0631\u0629' },
    { icon: '\u231B', title: '\u0625\u062F\u0627\u0631\u0629 \u0645\u0648\u0627\u0639\u064A\u062F \u0641\u0648\u0636\u0648\u064A\u0629', description: '\u062D\u062C\u0648\u0632\u0627\u062A \u0639\u0644\u0649 \u0627\u0644\u0647\u0627\u062A\u0641\u060C \u0625\u0644\u063A\u0627\u0621\u0627\u062A \u0645\u0641\u0627\u062C\u0626\u0629\u060C \u0648\u0623\u0648\u0642\u0627\u062A \u0641\u0631\u0627\u063A \u0636\u0627\u064A\u0639\u0629 \u0641\u064A \u062C\u062F\u0648\u0644 \u0627\u0644\u0623\u0637\u0628\u0627\u0621' },
    { icon: '\uD83D\uDD0C', title: '\u0623\u0646\u0638\u0645\u0629 \u063A\u064A\u0631 \u0645\u062A\u0631\u0627\u0628\u0637\u0629', description: '\u0627\u0644\u0645\u0639\u0627\u0645\u0644 \u0648\u0627\u0644\u0635\u064A\u062F\u0644\u064A\u0629 \u0648\u0627\u0644\u062A\u0623\u0645\u064A\u0646 \u0643\u0644 \u0648\u0627\u062D\u062F \u0641\u064A \u062C\u0632\u064A\u0631\u0629 \u2014 \u0645\u0641\u064A\u0634 \u062A\u062F\u0641\u0642 \u0645\u0648\u062D\u062F \u0644\u0644\u0645\u0639\u0644\u0648\u0645\u0627\u062A' },
  ],
  features: [
    { icon: '\uD83E\uDDE0', title: '\u0641\u0631\u0632 \u0630\u0643\u064A \u0642\u0628\u0644 \u0627\u0644\u0648\u0635\u0648\u0644', description: '\u0627\u0644\u0645\u0631\u064A\u0636 \u0628\u064A\u0641\u0631\u0632 \u0623\u0639\u0631\u0627\u0636\u0647 \u0623\u0648\u0646\u0644\u0627\u064A\u0646 \u2014 \u0627\u0644\u0637\u0628\u064A\u0628 \u064A\u0633\u062A\u0642\u0628\u0644\u0647 \u0628\u0645\u0644\u062E\u0635 \u062C\u0627\u0647\u0632' },
    { icon: '\uD83D\uDCC5', title: '\u0625\u062F\u0627\u0631\u0629 \u0645\u0648\u0627\u0639\u064A\u062F \u0645\u062A\u0643\u0627\u0645\u0644\u0629', description: '\u062D\u062C\u0648\u0632\u0627\u062A \u0623\u0648\u0646\u0644\u0627\u064A\u0646 \u0648\u062D\u0636\u0648\u0631 \u0645\u0628\u0627\u0634\u0631 \u2014 \u0643\u0644\u0647 \u0641\u064A \u0644\u0648\u062D\u0629 \u0648\u0627\u062D\u062F\u0629' },
    { icon: '\uD83D\uDD17', title: '\u0631\u0628\u0637 \u0645\u0639 HIS \u0627\u0644\u0645\u0633\u062A\u0634\u0641\u0649', description: '\u0645\u062A\u0648\u0627\u0641\u0642 \u0645\u0639 Shifa \u0648Neuron \u0648\u0623\u0646\u0638\u0645\u0629 \u0623\u062E\u0631\u0649 \u0639\u0628\u0631 API' },
    { icon: '🛡️', title: 'سجل التأمين', description: 'أطباؤك بيسجّلوا المطالبات واللي كل شركة سددته من حساباتهم. الإرسال لشركات التأمين من جوه دكتور تريو لسه مش متاح' },
    { icon: '\uD83D\uDEA8', title: '\u0646\u0638\u0627\u0645 \u0627\u0644\u0639\u0646\u0627\u064A\u0629 \u0627\u0644\u0645\u0631\u0643\u0632\u0629', description: '\u0639\u0631\u0636 \u0623\u0633\u0631\u0651\u0629 ICU \u0627\u0644\u0645\u062A\u0627\u062D\u0629 \u0641\u064A \u0627\u0644\u0648\u0642\u062A \u0627\u0644\u0641\u0639\u0644\u064A \u0644\u0644\u0645\u0633\u062A\u0634\u0641\u064A\u0627\u062A \u0627\u0644\u0645\u0633\u062C\u0651\u0644\u0629' },
    { icon: '\uD83D\uDCCA', title: '\u062A\u0642\u0627\u0631\u064A\u0631 \u0648\u062A\u062D\u0644\u064A\u0644\u0627\u062A', description: '\u0623\u062F\u0627\u0621 \u0627\u0644\u0623\u0637\u0628\u0627\u0621\u060C \u0627\u0644\u0625\u064A\u0631\u0627\u062F\u0627\u062A\u060C \u0648\u0631\u0636\u0627 \u0627\u0644\u0645\u0631\u0636\u0649 \u2014 \u0643\u0644 \u0634\u064A\u0621 \u0641\u064A \u062A\u0642\u0631\u064A\u0631 \u0648\u0627\u062D\u062F' },
  ],
  steps: [
    { number: '\u0661', title: '\u0633\u062C\u0651\u0644 \u0645\u0633\u062A\u0634\u0641\u0627\u0643', description: '\u0623\u062F\u062E\u0644 \u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u0645\u0633\u062A\u0634\u0641\u0649 \u0648\u0623\u0637\u0628\u0627\u0626\u0643 \u0641\u064A 10 \u062F\u0642\u0627\u0626\u0642' },
    { number: '\u0662', title: '\u0627\u0631\u0628\u0637 \u0646\u0638\u0627\u0645\u0643 \u0627\u0644\u062D\u0627\u0644\u064A', description: '\u0646\u0648\u0635\u0651\u0644 \u062A\u0631\u064A\u0627\u0686\u064A \u0628\u0640 HIS \u0627\u0644\u062E\u0627\u0635 \u0628\u064A\u0643 \u0623\u0648 \u062A\u0628\u062F\u0623 \u0628\u0627\u0644\u0646\u0638\u0627\u0645 \u0627\u0644\u0623\u0633\u0627\u0633\u064A' },
    { number: '\u0663', title: '\u0627\u0628\u062F\u0623 \u0627\u0644\u062A\u0634\u063A\u064A\u0644', description: '\u0645\u0631\u0636\u0627\u0643 \u064A\u062D\u062C\u0632\u0648\u0627\u060C \u064A\u0641\u0631\u0632\u0648\u0627\u060C \u0648\u064A\u0635\u0644\u0648\u0627 \u0625\u0644\u064A\u0643 \u2014 \u0641\u0648\u0631\u0627\u064B' },
  ],
  proofStats: [
    { value: '8', label: 'أنواع وحدات عناية تقدر تسجّلها' },
    { value: '2', label: 'لغات للمرضى: عربي وإنجليزي' },
    { value: 'مجاني', label: 'التسجيل' },
  ],
};

function HospitalSVG() {
  return (
    <svg
      viewBox="0 0 200 200"
      className="w-64 h-64 animate-[float_4s_ease-in-out_infinite]"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      {/* Building base */}
      <rect x="40" y="60" width="120" height="120" rx="8" fill="white" fillOpacity="0.15" stroke="#0D7A7A" strokeWidth="2" />
      {/* Cross */}
      <rect x="88" y="30" width="24" height="50" rx="4" fill="#0D7A7A" />
      <rect x="76" y="42" width="48" height="24" rx="4" fill="#0D7A7A" />
      {/* Windows row 1 */}
      <rect x="56" y="80" width="20" height="20" rx="3" fill="white" fillOpacity="0.3" />
      <rect x="90" y="80" width="20" height="20" rx="3" fill="white" fillOpacity="0.3" />
      <rect x="124" y="80" width="20" height="20" rx="3" fill="white" fillOpacity="0.3" />
      {/* Windows row 2 */}
      <rect x="56" y="112" width="20" height="20" rx="3" fill="white" fillOpacity="0.3" />
      <rect x="90" y="112" width="20" height="20" rx="3" fill="white" fillOpacity="0.3" />
      <rect x="124" y="112" width="20" height="20" rx="3" fill="white" fillOpacity="0.3" />
      {/* Door */}
      <rect x="85" y="148" width="30" height="32" rx="4" fill="white" fillOpacity="0.4" />
    </svg>
  );
}

export default function HospitalsPageAr() {
  return (
    <ProviderPageTemplate
      lang="ar"
      content={CONTENT}
      illustration={<HospitalSVG />}
      accentColor="#0D7A7A"
      accentClass="bg-teal-600"
      accentLight="bg-teal-50"
      accentText="text-teal-700"
    />
  );
}
