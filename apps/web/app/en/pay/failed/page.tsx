'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { t } from '@triaji/shared/i18n/strings';

function FailedContent() {
  const searchParams = useSearchParams();
  const reference = searchParams.get('reference') ?? '';
  const lang = 'en';

  return (
    <div
      dir="ltr"
      className="min-h-screen flex items-center justify-center px-4 bg-canvas bg-[radial-gradient(ellipse_at_top,rgb(23_153_143/0.16),transparent_55%)]"
      style={{
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
    >
      <div className="bg-white rounded-2xl shadow-card p-6 w-full max-w-md text-center">
        {/* Red X */}
        <div className="w-20 h-20 bg-rose-100 rounded-full flex items-center justify-center mx-auto mb-5">
          <svg className="w-10 h-10 text-rose-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </div>

        <h1 className="text-2xl font-bold text-gray-900 mb-2">
          {t('payment.payFailed', lang)}
        </h1>

        <p className="text-gray-600 text-base mb-6">
          {t('payment.errorOccurred', lang)}
        </p>

        {/* Try again — back to checkout */}
        {reference ? (
          <a
            href={`/en/pay/${reference}`}
            className="block w-full bg-rose-600 text-white font-semibold rounded-xl py-3 text-center min-h-[44px] flex items-center justify-center active:bg-rose-700 transition-colors"
          >
            {t('payment.tryAgain', lang)}
          </a>
        ) : (
          <a
            href="/en"
            className="block w-full bg-teal-600 text-white font-semibold rounded-xl py-3 text-center min-h-[44px] flex items-center justify-center active:bg-teal-700 transition-colors"
          >
            {t('payment.backToHome', lang)}
          </a>
        )}
      </div>
    </div>
  );
}

export default function EnglishPayFailedPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-canvas bg-[radial-gradient(ellipse_at_top,rgb(23_153_143/0.16),transparent_55%)]">
          <div className="w-10 h-10 border-4 border-teal-500 border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <FailedContent />
    </Suspense>
  );
}
