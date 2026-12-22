import { marketingMetadata } from '@/lib/seo';

export const metadata = marketingMetadata('ar', 'providers/labs');

import ProviderPageTemplate from '@/components/providers/ProviderPageTemplate';
import type { ProviderContent } from '@/components/providers/ProviderPageTemplate';

const CONTENT: ProviderContent = {
  hero: {
    badge: '\u0644\u0644\u0645\u0639\u0627\u0645\u0644',
    title: '\u0631\u0628\u0637 \u0645\u0639\u0645\u0644\u0643 \u0628\u0622\u0644\u0627\u0641 \u0627\u0644\u0623\u0637\u0628\u0627\u0621 \u0641\u064A \u062F\u0643\u062A\u0648\u0631 \u062A\u0631\u064A\u0648',
    subtitle: '\u0627\u0644\u0637\u0644\u0628\u0627\u062A \u0628\u062A\u064A\u062C\u064A\u0644\u0643 \u0623\u0648\u0646\u0644\u0627\u064A\u0646\u060C \u0627\u0644\u0645\u0631\u064A\u0636 \u0628\u064A\u062D\u062C\u0632 \u0645\u0648\u0639\u062F\u0647\u060C \u0648\u0627\u0644\u0646\u062A\u0627\u064A\u062C \u0628\u062A\u0631\u062C\u0639 \u062A\u0644\u0642\u0627\u0626\u064A\u0627\u064B \u0644\u0633\u062C\u0644 \u0627\u0644\u0645\u0631\u064A\u0636',
    cta: '\u0633\u062C\u0651\u0644 \u0645\u0639\u0645\u0644\u0643 \u0627\u0644\u0622\u0646',
    ctaHref: '/ar/register/provider',
  },
  painPoints: [
    { icon: '\uD83D\uDCC4', title: '\u0637\u0644\u0628\u0627\u062A \u0648\u0631\u0642\u064A\u0629', description: '\u0627\u0644\u0637\u0628\u064A\u0628 \u0628\u064A\u0643\u062A\u0628 \u0648\u0631\u0642\u0629\u060C \u0627\u0644\u0645\u0631\u064A\u0636 \u0628\u064A\u062C\u064A\u0628\u0647\u0627\u060C \u0648\u0623\u062D\u064A\u0627\u0646\u0627\u064B \u0628\u062A\u062A\u0636\u064A\u0639 \u0641\u064A \u0627\u0644\u0637\u0631\u064A\u0642' },
    { icon: '\uD83D\uDCDE', title: '\u0625\u0628\u0644\u0627\u063A \u064A\u062F\u0648\u064A \u0628\u0627\u0644\u0646\u062A\u0627\u064A\u062C', description: '\u0645\u0648\u0638\u0641 \u0628\u064A\u062A\u0635\u0644 \u0628\u0643\u0644 \u0645\u0631\u064A\u0636 \u0639\u0644\u0649 \u062D\u062F\u0629 \u2014 \u0645\u0636\u064A\u0639\u0629 \u0648\u0642\u062A \u0648\u0623\u062D\u064A\u0627\u0646\u0627\u064B \u0628\u064A\u0641\u0648\u062A \u062D\u062F' },
    { icon: '\uD83C\uDFDD\uFE0F', title: '\u0627\u0646\u0641\u0635\u0627\u0644 \u0639\u0646 \u0627\u0644\u0645\u0646\u0638\u0648\u0645\u0629', description: '\u0627\u0644\u0637\u0628\u064A\u0628 \u0645\u0634 \u0639\u0627\u0631\u0641 \u0648\u0635\u0644\u062A \u0646\u062A\u0627\u064A\u062C\u0647 \u0648\u0644\u0627 \u0644\u0623 \u2014 \u0648\u0627\u0644\u0645\u0631\u064A\u0636 \u0641\u064A \u0627\u0644\u0645\u0646\u062A\u0635\u0641' },
  ],
  features: [
    { icon: '\uD83D\uDCCB', title: '\u0627\u0633\u062A\u0642\u0628\u0627\u0644 \u0637\u0644\u0628\u0627\u062A \u0631\u0642\u0645\u064A\u0629', description: '\u0627\u0644\u0637\u0644\u0628 \u0628\u064A\u062C\u064A\u0643 \u0645\u0646 \u0627\u0644\u0637\u0628\u064A\u0628 \u0645\u0628\u0627\u0634\u0631\u0629 \u0628\u0643\u0644 \u062A\u0641\u0627\u0635\u064A\u0644\u0647 \u2014 \u0645\u0641\u064A\u0634 \u0648\u0631\u0642' },
    { icon: '\uD83D\uDCC5', title: '\u062D\u062C\u0632 \u0645\u0648\u0627\u0639\u064A\u062F \u0645\u062A\u0643\u0627\u0645\u0644', description: '\u0627\u0644\u0645\u0631\u064A\u0636 \u064A\u062D\u062C\u0632 \u0645\u0648\u0639\u062F\u0647 \u0641\u064A \u0645\u0639\u0645\u0644\u0643 \u0645\u0646 \u062E\u0644\u0627\u0644 \u062F\u0643\u062A\u0648\u0631 \u062A\u0631\u064A\u0648 \u0645\u0628\u0627\u0634\u0631\u0629' },
    { icon: '\u26A1', title: '\u0625\u0631\u0633\u0627\u0644 \u0646\u062A\u0627\u064A\u062C \u062A\u0644\u0642\u0627\u0626\u064A', description: '\u0627\u0644\u0646\u062A\u064A\u062C\u0629 \u0628\u062A\u0631\u062C\u0639 \u0644\u0633\u062C\u0644 \u0627\u0644\u0645\u0631\u064A\u0636 \u0648\u0644\u0644\u0637\u0628\u064A\u0628 \u0623\u0648\u062A\u0648\u0645\u0627\u062A\u064A\u0643 \u2014 \u0645\u0641\u064A\u0634 \u0645\u0643\u0627\u0644\u0645\u0627\u062A' },
    { icon: '\uD83D\uDD17', title: '\u0631\u0628\u0637 \u0628\u0634\u0628\u0643\u0629 \u0627\u0644\u0623\u0637\u0628\u0627\u0621', description: '\u0643\u0644 \u0637\u0628\u064A\u0628 \u0645\u0633\u062C\u0651\u0644 \u0641\u064A \u062F\u0643\u062A\u0648\u0631 \u062A\u0631\u064A\u0648 \u0645\u0645\u0643\u0646 \u064A\u0628\u0639\u062A\u0644\u0643 \u0637\u0644\u0628\u0627\u062A \u0645\u0628\u0627\u0634\u0631\u0629' },
    { icon: '💰', title: 'فواتير وتحصيل', description: 'اعمل الفاتورة، سجّل الدفع كاش أو كارت أو تحويل بنكي، واطبع الإيصال' },
    { icon: '\uD83D\uDCCA', title: '\u062A\u0642\u0627\u0631\u064A\u0631 \u0627\u0644\u0623\u062F\u0627\u0621', description: '\u0639\u062F\u062F \u0627\u0644\u0637\u0644\u0628\u0627\u062A\u060C \u0648\u0642\u062A \u0627\u0644\u062A\u0633\u0644\u064A\u0645\u060C \u0648\u0627\u0644\u0625\u064A\u0631\u0627\u062F\u0627\u062A \u2014 \u0643\u0644\u0647 \u0641\u064A \u062A\u0642\u0631\u064A\u0631 \u0648\u0627\u062D\u062F' },
  ],
  steps: [
    { number: '\u0661', title: '\u0633\u062C\u0651\u0644 \u0645\u0639\u0645\u0644\u0643', description: '\u0623\u0636\u0641 \u0643\u062A\u0627\u0644\u0648\u062C \u0627\u0644\u062A\u062D\u0627\u0644\u064A\u0644 \u0648\u0623\u0633\u0639\u0627\u0631\u0643 \u2014 \u0645\u0646 \u0627\u0644\u0642\u0627\u0626\u0645\u0629 \u0627\u0644\u062C\u0627\u0647\u0632\u0629 \u0623\u0648 \u064A\u062F\u0648\u064A\u0627\u064B' },
    { number: '\u0662', title: '\u0641\u0639\u0651\u0644 \u0627\u0644\u0627\u0633\u062A\u0642\u0628\u0627\u0644', description: '\u0631\u064A\u0633\u0628\u0634\u0646 \u0627\u0644\u0645\u0639\u0645\u0644 \u064A\u0633\u062A\u0642\u0628\u0644 \u0627\u0644\u0637\u0644\u0628\u0627\u062A \u0645\u0646 \u0627\u0644\u0634\u0627\u0634\u0629 \u0645\u0628\u0627\u0634\u0631\u0629' },
    { number: '\u0663', title: '\u0627\u0644\u0646\u062A\u0627\u064A\u062C \u062A\u062A\u0633\u0644\u0651\u0645', description: '\u0627\u0631\u0641\u0639 \u0627\u0644\u0646\u062A\u064A\u062C\u0629 \u0648\u0647\u064A \u0628\u062A\u0631\u062C\u0639 \u0644\u0644\u0645\u0631\u064A\u0636 \u0648\u0627\u0644\u0637\u0628\u064A\u0628 \u062A\u0644\u0642\u0627\u0626\u064A\u0627\u064B' },
  ],
  proofStats: [
    { value: '35', label: 'نوع تحليل في الكتالوج' },
    { value: '0', label: '\u0648\u0631\u0642 \u0645\u0637\u0644\u0648\u0628' },
    { value: '4', label: 'أدوار للفريق، كل دور بصلاحياته' },
  ],
};

function LabSVG() {
  return (
    <svg
      viewBox="0 0 200 200"
      className="w-64 h-64 animate-[float_4s_ease-in-out_infinite]"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      {/* Test tube 1 */}
      <rect x="55" y="50" width="20" height="80" rx="10" fill="white" fillOpacity="0.15" stroke="#059669" strokeWidth="2" />
      <rect x="55" y="90" width="20" height="40" rx="10" fill="#059669" fillOpacity="0.4" />
      {/* Test tube 2 */}
      <rect x="90" y="40" width="20" height="90" rx="10" fill="white" fillOpacity="0.15" stroke="#059669" strokeWidth="2" />
      <rect x="90" y="85" width="20" height="45" rx="10" fill="#059669" fillOpacity="0.5" />
      {/* Test tube 3 */}
      <rect x="125" y="55" width="20" height="75" rx="10" fill="white" fillOpacity="0.15" stroke="#059669" strokeWidth="2" />
      <rect x="125" y="95" width="20" height="35" rx="10" fill="#059669" fillOpacity="0.3" />
      {/* Data dots flowing */}
      <circle cx="65" cy="150" r="4" fill="#059669" fillOpacity="0.8" />
      <circle cx="85" cy="160" r="3" fill="#059669" fillOpacity="0.6" />
      <circle cx="100" cy="155" r="5" fill="#059669" fillOpacity="0.7" />
      <circle cx="120" cy="165" r="3" fill="#059669" fillOpacity="0.5" />
      <circle cx="135" cy="150" r="4" fill="#059669" fillOpacity="0.8" />
      {/* Connecting lines */}
      <path d="M65 150 L85 160 L100 155 L120 165 L135 150" stroke="#059669" strokeWidth="1.5" strokeDasharray="3 3" fillOpacity="0" />
    </svg>
  );
}

export default function LabsPageAr() {
  return (
    <ProviderPageTemplate
      lang="ar"
      content={CONTENT}
      illustration={<LabSVG />}
      accentColor="#059669"
      accentClass="bg-emerald-600"
      accentLight="bg-emerald-50"
      accentText="text-emerald-700"
    />
  );
}
