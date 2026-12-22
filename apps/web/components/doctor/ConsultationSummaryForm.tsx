'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import ChoiceInput, { QuickPicks } from './ChoiceInput';

interface ConsultationSummaryFormData {
  historyAr: string;
  historyEn: string;
  examinationAr: string;
  examinationEn: string;
  assessmentAr: string;
  assessmentEn: string;
  planAr: string;
  planEn: string;
  followUpValue: number;
  followUpUnit: 'day' | 'week' | 'month';
}

interface ConsultationSummaryFormProps {
  onAutoSave: (data: ConsultationSummaryFormData) => void;
  onSubmit: (data: ConsultationSummaryFormData) => Promise<void>;
  loading: boolean;
  lang?: 'ar' | 'en';
  initialData?: Partial<ConsultationSummaryFormData>;
  /** Show the form at once instead of behind its own button. */
  defaultOpen?: boolean;
}

const FOLLOW_UP_UNITS: { value: ConsultationSummaryFormData['followUpUnit']; labelAr: string }[] = [
  { value: 'day', labelAr: 'يوم' },
  { value: 'week', labelAr: 'أسبوع' },
  { value: 'month', labelAr: 'شهر' },
];

const FOLLOW_UP_PICKS = [
  { value: '3 day', label: '3 أيام' },
  { value: '1 week', label: 'أسبوع' },
  { value: '10 day', label: '10 أيام' },
  { value: '2 week', label: 'أسبوعين' },
  { value: '1 month', label: 'شهر' },
  { value: '3 month', label: '3 شهور' },
  { value: '6 month', label: '6 شهور' },
];

const inputClass =
  'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm font-cairo focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500';
const labelClass = 'block text-sm font-medium text-gray-700 font-cairo mb-1';
const textareaClass = `${inputClass} min-h-[100px] resize-y`;

export default function ConsultationSummaryForm({
  onAutoSave,
  onSubmit,
  loading,
  lang = 'ar',
  initialData,
  defaultOpen = false,
}: ConsultationSummaryFormProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [historyAr, setHistoryAr] = useState(initialData?.historyAr ?? '');
  const [historyEn, setHistoryEn] = useState(initialData?.historyEn ?? '');
  const [examinationAr, setExaminationAr] = useState(initialData?.examinationAr ?? '');
  const [examinationEn, setExaminationEn] = useState(initialData?.examinationEn ?? '');
  const [assessmentAr, setAssessmentAr] = useState(initialData?.assessmentAr ?? '');
  const [assessmentEn, setAssessmentEn] = useState(initialData?.assessmentEn ?? '');
  const [planAr, setPlanAr] = useState(initialData?.planAr ?? '');
  const [planEn, setPlanEn] = useState(initialData?.planEn ?? '');
  const [followUpValue, setFollowUpValue] = useState(initialData?.followUpValue ?? 0);
  const [followUpUnit, setFollowUpUnit] = useState<ConsultationSummaryFormData['followUpUnit']>(
    initialData?.followUpUnit ?? 'day'
  );
  const [saved, setSaved] = useState(false);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const getFormData = useCallback((): ConsultationSummaryFormData => ({
    historyAr,
    historyEn,
    examinationAr,
    examinationEn,
    assessmentAr,
    assessmentEn,
    planAr,
    planEn,
    followUpValue,
    followUpUnit,
  }), [
    historyAr, historyEn, examinationAr, examinationEn,
    assessmentAr, assessmentEn, planAr, planEn,
    followUpValue, followUpUnit,
  ]);

  // Debounced auto-save
  useEffect(() => {
    if (!open) return;

    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }

    debounceRef.current = setTimeout(() => {
      onAutoSave(getFormData());
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    }, 2000);

    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
    };
  }, [
    open, historyAr, historyEn, examinationAr, examinationEn,
    assessmentAr, assessmentEn, planAr, planEn,
    followUpValue, followUpUnit, onAutoSave, getFormData,
  ]);

  const handleSave = () => {
    onAutoSave(getFormData());
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleSubmit = async () => {
    await onSubmit(getFormData());
  };

  return (
    <div className="rounded-xl border border-gray-200 overflow-hidden" dir="rtl">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className={`w-full flex items-center justify-between px-5 py-4 text-right font-cairo font-semibold text-base transition-colors ${
          open ? 'bg-white text-teal-700' : 'bg-gray-50 text-gray-800 hover:bg-gray-100'
        }`}
      >
        <span>{open ? '➖ إغلاق' : '➕ ملاحظات وملخص الكشف'}</span>
        {saved && (
          <span className="text-xs text-teal-600 font-normal">تم الحفظ تلقائيًا</span>
        )}
      </button>

      {open && (
        <div className="p-5 space-y-6 bg-white">
          {/* History */}
          <div>
            <h3 className="font-cairo font-semibold text-gray-800 mb-3">
              الشكوى والتاريخ / History
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>بالعربي</label>
                <ChoiceInput
                  kind="history"
                  side="ar"
                  lang={lang}
                  value={historyAr}
                  onChange={setHistoryAr}
                  pair={historyEn}
                  onPairChange={setHistoryEn}
                  multiline
                  dir="rtl"
                  className={textareaClass}
                  placeholder="الشكوى الرئيسية والتاريخ المرضي..."
                />
              </div>
              <div>
                <label className={`${labelClass} text-left`}>In English</label>
                <ChoiceInput
                  kind="history"
                  side="en"
                  lang={lang}
                  value={historyEn}
                  onChange={setHistoryEn}
                  pair={historyAr}
                  onPairChange={setHistoryAr}
                  multiline
                  dir="ltr"
                  className={`${textareaClass} text-left`}
                  placeholder="Chief complaint and medical history..."
                />
              </div>
            </div>
          </div>

          {/* Examination */}
          <div>
            <h3 className="font-cairo font-semibold text-gray-800 mb-3">
              نتائج الفحص / Examination Findings
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>بالعربي</label>
                <ChoiceInput
                  kind="examination"
                  side="ar"
                  lang={lang}
                  value={examinationAr}
                  onChange={setExaminationAr}
                  pair={examinationEn}
                  onPairChange={setExaminationEn}
                  multiline
                  dir="rtl"
                  className={textareaClass}
                  placeholder="نتائج الفحص السريري..."
                />
              </div>
              <div>
                <label className={`${labelClass} text-left`}>In English</label>
                <ChoiceInput
                  kind="examination"
                  side="en"
                  lang={lang}
                  value={examinationEn}
                  onChange={setExaminationEn}
                  pair={examinationAr}
                  onPairChange={setExaminationAr}
                  multiline
                  dir="ltr"
                  className={`${textareaClass} text-left`}
                  placeholder="Clinical examination findings..."
                />
              </div>
            </div>
          </div>

          {/* Assessment */}
          <div>
            <h3 className="font-cairo font-semibold text-gray-800 mb-3">
              التشخيص المبدئي / Assessment
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>بالعربي</label>
                <ChoiceInput
                  kind="diagnosis"
                  side="ar"
                  lang={lang}
                  value={assessmentAr}
                  onChange={setAssessmentAr}
                  pair={assessmentEn}
                  onPairChange={setAssessmentEn}
                  dir="rtl"
                  className={inputClass}
                  placeholder="التشخيص المبدئي..."
                />
              </div>
              <div>
                <label className={`${labelClass} text-left`}>In English</label>
                <ChoiceInput
                  kind="diagnosis"
                  side="en"
                  lang={lang}
                  value={assessmentEn}
                  onChange={setAssessmentEn}
                  pair={assessmentAr}
                  onPairChange={setAssessmentAr}
                  dir="ltr"
                  className={`${inputClass} text-left`}
                  placeholder="Initial assessment..."
                />
              </div>
            </div>
          </div>

          {/* Plan */}
          <div>
            <h3 className="font-cairo font-semibold text-gray-800 mb-3">
              خطة العلاج / Plan
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>بالعربي</label>
                <ChoiceInput
                  kind="plan"
                  side="ar"
                  lang={lang}
                  value={planAr}
                  onChange={setPlanAr}
                  pair={planEn}
                  onPairChange={setPlanEn}
                  multiline
                  dir="rtl"
                  className={textareaClass}
                  placeholder="خطة العلاج والمتابعة..."
                />
              </div>
              <div>
                <label className={`${labelClass} text-left`}>In English</label>
                <ChoiceInput
                  kind="plan"
                  side="en"
                  lang={lang}
                  value={planEn}
                  onChange={setPlanEn}
                  pair={planAr}
                  onPairChange={setPlanAr}
                  multiline
                  dir="ltr"
                  className={`${textareaClass} text-left`}
                  placeholder="Treatment and follow-up plan..."
                />
              </div>
            </div>
          </div>

          {/* Follow-up */}
          <div>
            <label className={labelClass}>موعد المتابعة</label>
            <div className="flex items-center gap-3">
              <input
                type="number"
                min={0}
                className={`${inputClass} w-24`}
                value={followUpValue || ''}
                onChange={(e) => setFollowUpValue(Number(e.target.value))}
              />
              <select
                className={`${inputClass} w-32`}
                value={followUpUnit}
                onChange={(e) =>
                  setFollowUpUnit(e.target.value as ConsultationSummaryFormData['followUpUnit'])
                }
              >
                {FOLLOW_UP_UNITS.map((u) => (
                  <option key={u.value} value={u.value}>
                    {u.labelAr}
                  </option>
                ))}
              </select>
            </div>
            <QuickPicks
              options={FOLLOW_UP_PICKS}
              value={`${followUpValue} ${followUpUnit}`}
              onPick={(v) => {
                const [n, unit] = v.split(' ');
                setFollowUpValue(Number(n));
                setFollowUpUnit(unit as typeof followUpUnit);
              }}
            />
          </div>

          {/* Actions */}
          <div className="flex flex-col sm:flex-row gap-3 pt-4 border-t border-gray-200">
            <button
              type="button"
              onClick={handleSave}
              disabled={loading}
              className="flex-1 rounded-lg border-2 border-teal-600 text-teal-600 py-2.5 font-cairo font-semibold text-sm hover:bg-teal-50 transition-colors disabled:opacity-50"
            >
              {saved ? 'تم الحفظ' : 'حفظ الملاحظات'}
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={loading}
              className="flex-1 rounded-lg bg-teal-600 text-white py-2.5 font-cairo font-semibold text-sm hover:bg-teal-700 transition-colors disabled:opacity-50"
            >
              {loading ? 'جاري الإرسال...' : 'إرسال نسخة للمريض'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
