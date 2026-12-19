import SetDocumentLocale from '@/components/i18n/SetDocumentLocale';
import FloatingLanguageSwitch from '@/components/shared/FloatingLanguageSwitch';

export default function ArabicLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SetDocumentLocale lang="ar" dir="rtl" />
      {children}
      <FloatingLanguageSwitch lang="ar" />
    </>
  );
}
