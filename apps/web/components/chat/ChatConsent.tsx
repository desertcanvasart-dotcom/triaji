import type { Lang } from '@triaji/shared/i18n';
import { CHAT_CONSENT as text } from '@triaji/shared/constants/consent';

/** Asked before the first question, so nothing about the patient's health is sent without a yes. */
export default function ChatConsent({ lang, onAgree }: { lang: Lang; onAgree: () => void }) {
  return (
    <section aria-labelledby="chat-consent" className="bg-white rounded-3xl shadow-raised ring-1 ring-teal-100 p-6 max-w-md mx-auto">
      <h2 id="chat-consent" className="text-lg font-bold text-gray-900">{text.title[lang]}</h2>
      <ul className="mt-3 space-y-2 list-disc ps-5 text-gray-700 leading-relaxed">
        {text.points[lang].map((point) => <li key={point}>{point}</li>)}
      </ul>
      <a href={`/${lang}/privacy`} target="_blank" rel="noopener noreferrer"
        className="inline-block mt-3 text-sm text-teal-700 underline underline-offset-2">
        {text.policy[lang]}
      </a>
      <button type="button" onClick={onAgree}
        className="mt-5 w-full bg-teal-600 text-white font-bold py-3 rounded-xl hover:bg-teal-700">
        {text.agree[lang]}
      </button>
      <a href="tel:123" className="mt-4 block rounded-xl bg-red-50 border border-red-200 py-3 text-center font-semibold text-red-700">
        {text.emergency[lang]}
      </a>
    </section>
  );
}
