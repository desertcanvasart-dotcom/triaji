export interface ExamLabResult {
  test_name: string;
  value: string;
  unit: string;
  reference_range: string | null;
  is_abnormal: boolean;
  date: string;
  lab_name: string | null;
  record_id: string;
}

const T = {
  title:    { ar: 'نتائج التحاليل', en: 'Lab results' },
  empty:    {
    ar: 'مفيش نتائج تحاليل متاحة للمريض ده. بتظهر هنا نتائج التحاليل اللي طلبتها، ونتائج المريض لو سمحلك تشوف سجله.',
    en: 'No lab results available for this patient. Results of tests you ordered appear here, plus the patient\u2019s own results if they shared their record with you.',
  },
  test:     { ar: 'التحليل', en: 'Test' },
  result:   { ar: 'النتيجة', en: 'Result' },
  range:    { ar: 'المعدل الطبيعي', en: 'Reference range' },
  abnormal: { ar: 'خارج المعدل', en: 'Out of range' },
  count:    { ar: 'خارج المعدل الطبيعي', en: 'out of range' },
};

/**
 * The patient's structured lab results on the exam page, grouped by report
 * (date + lab), abnormal values flagged. Read-only.
 */
export default function LabResultsCard({ results, lang }: { results: ExamLabResult[]; lang: 'ar' | 'en' }) {
  const t = (k: keyof typeof T) => T[k][lang];
  const locale = lang === 'ar' ? 'ar-EG' : 'en-GB';

  const groups = new Map<string, ExamLabResult[]>();
  for (const r of results) groups.set(r.record_id, [...(groups.get(r.record_id) ?? []), r]);
  const abnormal = results.filter((r) => r.is_abnormal).length;

  const day = (iso: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(iso)
      ? new Date(`${iso}T00:00:00Z`).toLocaleDateString(locale, { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' })
      : iso;

  return (
    <section className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-[#1A2F4A]">{t('title')}</h2>
        {abnormal > 0 && (
          <span className="rounded-full bg-red-50 px-3 py-1 text-xs font-medium text-red-700">
            {abnormal.toLocaleString(locale)} {t('count')}
          </span>
        )}
      </div>

      {results.length === 0 ? (
        <p className="text-sm text-gray-500">{t('empty')}</p>
      ) : (
        <div className="space-y-5">
          {[...groups.entries()].map(([id, rows]) => (
            <div key={id}>
              <p className="text-xs font-medium text-gray-500 mb-2">
                {[rows[0]?.date ? day(rows[0].date) : '', rows[0]?.lab_name].filter(Boolean).join(' · ')}
              </p>
              <div className="overflow-x-auto rounded-lg border border-gray-100">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 text-xs text-gray-500">
                    <tr>
                      <th className="px-3 py-2 text-start font-medium">{t('test')}</th>
                      <th className="px-3 py-2 text-start font-medium">{t('result')}</th>
                      <th className="px-3 py-2 text-start font-medium">{t('range')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {rows.map((r, i) => (
                      <tr key={i} className={r.is_abnormal ? 'bg-red-50/50' : undefined}>
                        <td className="px-3 py-2 text-gray-900">
                          <bdi>{r.test_name}</bdi>
                        </td>
                        <td className={`px-3 py-2 whitespace-nowrap ${r.is_abnormal ? 'font-bold text-red-700' : 'text-gray-900'}`}>
                          <bdi dir="ltr">
                            {r.value} {r.unit}
                          </bdi>
                          {r.is_abnormal && <span className="ms-2 text-[11px] font-medium">⚠ {t('abnormal')}</span>}
                        </td>
                        <td className="px-3 py-2 text-gray-500 whitespace-nowrap">
                          <bdi dir="ltr">{r.reference_range ?? '—'}</bdi>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
