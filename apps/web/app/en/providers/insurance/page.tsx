import { marketingMetadata } from '@/lib/seo';

export const metadata = marketingMetadata('en', 'providers/insurance');

import ProviderPageTemplate from '@/components/providers/ProviderPageTemplate';
import type { ProviderContent } from '@/components/providers/ProviderPageTemplate';

const CONTENT: ProviderContent = {
  hero: {
    badge: 'For Insurance Companies',
    title: 'One place to review policies, pre-approvals and claims',
    subtitle: 'The DoctorTrio insurer panel is ready for your team. Sending requests to it from clinics, labs and pharmacies is not available yet: we will set it up with the first insurers who join.',
    cta: 'Email us',
    ctaHref: 'mailto:support@doctortrio.online?subject=Insurance%20company',
  },
  painPoints: [
    { icon: '📞', title: 'Manual Policy Verification', description: 'The clinic calls to verify — and sometimes the line is busy while the patient waits' },
    { icon: '📄', title: 'Paper-Based Claims', description: 'Piles of paper invoices requiring manual review — slow and error-prone' },
    { icon: '🏝️', title: 'Disconnected from Providers', description: 'No unified channel with hospitals, clinics, and labs' },
  ],
  solutionTitle: 'What the panel does today',
  features: [
    { icon: '🪪', title: 'Policy review', description: 'Your team checks a member\'s policy, marks it active, suspended or expired, and records the cover and yearly limit' },
    { icon: '📋', title: 'Pre-approvals', description: 'Approve, approve in part or decline, with the time left to answer shown on every request' },
    { icon: '📄', title: 'Claims', description: 'Approve, approve in part or reject with a reason, and answer appeals' },
    { icon: '💰', title: 'Payment records', description: 'See what you owe each provider and record one payment for several claims. The transfer itself happens outside DoctorTrio' },
    { icon: '📊', title: 'Dashboard', description: 'What is waiting for an answer, urgent pre-approvals, and the last 7 days of claims' },
    { icon: '👥', title: 'Team roles', description: 'Separate access for administrators, reviewers and finance' },
  ],
  steps: [
    { number: '1', title: 'Email us', description: 'Tell us about your company and how you work with providers today' },
    { number: '2', title: 'See the panel', description: 'We show it to your team with sample data' },
    { number: '3', title: 'Agree the first trial', description: 'We agree together what to connect first and with which clinic' },
  ],
  closing: {
    title: 'Interested in being one of the first insurers?',
    subtitle: 'Need something the panel does not do yet, such as a link to your own system? Write to support@doctortrio.online and we will tell you what is possible.',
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

export default function InsurancePageEn() {
  return (
    <ProviderPageTemplate
      lang="en"
      content={CONTENT}
      illustration={<InsuranceSVG />}
      accentColor="#B45309"
      accentClass="bg-amber-800"
      accentLight="bg-amber-50"
      accentText="text-amber-800"
    />
  );
}
