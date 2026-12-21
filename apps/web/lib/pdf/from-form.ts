/**
 * The visit page's forms send camelCase fields (drugNameAr, testNameAr, …),
 * while the PDF builders and the saved item tables read snake_case
 * (drug_name_ar, test_name_ar, …). Without this step the PDF builder got
 * `undefined` for every name and threw, so no visit document could be saved.
 *
 * `fromForm` turns what a form sent into what the PDF and the item tables
 * need. Data that already has the PDF's shape is passed through unchanged.
 */
import type { PrescriptionData } from './prescription';
import type { LabOrderData } from './lab-order';
import type { ImagingOrderData } from './imaging-order';
import type { ConsultationSummaryData } from './consultation-summary';

type Obj = Record<string, unknown>;

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const opt = (v: unknown): string | undefined => str(v) || undefined;
const rows = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter((r): r is Obj => !!r && typeof r === 'object') : []);

const UNIT_AR: Record<string, [string, string, string]> = {
  // one, two, 3–10 (11+ uses the singular form, as Arabic does)
  day: ['يوم', 'يومين', 'أيام'],
  week: ['أسبوع', 'أسبوعين', 'أسابيع'],
  month: ['شهر', 'شهرين', 'شهور'],
};

/** "بعد ٣ أيام" style text for a follow-up of `value` units; '' when none. */
export function followUpTextAr(value: unknown, unit: unknown): string {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n <= 0) return '';
  const forms = UNIT_AR[typeof unit === 'string' ? unit : 'day'] ?? UNIT_AR['day']!;
  if (n === 1) return `بعد ${forms[0]}`;
  if (n === 2) return `بعد ${forms[1]}`;
  if (n <= 10) return `بعد ${n} ${forms[2]}`;
  return `بعد ${n} ${forms[0]}`;
}

/** Whole days of sick leave, 0–90; 0 means none. */
export function sickLeaveDays(v: unknown): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(n, 90) : 0;
}

/** The sick-leave line printed on the prescription; empty when none. */
export function sickLeaveTextAr(days: number): string {
  if (days <= 0) return '';
  if (days === 1) return 'إجازة مرضية يوم واحد';
  if (days === 2) return 'إجازة مرضية يومين';
  if (days <= 10) return `إجازة مرضية ${days} أيام`;
  return `إجازة مرضية ${days} يوم`;
}

const MODALITY: Record<string, [string, string]> = {
  xray: ['X-Ray', 'أشعة سينية'],
  mri: ['MRI', 'رنين مغناطيسي'],
  ct: ['CT Scan', 'أشعة مقطعية'],
  ultrasound: ['Ultrasound', 'موجات صوتية'],
  mammography: ['Mammography', 'ماموجرام'],
  dexa: ['Bone Density/DEXA', 'قياس كثافة العظام'],
  pet: ['PET Scan', 'PET Scan'],
  other: ['Other', 'أخرى'],
};
const SIDE_AR: Record<string, string> = { right: 'أيمن', left: 'أيسر', both: 'الجانبين' };

export interface FromFormResult<T> {
  /** What the PDF builder reads. */
  pdf: T;
  /** Rows for the document's item table (prescription_items, …), without health_record_id. */
  items: Obj[];
  /** For the visit summary: the columns written to session_summaries. */
  summary?: { assessment_ar: string | null; assessment_en: string | null; plan_ar: string | null; plan_en: string | null; followup_ar: string | null };
}

export function prescriptionFromForm(data: Obj): FromFormResult<PrescriptionData> {
  const isForm = Array.isArray(data['medications']) && rows(data['medications']).some((m) => 'drugNameAr' in m);
  if (!isForm) {
    const pdf = data as unknown as PrescriptionData;
    return { pdf, items: rows((data as Obj)['items']) };
  }
  const meds = rows(data['medications'])
    .map((m) => ({
      drug_name_ar: str(m['drugNameAr']),
      drug_name_en: opt(m['drugNameEn']),
      dose: str(m['dose']),
      route: opt(m['route']),
      frequency_ar: str(m['frequencyAr']),
      frequency_en: opt(m['frequencyEn']),
      duration_ar: opt(m['durationAr']),
      duration_en: opt(m['durationEn']),
      instructions_ar: opt(m['instructionsAr']),
      instructions_en: opt(m['instructionsEn']),
    }))
    .filter((m) => m.drug_name_ar || m.drug_name_en);
  const leave = sickLeaveDays(data['sickLeaveDays']);
  const pdf: PrescriptionData = {
    diagnosis_ar: opt(data['diagnosisAr']),
    diagnosis_en: opt(data['diagnosisEn']),
    medications: meds,
    pharmacist_notes: opt(data['pharmacistNotes']),
    followup_text: followUpTextAr(data['followUpValue'], data['followUpUnit']) || undefined,
    sick_leave_text: sickLeaveTextAr(leave) || undefined,
  };
  // prescription_items columns (migration 030). Name, dose and frequency are
  // NOT NULL there, so an English-only row borrows its English text.
  const items = meds.map((m) => ({
    drug_name_ar: m.drug_name_ar || m.drug_name_en || '',
    drug_name_en: m.drug_name_en ?? null,
    dose: m.dose,
    route: m.route ?? null,
    frequency_ar: m.frequency_ar || m.frequency_en || '',
    frequency_en: m.frequency_en ?? null,
    duration_ar: m.duration_ar ?? null,
    duration_en: m.duration_en ?? null,
    instructions_ar: m.instructions_ar ?? null,
    instructions_en: m.instructions_en ?? null,
  }));
  return { pdf, items };
}

export function labOrderFromForm(data: Obj): FromFormResult<LabOrderData> {
  if (!Array.isArray(data['tests']) || !rows(data['tests']).some((t) => 'testNameAr' in t)) {
    return { pdf: data as unknown as LabOrderData, items: rows(data['items']) };
  }
  const tests = rows(data['tests'])
    .map((t) => ({
      test_name_ar: str(t['testNameAr']),
      test_name_en: opt(t['testNameEn']),
      urgency: (t['priority'] === 'urgent' ? 'urgent' : 'routine') as 'urgent' | 'routine',
      fasting_required: t['fasting'] === true,
      notes_ar: opt(t['notes']),
    }))
    .filter((t) => t.test_name_ar || t.test_name_en);
  return {
    pdf: {
      clinical_indication_ar: opt(data['clinicalIndicationAr']),
      clinical_indication_en: opt(data['clinicalIndicationEn']),
      tests,
    },
    // lab_order_items columns (migration 030).
    items: tests.map((t) => ({
      test_name_ar: t.test_name_ar || t.test_name_en || '',
      test_name_en: t.test_name_en ?? null,
      urgency: t.urgency,
      fasting_required: t.fasting_required,
      notes_ar: t.notes_ar ?? null,
    })),
  };
}

export function imagingOrderFromForm(data: Obj): FromFormResult<ImagingOrderData> {
  if (!Array.isArray(data['imagingRequests'])) {
    return { pdf: data as unknown as ImagingOrderData, items: rows(data['items']) };
  }
  const exams = rows(data['imagingRequests'])
    .map((r) => {
      const type = str(r['imagingType']) || 'other';
      const [en, ar] = MODALITY[type] ?? MODALITY['other']!;
      return {
        modality: en,
        modality_ar: ar,
        body_region_ar: str(r['bodyRegionAr']),
        body_region_en: opt(r['bodyRegionEn']),
        laterality: SIDE_AR[str(r['side'])],
        contrast: r['withContrast'] === true,
        urgency: (r['priority'] === 'urgent' ? 'urgent' : 'routine') as 'urgent' | 'routine',
        clinical_indication_ar: opt(r['clinicalReason']),
      };
    })
    .filter((e) => e.body_region_ar || e.body_region_en);
  return {
    pdf: {
      clinical_indication_ar: opt(data['clinicalIndicationAr']),
      clinical_indication_en: opt(data['clinicalIndicationEn']),
      examinations: exams,
    },
    // imaging_order_items columns (migration 030).
    items: exams.map((e) => ({
      modality: e.modality,
      modality_ar: e.modality_ar,
      body_region_ar: e.body_region_ar || e.body_region_en || '',
      body_region_en: e.body_region_en ?? null,
      laterality: e.laterality ?? null,
      contrast: e.contrast,
      clinical_indication_ar: e.clinical_indication_ar ?? null,
      urgency: e.urgency,
    })),
  };
}

export function summaryFromForm(data: Obj): FromFormResult<ConsultationSummaryData> {
  if (!('assessmentAr' in data) && !('historyAr' in data)) {
    const d = data as Obj;
    return {
      pdf: data as unknown as ConsultationSummaryData,
      items: [],
      summary: {
        assessment_ar: opt(d['diagnosis_ar']) ?? null,
        assessment_en: opt(d['diagnosis_en']) ?? null,
        plan_ar: opt(d['treatment_plan_ar']) ?? null,
        plan_en: opt(d['treatment_plan_en']) ?? null,
        followup_ar: opt(d['follow_up_notes_ar']) ?? null,
      },
    };
  }
  const pdf: ConsultationSummaryData = {
    history_ar: opt(data['historyAr']),
    history_en: opt(data['historyEn']),
    examination_ar: opt(data['examinationAr']),
    examination_en: opt(data['examinationEn']),
    assessment_ar: opt(data['assessmentAr']),
    assessment_en: opt(data['assessmentEn']),
    plan_ar: opt(data['planAr']),
    plan_en: opt(data['planEn']),
    followup_ar: followUpTextAr(data['followUpValue'], data['followUpUnit']) || undefined,
  };
  return {
    pdf,
    items: [],
    summary: {
      assessment_ar: pdf.assessment_ar ?? null,
      assessment_en: pdf.assessment_en ?? null,
      plan_ar: pdf.plan_ar ?? null,
      plan_en: pdf.plan_en ?? null,
      followup_ar: pdf.followup_ar ?? null,
    },
  };
}

export function fromForm(type: 'prescription' | 'lab_order' | 'imaging_order' | 'consultation_summary', data: Obj) {
  switch (type) {
    case 'prescription': return prescriptionFromForm(data);
    case 'lab_order': return labOrderFromForm(data);
    case 'imaging_order': return imagingOrderFromForm(data);
    case 'consultation_summary': return summaryFromForm(data);
  }
}
