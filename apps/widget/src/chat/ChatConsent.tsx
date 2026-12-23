import React from 'react';
import { CHAT_CONSENT as text } from '../../../../packages/shared/constants/consent';

interface ChatConsentProps {
  policyUrl: string;
  onAgree: () => void;
  primaryColor: string;
}

/** Asked before the first question, so nothing about the patient's health is sent without a yes. */
export function ChatConsent({ policyUrl, onAgree, primaryColor }: ChatConsentProps) {
  return (
    <div className="triaji-booking-form">
      <div className="triaji-form-title">{text.title.ar}</div>
      <div className="triaji-form-summary">
        {text.points.ar.map((point) => <div key={point}>• {point}</div>)}
        <a href={policyUrl} target="_blank" rel="noopener noreferrer">{text.policy.ar}</a>
      </div>
      <button type="button" className="triaji-form-submit" onClick={onAgree} style={{ backgroundColor: primaryColor }}>
        {text.agree.ar}
      </button>
      <a href="tel:123" className="triaji-form-error" style={{ fontSize: 15, fontWeight: 700, textAlign: 'center' }}>
        {text.emergency.ar}
      </a>
    </div>
  );
}
