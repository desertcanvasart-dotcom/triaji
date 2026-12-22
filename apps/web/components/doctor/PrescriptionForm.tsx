'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import InteractionAlert from './InteractionAlert';
import InteractionBadge from './InteractionBadge';
import ChoiceInput, { QuickPicks } from './ChoiceInput';
import { DRUG_STRENGTHS } from '@/lib/doctor/choices/drugs';
import PaediatricDoseCalculator, { type CopyDosePayload } from './PaediatricDoseCalculator';
import PrescriptionTemplates, { type TemplateDraft } from './PrescriptionTemplates';
import type { PrescriptionTemplate, TemplateMedication } from '@/lib/doctor/prescription-templates';
import type { CheckResult, InteractionOverride } from '@triaji/shared/types';

// ─── Types ───────────────────────────────────────────────────────────────────

interface MedicationRow {
  id: string;
  drugNameAr: string;
  drugNameEn: string;
  dose: string;
  route: TemplateMedication['route'];
  frequencyAr: string;
  frequencyEn: string;
  durationAr: string;
  durationEn: string;
  instructionsAr: string;
  instructionsEn: string;
}

interface PrescriptionFormData {
  diagnosisAr: string;
  diagnosisEn: string;
  medications: MedicationRow[];
  pharmacistNotes: string;
  followUpValue: number;
  followUpUnit: 'day' | 'week' | 'month';
  /** Days of sick leave to print on the prescription; 0 = none. */
  sickLeaveDays: number;
  overrides?: InteractionOverride[];
}

interface PrescriptionFormProps {
  onPreview: (data: PrescriptionFormData) => void;
  onSubmit: (data: PrescriptionFormData) => Promise<void>;
  loading: boolean;
  patientId?: string;
  doctorAccountId?: string;
  /** Existing patient medications from patient_medications table */
  patientMedications?: { drugNameAr: string; drugNameEn: string | null }[];
  lang?: 'ar' | 'en';
  /** Paediatric patient info — if provided, shows dose calculator */
  isPaediatric?: boolean;
  patientWeightKg?: number;
  patientAgeMonths?: number;
  /** Show the form at once instead of behind its own button. */
  defaultOpen?: boolean;
}

// ─── Constants ───────────────────────────────────────────────────────────────

const ROUTE_OPTIONS: { value: MedicationRow['route']; labelAr: string }[] = [
  { value: 'oral', labelAr: 'فموي' },
  { value: 'injection', labelAr: 'حقن' },
  { value: 'topical', labelAr: 'موضعي' },
  { value: 'inhaled', labelAr: 'استنشاق' },
  { value: 'sublingual', labelAr: 'تحت اللسان' },
  { value: 'eye', labelAr: 'نقط / مرهم عين' },
  { value: 'ear', labelAr: 'نقط أذن' },
  { value: 'nasal', labelAr: 'أنف' },
  { value: 'rectal', labelAr: 'شرجي' },
  { value: 'vaginal', labelAr: 'مهبلي' },
];

const FOLLOW_UP_UNITS: { value: PrescriptionFormData['followUpUnit']; labelAr: string }[] = [
  { value: 'day', labelAr: 'يوم' },
  { value: 'week', labelAr: 'أسبوع' },
  { value: 'month', labelAr: 'شهر' },
];

const ALL_STRENGTHS = new Set(Object.values(DRUG_STRENGTHS).flat());

const FOLLOW_UP_PICKS = [
  { value: '3 day', label: '3 أيام' },
  { value: '1 week', label: 'أسبوع' },
  { value: '10 day', label: '10 أيام' },
  { value: '2 week', label: 'أسبوعين' },
  { value: '1 month', label: 'شهر' },
  { value: '3 month', label: '3 شهور' },
  { value: '6 month', label: '6 شهور' },
];

function createEmptyMedication(): MedicationRow {
  return {
    id: crypto.randomUUID(),
    drugNameAr: '',
    drugNameEn: '',
    dose: '',
    route: 'oral',
    frequencyAr: '',
    frequencyEn: '',
    durationAr: '',
    durationEn: '',
    instructionsAr: '',
    instructionsEn: '',
  };
}

const inputClass =
  'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm font-cairo focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500';
const labelClass = 'block text-sm font-medium text-gray-700 font-cairo mb-1';

// ─── Strings ────────────────────────────────────────────────────────────────

const STRINGS = {
  checkingInteractions: { ar: 'جاري فحص التفاعلات الدوائية...', en: 'Checking drug interactions...' },
  checkFailed: { ar: 'تعذر التحقق من التفاعلات — راجع مرجعاً دوائياً', en: 'Interaction check unavailable — consult a drug reference' },
  noInteractions: { ar: 'لا توجد تفاعلات دوائية معروفة', en: 'No known drug interactions' },
  confirmReplace: {
    ar: 'هيتم استبدال الروشتة اللي كتبتها بالقالب. تكمل؟',
    en: 'This replaces the prescription you have written with the template. Continue?',
  },
  paedTemplateWarning: {
    ar: 'تم تطبيق قالب — راجع كل الجرعات حسب وزن وسن الطفل قبل الحفظ.',
    en: 'Template applied — review every dose against the child’s weight and age before saving.',
  },
  strengths: { ar: 'تركيزات الدواء ده (إنت اللي بتحدد الجرعة)', en: 'Strengths of this medicine (you decide the dose)' },
  sickLeave: { ar: 'إجازة مرضية (أيام)', en: 'Sick leave (days)' },
  sickLeaveHint: { ar: 'سيبها فاضية لو مفيش إجازة. بتتطبع على الروشتة.', en: 'Leave empty for none. Printed on the prescription.' },
  saveBlocked: {
    ar: 'لا يمكن الحفظ: يوجد تفاعل دوائي خطير بدون سبب للمتابعة',
    en: 'Cannot save: serious drug interaction without override reason',
  },
} as const;

// ─── Component ──────────────────────────────────────────────────────────────

export default function PrescriptionForm({
  onPreview,
  onSubmit,
  loading,
  patientId,
  doctorAccountId,
  patientMedications = [],
  lang = 'ar',
  isPaediatric = false,
  patientWeightKg,
  patientAgeMonths,
  defaultOpen = false,
}: PrescriptionFormProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [showDoseCalc, setShowDoseCalc] = useState(false);
  const [diagnosisAr, setDiagnosisAr] = useState('');
  const [diagnosisEn, setDiagnosisEn] = useState('');
  const [medications, setMedications] = useState<MedicationRow[]>([createEmptyMedication()]);
  const [pharmacistNotes, setPharmacistNotes] = useState('');
  const [followUpValue, setFollowUpValue] = useState(0);
  const [followUpUnit, setFollowUpUnit] = useState<PrescriptionFormData['followUpUnit']>('day');
  const [sickLeaveDays, setSickLeaveDays] = useState(0);

  // ── Interaction State ──────────────────────────────────────────────────────
  const [interactionResults, setInteractionResults] = useState<Record<string, CheckResult>>({});
  const [interactionLoading, setInteractionLoading] = useState<Record<string, boolean>>({});
  const [interactionErrors, setInteractionErrors] = useState<Record<string, boolean>>({});
  const [overrides, setOverrides] = useState<Record<string, { drugA: string; drugB: string; severity: string; reason: string }>>({});
  const [acknowledgements, setAcknowledgements] = useState<Record<string, boolean>>({});
  const checkAbortControllers = useRef<Record<string, AbortController>>({});
  // Rows filled in by a template still need their interaction check, which can
  // only run once those rows are in state (it reads the other medications).
  const pendingTemplateChecks = useRef<string[] | null>(null);
  const [templateAppliedForChild, setTemplateAppliedForChild] = useState(false);

  // ── Helpers ────────────────────────────────────────────────────────────────

  const getFormData = useCallback((): PrescriptionFormData => {
    // Collect overrides into InteractionOverride[]
    const overrideList: InteractionOverride[] = Object.values(overrides).map((o) => ({
      drugA: o.drugA,
      drugB: o.drugB,
      severity: o.severity as InteractionOverride['severity'],
      overrideReasonAr: o.reason,
    }));

    return {
      diagnosisAr,
      diagnosisEn,
      medications,
      pharmacistNotes,
      followUpValue,
      followUpUnit,
      sickLeaveDays,
      overrides: overrideList.length > 0 ? overrideList : undefined,
    };
  }, [diagnosisAr, diagnosisEn, medications, pharmacistNotes, followUpValue, followUpUnit, sickLeaveDays, overrides]);

  // ── Check if save is blocked ──────────────────────────────────────────────

  const hasMedWithUnresolvedBlocker = useCallback((): boolean => {
    for (const med of medications) {
      const result = interactionResults[med.id];
      if (!result?.hasBlocker) continue;

      // Check if all blocking interactions for this med have overrides
      const blockers = result.interactions.filter(
        (i) => i.severity === 'contraindicated' || i.severity === 'major'
      );

      for (const blocker of blockers) {
        const key = `${med.id}:${blocker.drugA}-${blocker.drugB}`;
        if (!overrides[key]) return true;
      }
    }
    return false;
  }, [medications, interactionResults, overrides]);

  // ── Interaction Check ──────────────────────────────────────────────────────

  const checkInteractions = useCallback(
    async (medId: string, drugNameAr: string, drugNameEn: string) => {
      if (!drugNameAr && !drugNameEn) return;
      // The check route identifies the doctor from the session; it only needs the patient.
      if (!patientId) return;

      // Abort any previous check for this row
      if (checkAbortControllers.current[medId]) {
        checkAbortControllers.current[medId].abort();
      }
      const controller = new AbortController();
      checkAbortControllers.current[medId] = controller;

      // Build existingDrugs: patient_medications + other drugs in current prescription
      const existingDrugs = [
        ...patientMedications.map((m) => ({
          nameAr: m.drugNameAr,
          nameEn: m.drugNameEn,
        })),
        ...medications
          .filter((m) => m.id !== medId && (m.drugNameAr || m.drugNameEn))
          .map((m) => ({
            nameAr: m.drugNameAr,
            nameEn: m.drugNameEn || null,
          })),
      ];

      if (existingDrugs.length === 0) return;

      setInteractionLoading((prev) => ({ ...prev, [medId]: true }));
      setInteractionErrors((prev) => ({ ...prev, [medId]: false }));

      try {
        const res = await fetch('/api/interactions/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            newDrug: { nameAr: drugNameAr, nameEn: drugNameEn || null },
            existingDrugs,
            patientId,
            doctorAccountId,
          }),
          signal: controller.signal,
        });

        if (!res.ok) throw new Error('Check failed');
        const result: CheckResult = await res.json();
        setInteractionResults((prev) => ({ ...prev, [medId]: result }));
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') return;
        setInteractionErrors((prev) => ({ ...prev, [medId]: true }));
      } finally {
        setInteractionLoading((prev) => ({ ...prev, [medId]: false }));
      }
    },
    [patientId, doctorAccountId, patientMedications, medications]
  );

  // ── Medication CRUD ───────────────────────────────────────────────────────

  const updateMedication = (id: string, field: keyof MedicationRow, value: string) => {
    setMedications((prev) =>
      prev.map((m) => (m.id === id ? { ...m, [field]: value } : m))
    );
  };

  const removeMedication = (id: string) => {
    setMedications((prev) => prev.filter((m) => m.id !== id));
    // Clean up interaction state for removed row
    setInteractionResults((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setInteractionLoading((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setInteractionErrors((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    // Clean up overrides for this med
    setOverrides((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(next)) {
        if (key.startsWith(`${id}:`)) delete next[key];
      }
      return next;
    });
    setAcknowledgements((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(next)) {
        if (key.startsWith(`${id}:`)) delete next[key];
      }
      return next;
    });
  };

  // ── Templates ─────────────────────────────────────────────────────────────

  const hasNamedMedication = medications.some((m) => m.drugNameAr.trim() || m.drugNameEn.trim());

  const getTemplateDraft = (): TemplateDraft => ({
    diagnosis_ar: diagnosisAr,
    diagnosis_en: diagnosisEn,
    medications: medications
      .filter((m) => m.drugNameAr.trim() || m.drugNameEn.trim())
      .map(({ id: _id, ...rest }) => rest),
    pharmacist_notes: pharmacistNotes,
    follow_up_value: followUpValue,
    follow_up_unit: followUpUnit,
  });

  const applyTemplate = (template: PrescriptionTemplate): boolean => {
    const hasContent = hasNamedMedication || diagnosisAr.trim() || diagnosisEn.trim();
    if (hasContent && !window.confirm(STRINGS.confirmReplace[lang])) return false;

    // Drop every trace of the previous rows' interaction checks and overrides.
    Object.values(checkAbortControllers.current).forEach((c) => c.abort());
    checkAbortControllers.current = {};
    setInteractionResults({});
    setInteractionLoading({});
    setInteractionErrors({});
    setOverrides({});
    setAcknowledgements({});

    const rows: MedicationRow[] = template.medications.map((m) => ({ ...createEmptyMedication(), ...m }));
    setDiagnosisAr(template.diagnosis_ar ?? '');
    setDiagnosisEn(template.diagnosis_en ?? '');
    setMedications(rows.length > 0 ? rows : [createEmptyMedication()]);
    setPharmacistNotes(template.pharmacist_notes ?? '');
    setFollowUpValue(template.follow_up_value ?? 0);
    setFollowUpUnit(template.follow_up_unit ?? 'day');
    pendingTemplateChecks.current = rows.map((r) => r.id);
    setTemplateAppliedForChild(isPaediatric);
    return true;
  };

  useEffect(() => {
    const ids = pendingTemplateChecks.current;
    if (!ids || !ids.every((id) => medications.some((m) => m.id === id))) return;
    pendingTemplateChecks.current = null;
    for (const med of medications) {
      if (ids.includes(med.id)) checkInteractions(med.id, med.drugNameAr, med.drugNameEn);
    }
  }, [medications, checkInteractions]);

  const addMedication = () => {
    setMedications((prev) => [...prev, createEmptyMedication()]);
  };

  // ── Strengths of the chosen medicine, offered in its dose list ────────────

  // Adult packs: a child's dose comes from the calculator, not from the box.
  const strengthsFor = (med: MedicationRow) => {
    const list = isPaediatric ? [] : (DRUG_STRENGTHS[med.drugNameEn.trim().toLowerCase()] ?? []);
    return { title: STRINGS.strengths[lang], choices: list.map((s) => ({ ar: s, en: '' })) };
  };

  // ── Drug name blur handler ────────────────────────────────────────────────

  const handleDrugBlur = (med: MedicationRow) => {
    if (med.drugNameAr || med.drugNameEn) {
      checkInteractions(med.id, med.drugNameAr, med.drugNameEn);
    }
  };

  const handleDrugPick = (med: MedicationRow, c: { ar: string; en: string }) => {
    // A strength picked for the previous medicine must not stay on this one.
    if (c.en !== med.drugNameEn && ALL_STRENGTHS.has(med.dose)) updateMedication(med.id, 'dose', '');
    checkInteractions(med.id, c.ar, c.en);
  };

  // ── Interaction callbacks ─────────────────────────────────────────────────

  const handleRemoveDrug = (medId: string, _drugName: string) => {
    removeMedication(medId);
  };

  const handleOverride = (medId: string, drugA: string, drugB: string, severity: string, reason: string) => {
    const key = `${medId}:${drugA}-${drugB}`;
    setOverrides((prev) => ({
      ...prev,
      [key]: { drugA, drugB, severity, reason },
    }));
  };

  const handleAcknowledge = (medId: string, drugName: string) => {
    const key = `${medId}:${drugName}`;
    setAcknowledgements((prev) => ({ ...prev, [key]: true }));
  };

  // ── Submit / Preview ──────────────────────────────────────────────────────

  const handlePreview = () => {
    onPreview(getFormData());
  };

  const handleSubmit = async () => {
    await onSubmit(getFormData());
  };

  const saveBlocked = hasMedWithUnresolvedBlocker();

  // ── Dose calculator copy handler ────────────────────────────────────────

  const handleCopyFromDoseCalc = useCallback((payload: CopyDosePayload) => {
    // Find the first empty medication row, or add a new one
    const emptyRow = medications.find((m) => !m.drugNameAr && !m.drugNameEn);
    if (emptyRow) {
      setMedications((prev) =>
        prev.map((m) =>
          m.id === emptyRow.id
            ? {
                ...m,
                drugNameAr: payload.drugNameAr,
                drugNameEn: payload.drugNameEn,
                dose: payload.dose,
                frequencyAr: payload.frequencyAr,
                frequencyEn: payload.frequencyEn,
              }
            : m
        )
      );
    } else {
      setMedications((prev) => [
        ...prev,
        {
          ...createEmptyMedication(),
          drugNameAr: payload.drugNameAr,
          drugNameEn: payload.drugNameEn,
          dose: payload.dose,
          frequencyAr: payload.frequencyAr,
          frequencyEn: payload.frequencyEn,
        },
      ]);
    }
    setShowDoseCalc(false);
  }, [medications]);

  return (
    <div className="rounded-xl border border-gray-200 overflow-hidden" dir="rtl">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className={`w-full flex items-center justify-between px-5 py-4 text-right font-cairo font-semibold text-base transition-colors ${
          open ? 'bg-white text-teal-700' : 'bg-gray-50 text-gray-800 hover:bg-gray-100'
        }`}
      >
        <span>{open ? '--- إغلاق' : '+++ كتابة روشتة'}</span>
      </button>

      {open && (
        <div className="p-5 space-y-6 bg-white">
          {/* Paediatric dose calculator button */}
          {isPaediatric && patientWeightKg && patientAgeMonths && (
            <div>
              <button
                type="button"
                onClick={() => setShowDoseCalc(!showDoseCalc)}
                className="flex items-center gap-2 text-sm font-semibold text-teal-700 bg-teal-50 border border-teal-200 rounded-lg px-4 py-2.5 hover:bg-teal-100 transition-colors font-cairo w-full justify-center"
              >
                <span>🧮</span>
                <span>{lang === 'ar' ? 'حاسبة جرعة الأطفال' : 'Paediatric Dose Calculator'}</span>
              </button>

              {showDoseCalc && (
                <div className="mt-3">
                  <PaediatricDoseCalculator
                    weightKg={patientWeightKg}
                    ageMonths={patientAgeMonths}
                    lang={lang}
                    onCopyToPrescription={handleCopyFromDoseCalc}
                  />
                </div>
              )}
            </div>
          )}

          {/* Saved templates */}
          <PrescriptionTemplates
            lang={lang}
            getDraft={getTemplateDraft}
            canSave={hasNamedMedication}
            onApply={applyTemplate}
          />

          {templateAppliedForChild && (
            <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-800 font-cairo">
              ⚠️ {STRINGS.paedTemplateWarning[lang]}
            </div>
          )}

          {/* Diagnosis */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>التشخيص بالعربي</label>
              <ChoiceInput
                kind="diagnosis"
                side="ar"
                lang={lang}
                value={diagnosisAr}
                onChange={setDiagnosisAr}
                pair={diagnosisEn}
                onPairChange={setDiagnosisEn}
                dir="rtl"
                className={inputClass}
                placeholder="مثال: التهاب اللوزتين الحاد"
              />
            </div>
            <div>
              <label className={`${labelClass} text-left`}>Diagnosis in English</label>
              <ChoiceInput
                kind="diagnosis"
                side="en"
                lang={lang}
                value={diagnosisEn}
                onChange={setDiagnosisEn}
                pair={diagnosisAr}
                onPairChange={setDiagnosisAr}
                dir="ltr"
                className={`${inputClass} text-left`}
                placeholder="e.g. Acute tonsillitis"
              />
            </div>
          </div>

          {/* Medications */}
          <div className="space-y-4">
            <h3 className="font-cairo font-semibold text-gray-800">الأدوية</h3>
            {medications.map((med, index) => {
              const result = interactionResults[med.id];
              const isChecking = interactionLoading[med.id];
              const hasError = interactionErrors[med.id];
              const highestSeverity = result?.highestSeverity;

              return (
                <div key={med.id}>
                  <div className="bg-gray-50 rounded-lg p-4 border border-gray-200 space-y-3">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-cairo font-medium text-gray-500">
                          دواء #{index + 1}
                        </span>
                        {/* Interaction badge next to drug number */}
                        {highestSeverity && (
                          <InteractionBadge
                            severity={highestSeverity}
                            drugPair={
                              result?.interactions[0]
                                ? `${result.interactions[0].drugA} + ${result.interactions[0].drugB}`
                                : ''
                            }
                            lang={lang}
                          />
                        )}
                        {isChecking && (
                          <span className="text-xs text-teal-600 font-cairo animate-pulse">
                            {STRINGS.checkingInteractions[lang]}
                          </span>
                        )}
                        {hasError && (
                          <span className="text-xs text-amber-600 font-cairo">
                            {STRINGS.checkFailed[lang]}
                          </span>
                        )}
                      </div>
                      {medications.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeMedication(med.id)}
                          className="text-rose-500 text-sm font-cairo hover:text-rose-700"
                        >
                          حذف
                        </button>
                      )}
                    </div>

                    {/* Drug name */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className={labelClass}>اسم الدواء بالعربي *</label>
                        <ChoiceInput
                          kind="drug"
                          side="ar"
                          lang={lang}
                          value={med.drugNameAr}
                          onChange={(v) => updateMedication(med.id, 'drugNameAr', v)}
                          pair={med.drugNameEn}
                          onPairChange={(v) => updateMedication(med.id, 'drugNameEn', v)}
                          onPick={(c) => handleDrugPick(med, c)}
                          onBlur={() => handleDrugBlur(med)}
                          dir="rtl"
                          required
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={`${labelClass} text-left`}>Drug name in English</label>
                        <ChoiceInput
                          kind="drug"
                          side="en"
                          lang={lang}
                          value={med.drugNameEn}
                          onChange={(v) => updateMedication(med.id, 'drugNameEn', v)}
                          pair={med.drugNameAr}
                          onPairChange={(v) => updateMedication(med.id, 'drugNameAr', v)}
                          onPick={(c) => handleDrugPick(med, c)}
                          onBlur={() => handleDrugBlur(med)}
                          dir="ltr"
                          className={`${inputClass} text-left`}
                        />
                      </div>
                    </div>

                    {/* Dose + Route */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className={labelClass}>الجرعة / Dose *</label>
                        <ChoiceInput
                          kind="dose"
                          side="ar"
                          lang={lang}
                          value={med.dose}
                          onChange={(v) => updateMedication(med.id, 'dose', v)}
                          suggested={strengthsFor(med)}
                          dir="rtl"
                          required
                          className={inputClass}
                          placeholder="مثال: 500 مجم"
                        />
                      </div>
                      <div>
                        <label className={labelClass}>طريقة الاستخدام / Route</label>
                        <select
                          className={inputClass}
                          value={med.route}
                          onChange={(e) =>
                            updateMedication(med.id, 'route', e.target.value)
                          }
                        >
                          {ROUTE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.labelAr}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Frequency */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className={labelClass}>عدد المرات بالعربي *</label>
                        <ChoiceInput
                          kind="frequency"
                          side="ar"
                          lang={lang}
                          value={med.frequencyAr}
                          onChange={(v) => updateMedication(med.id, 'frequencyAr', v)}
                          pair={med.frequencyEn}
                          onPairChange={(v) => updateMedication(med.id, 'frequencyEn', v)}
                          dir="rtl"
                          required
                          className={inputClass}
                          placeholder="مثال: 3 مرات يوميًا"
                        />
                      </div>
                      <div>
                        <label className={`${labelClass} text-left`}>Frequency in English</label>
                        <ChoiceInput
                          kind="frequency"
                          side="en"
                          lang={lang}
                          value={med.frequencyEn}
                          onChange={(v) => updateMedication(med.id, 'frequencyEn', v)}
                          pair={med.frequencyAr}
                          onPairChange={(v) => updateMedication(med.id, 'frequencyAr', v)}
                          dir="ltr"
                          className={`${inputClass} text-left`}
                          placeholder="e.g. 3 times daily"
                        />
                      </div>
                    </div>

                    {/* Duration */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className={labelClass}>المدة بالعربي</label>
                        <ChoiceInput
                          kind="duration"
                          side="ar"
                          lang={lang}
                          value={med.durationAr}
                          onChange={(v) => updateMedication(med.id, 'durationAr', v)}
                          pair={med.durationEn}
                          onPairChange={(v) => updateMedication(med.id, 'durationEn', v)}
                          dir="rtl"
                          className={inputClass}
                          placeholder="مثال: 7 أيام"
                        />
                      </div>
                      <div>
                        <label className={`${labelClass} text-left`}>Duration in English</label>
                        <ChoiceInput
                          kind="duration"
                          side="en"
                          lang={lang}
                          value={med.durationEn}
                          onChange={(v) => updateMedication(med.id, 'durationEn', v)}
                          pair={med.durationAr}
                          onPairChange={(v) => updateMedication(med.id, 'durationAr', v)}
                          dir="ltr"
                          className={`${inputClass} text-left`}
                          placeholder="e.g. 7 days"
                        />
                      </div>
                    </div>

                    {/* Instructions */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className={labelClass}>تعليمات بالعربي</label>
                        <ChoiceInput
                          kind="instructions"
                          side="ar"
                          lang={lang}
                          value={med.instructionsAr}
                          onChange={(v) => updateMedication(med.id, 'instructionsAr', v)}
                          pair={med.instructionsEn}
                          onPairChange={(v) => updateMedication(med.id, 'instructionsEn', v)}
                          dir="rtl"
                          className={inputClass}
                          placeholder="مثال: بعد الأكل"
                        />
                      </div>
                      <div>
                        <label className={`${labelClass} text-left`}>Instructions in English</label>
                        <ChoiceInput
                          kind="instructions"
                          side="en"
                          lang={lang}
                          value={med.instructionsEn}
                          onChange={(v) => updateMedication(med.id, 'instructionsEn', v)}
                          pair={med.instructionsAr}
                          onPairChange={(v) => updateMedication(med.id, 'instructionsAr', v)}
                          dir="ltr"
                          className={`${inputClass} text-left`}
                          placeholder="e.g. After meals"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Interaction Alert below the drug row */}
                  {result && result.interactions.length > 0 && (
                    <div className="mt-2">
                      <InteractionAlert
                        interactions={result.interactions}
                        lang={lang}
                        onRemoveDrug={() => handleRemoveDrug(med.id, '')}
                        onOverride={(drugName, reason) => {
                          // Find the matching interaction to get drugA/drugB/severity
                          const interaction = result.interactions.find(
                            (i) => i.drugB === drugName || i.drugA === drugName
                          );
                          if (interaction) {
                            handleOverride(
                              med.id,
                              interaction.drugA,
                              interaction.drugB,
                              interaction.severity,
                              reason
                            );
                          }
                        }}
                        onAcknowledge={(drugName) => handleAcknowledge(med.id, drugName)}
                      />
                    </div>
                  )}

                  {/* No interactions found (green checkmark) */}
                  {result && result.interactions.length === 0 && (
                    <div className="mt-1 flex items-center gap-1.5 text-xs text-green-600 font-cairo">
                      <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                      </svg>
                      {STRINGS.noInteractions[lang]}
                    </div>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              onClick={addMedication}
              className="text-teal-600 font-cairo font-medium text-sm hover:text-teal-700"
            >
              + إضافة دواء
            </button>
          </div>

          {/* Pharmacist notes */}
          <div>
            <label className={labelClass}>ملاحظات للصيدلي</label>
            <ChoiceInput
              kind="pharmacist_note"
              side="ar"
              lang={lang}
              value={pharmacistNotes}
              onChange={setPharmacistNotes}
              multiline
              dir="rtl"
              className={`${inputClass} min-h-[80px]`}
              placeholder="أي تعليمات إضافية للصيدلي..."
            />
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
                  setFollowUpUnit(e.target.value as PrescriptionFormData['followUpUnit'])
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

          {/* Sick leave */}
          <div>
            <label className={labelClass} htmlFor="rx-sick-leave">{STRINGS.sickLeave[lang]}</label>
            <div className="flex items-center gap-3">
              <input
                id="rx-sick-leave"
                type="number"
                min={0}
                max={90}
                className={`${inputClass} w-24`}
                value={sickLeaveDays || ''}
                placeholder="0"
                onChange={(e) => setSickLeaveDays(Math.max(0, Math.min(90, Math.floor(Number(e.target.value) || 0))))}
              />
              <span className="text-sm text-gray-500 font-cairo">{STRINGS.sickLeaveHint[lang]}</span>
            </div>
            <QuickPicks
              options={[1, 2, 3, 5, 7, 10, 14].map((d) => ({ value: d, label: String(d) }))}
              value={sickLeaveDays}
              onPick={(d) => setSickLeaveDays(d === sickLeaveDays ? 0 : d)}
            />
          </div>

          {/* Save blocked warning */}
          {saveBlocked && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700 font-cairo">
              {STRINGS.saveBlocked[lang]}
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-col sm:flex-row gap-3 pt-4 border-t border-gray-200">
            <button
              type="button"
              onClick={handlePreview}
              disabled={loading}
              className="flex-1 rounded-lg border-2 border-teal-600 text-teal-600 py-2.5 font-cairo font-semibold text-sm hover:bg-teal-50 transition-colors disabled:opacity-50"
            >
              معاينة الروشتة
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={loading || saveBlocked}
              className="flex-1 rounded-lg bg-teal-600 text-white py-2.5 font-cairo font-semibold text-sm hover:bg-teal-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? 'جاري الحفظ...' : 'حفظ وإرسال للمريض'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
