import { marketingMetadata } from '@/lib/seo';

export const metadata = marketingMetadata('ar', 'providers/radiology');

import ProviderPageTemplate from '@/components/providers/ProviderPageTemplate';
import type { ProviderContent } from '@/components/providers/ProviderPageTemplate';

const CONTENT: ProviderContent = {
  hero: {
    badge: '\u0644\u0645\u0631\u0627\u0643\u0632 \u0627\u0644\u0623\u0634\u0639\u0629',
    title: '\u0648\u0635\u0651\u0644 \u0645\u0631\u0643\u0632\u0643 \u0628\u0643\u0644 \u0623\u0637\u0628\u0627\u0621 \u062F\u0643\u062A\u0648\u0631 \u062A\u0631\u064A\u0648 \u2014 \u0645\u0648\u0627\u0639\u064A\u062F \u0623\u0634\u0639\u0629 \u0628\u062F\u0648\u0646 \u0645\u0643\u0627\u0644\u0645\u0627\u062A',
    subtitle: '\u0627\u0644\u0637\u0628\u064A\u0628 \u0628\u064A\u0637\u0644\u0628 \u0627\u0644\u0623\u0634\u0639\u0629\u060C \u0627\u0644\u0645\u0631\u064A\u0636 \u0628\u064A\u062D\u062C\u0632 \u0645\u0648\u0639\u062F\u0647 \u0639\u0646\u062F\u0643\u060C \u0648\u0627\u0644\u062A\u0642\u0631\u064A\u0631 \u0628\u064A\u0631\u062C\u0639 \u0644\u0644\u0637\u0628\u064A\u0628 \u0623\u0648\u062A\u0648\u0645\u0627\u062A\u064A\u0643',
    cta: '\u0633\u062C\u0651\u0644 \u0645\u0631\u0643\u0632\u0643 \u0627\u0644\u0622\u0646',
    ctaHref: '/ar/register/provider',
  },
  painPoints: [
    { icon: '\uD83D\uDCDE', title: '\u062D\u062C\u0648\u0632\u0627\u062A \u0639\u0644\u0649 \u0627\u0644\u0647\u0627\u062A\u0641', description: '\u0631\u064A\u0633\u0628\u0634\u0646 \u0628\u064A\u0642\u0636\u064A \u0648\u0642\u062A\u0647 \u064A\u062C\u0627\u0648\u0628 \u062A\u0644\u064A\u0641\u0648\u0646\u0627\u062A \u0628\u062F\u0644 \u0645\u0627 \u064A\u062E\u062F\u0645 \u0627\u0644\u0645\u0631\u064A\u0636 \u0627\u0644\u0644\u064A \u0642\u062F\u0627\u0645\u0647' },
    { icon: '\uD83D\uDCC4', title: '\u062A\u0642\u0627\u0631\u064A\u0631 \u0628\u062A\u062A\u0628\u0639\u062A \u0648\u0631\u0642\u064A\u0627\u064B', description: '\u0627\u0644\u0645\u0631\u064A\u0636 \u0628\u064A\u0627\u062E\u062F \u0627\u0644\u062A\u0642\u0631\u064A\u0631 \u0648\u0631\u0642\u0629 \u0648\u064A\u062D\u062A\u0627\u062C \u064A\u0648\u0635\u0651\u0644\u0647 \u0644\u0644\u0637\u0628\u064A\u0628 \u0628\u0646\u0641\u0633\u0647' },
    { icon: '\u23F0', title: '\u0645\u0648\u0627\u0639\u064A\u062F \u0645\u0645\u062A\u0644\u0626\u0629 \u0641\u062C\u0623\u0629', description: '\u0645\u0641\u064A\u0634 \u0631\u0624\u064A\u0629 \u0644\u0623\u064A \u0623\u0648\u0642\u0627\u062A \u0645\u062A\u0627\u062D\u0629 \u2014 \u0627\u0644\u0645\u0631\u064A\u0636 \u0628\u064A\u062A\u0635\u0644 \u0648\u0623\u062D\u064A\u0627\u0646\u0627\u064B \u0645\u0641\u064A\u0634 \u0648\u0642\u062A' },
  ],
  features: [
    { icon: '\uD83D\uDCCB', title: '\u0637\u0644\u0628\u0627\u062A \u0623\u0634\u0639\u0629 \u0631\u0642\u0645\u064A\u0629', description: '\u0627\u0644\u0637\u0628\u064A\u0628 \u0628\u064A\u0628\u0639\u062A\u0644\u0643 \u0627\u0644\u0637\u0644\u0628 \u0645\u0628\u0627\u0634\u0631\u0629 \u0628\u062A\u0634\u062E\u064A\u0635\u0647 \u0648\u0645\u062A\u0637\u0644\u0628\u0627\u062A\u0647 \u0627\u0644\u0643\u0627\u0645\u0644\u0629' },
    { icon: '\uD83D\uDCC5', title: '\u062C\u062F\u0648\u0644\u0629 \u0645\u0648\u0627\u0639\u064A\u062F \u0630\u0643\u064A\u0629', description: '\u0627\u0644\u0645\u0631\u064A\u0636 \u064A\u0634\u0648\u0641 \u0627\u0644\u0623\u0648\u0642\u0627\u062A \u0627\u0644\u0645\u062A\u0627\u062D\u0629 \u0648\u064A\u062D\u062C\u0632 \u0627\u0644\u0644\u064A \u064A\u0646\u0627\u0633\u0628\u0647 \u2014 24/7' },
    { icon: '\uD83D\uDDBC\uFE0F', title: '\u062A\u0633\u0644\u064A\u0645 \u062A\u0642\u0627\u0631\u064A\u0631 \u0631\u0642\u0645\u064A', description: '\u0627\u0644\u062A\u0642\u0631\u064A\u0631 \u0648\u0627\u0644\u0635\u0648\u0631 \u0628\u064A\u0631\u0648\u062D\u0648\u0627 \u0644\u0644\u0637\u0628\u064A\u0628 \u0648\u0627\u0644\u0645\u0631\u064A\u0636 \u0623\u0648\u062A\u0648\u0645\u0627\u062A\u064A\u0643' },
    { icon: '💰', title: 'فواتير وتحصيل', description: 'اعمل الفاتورة، سجّل الدفع كاش أو كارت أو تحويل بنكي، واطبع الإيصال' },
    { icon: '\uD83D\uDD17', title: '\u0631\u0628\u0637 \u0628\u0634\u0628\u0643\u0629 \u0627\u0644\u0625\u062D\u0627\u0644\u0627\u062A', description: '\u0643\u0644 \u0637\u0628\u064A\u0628 \u0641\u064A \u062F\u0643\u062A\u0648\u0631 \u062A\u0631\u064A\u0648 \u064A\u0642\u062F\u0631 \u064A\u064F\u062D\u064A\u0644 \u0645\u0631\u0636\u0627\u0647 \u0644\u0645\u0631\u0643\u0632\u0643 \u0645\u0628\u0627\u0634\u0631\u0629' },
    { icon: '📊', title: 'يومك قدامك', description: 'طلبات النهارده واللي خلص منها، والتقارير المعلّقة، ومتوسط وقت التقرير، واللي اتحصّل كل يوم' },
  ],
  steps: [
    { number: '\u0661', title: '\u0633\u062C\u0651\u0644 \u0645\u0631\u0643\u0632\u0643', description: '\u0623\u0636\u0641 \u062E\u062F\u0645\u0627\u062A\u0643 (CT\u060C MRI\u060C \u0633\u0648\u0646\u0627\u0631...) \u0648\u0623\u0648\u0642\u0627\u062A \u0627\u0644\u0645\u0648\u0627\u0639\u064A\u062F' },
    { number: '\u0662', title: '\u0627\u0633\u062A\u0642\u0628\u0644 \u0627\u0644\u0637\u0644\u0628\u0627\u062A', description: '\u0627\u0644\u0637\u0644\u0628\u0627\u062A \u0628\u062A\u064A\u062C\u064A\u0643 \u0645\u0646 \u0627\u0644\u0623\u0637\u0628\u0627\u0621 \u0645\u0628\u0627\u0634\u0631\u0629 \u0639\u0644\u0649 \u0644\u0648\u062D\u0629 \u0627\u0644\u0627\u0633\u062A\u0642\u0628\u0627\u0644' },
    { number: '\u0663', title: '\u0633\u0644\u0651\u0645 \u0627\u0644\u062A\u0642\u0627\u0631\u064A\u0631 \u0631\u0642\u0645\u064A\u0627\u064B', description: '\u0627\u0631\u0641\u0639 \u0627\u0644\u062A\u0642\u0631\u064A\u0631 \u0648\u0627\u0644\u0635\u0648\u0631 \u2014 \u0627\u0644\u0637\u0628\u064A\u0628 \u0648\u0627\u0644\u0645\u0631\u064A\u0636 \u064A\u0633\u062A\u0644\u0645\u0648\u0647\u0627 \u0641\u0648\u0631\u0627\u064B' },
  ],
  proofStats: [
    { value: '18', label: 'خدمة أشعة في الكتالوج' },
    { value: '24/7', label: '\u062D\u062C\u0632 \u0645\u062A\u0627\u062D' },
    { value: '0', label: '\u0648\u0631\u0642 \u0641\u064A \u0627\u0644\u0639\u0645\u0644\u064A\u0629' },
  ],
};

function RadiologySVG() {
  return (
    <svg
      viewBox="0 0 200 200"
      className="w-64 h-64 animate-[float_4s_ease-in-out_infinite]"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      {/* MRI ring outer */}
      <ellipse cx="100" cy="100" rx="70" ry="70" fill="none" stroke="#7C3AED" strokeWidth="3" strokeOpacity="0.3" />
      {/* MRI ring inner */}
      <ellipse cx="100" cy="100" rx="50" ry="50" fill="white" fillOpacity="0.1" stroke="#7C3AED" strokeWidth="2" />
      {/* Scan lines */}
      <line x1="100" y1="50" x2="100" y2="150" stroke="#7C3AED" strokeWidth="1" strokeDasharray="4 4" strokeOpacity="0.5" />
      <line x1="50" y1="100" x2="150" y2="100" stroke="#7C3AED" strokeWidth="1" strokeDasharray="4 4" strokeOpacity="0.5" />
      {/* Center body silhouette */}
      <ellipse cx="100" cy="90" rx="15" ry="18" fill="#7C3AED" fillOpacity="0.2" />
      <rect x="88" y="108" width="24" height="30" rx="8" fill="#7C3AED" fillOpacity="0.15" />
      {/* Scan glow dots */}
      <circle cx="100" cy="50" r="4" fill="#7C3AED" fillOpacity="0.8" />
      <circle cx="150" cy="100" r="4" fill="#7C3AED" fillOpacity="0.8" />
      <circle cx="100" cy="150" r="4" fill="#7C3AED" fillOpacity="0.8" />
      <circle cx="50" cy="100" r="4" fill="#7C3AED" fillOpacity="0.8" />
    </svg>
  );
}

export default function RadiologyPageAr() {
  return (
    <ProviderPageTemplate
      lang="ar"
      content={CONTENT}
      illustration={<RadiologySVG />}
      accentColor="#7C3AED"
      accentClass="bg-purple-600"
      accentLight="bg-purple-50"
      accentText="text-purple-700"
    />
  );
}
