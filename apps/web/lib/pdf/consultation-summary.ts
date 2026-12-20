import { PDFPage, rgb } from 'pdf-lib';
import type { EmbeddedFonts } from './generator';
import {
  drawSeparator,
  drawSectionHeader,
  drawBilingualText,
  drawArabicText,
  wrapText,
  MARGIN,
} from './generator';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface ConsultationSummaryData {
  history_ar?: string;
  history_en?: string;
  examination_ar?: string;
  examination_en?: string;
  assessment_ar?: string;
  assessment_en?: string;
  plan_ar?: string;
  plan_en?: string;
  followup_ar?: string;
  /**
   * The doctor's own exam fields (migration 078) filled in for this visit.
   * Set by the server from the saved values, never taken from the request.
   */
  custom_fields?: { label: string; value: string }[];
}

// ─── Layout Helpers ──────────────────────────────────────────────────────────

interface SectionDef {
  titleAr: string;
  titleEn: string;
  textAr?: string;
  textEn?: string;
}

function drawSection(
  page: PDFPage,
  section: SectionDef,
  y: number,
  fonts: EmbeddedFonts,
  pageWidth: number
): number {
  if (!section.textAr && !section.textEn) {
    return y;
  }

  let currentY = drawSectionHeader(page, section.titleAr, section.titleEn, y, fonts);
  currentY = drawBilingualText(page, section.textAr, section.textEn, currentY, fonts, pageWidth);
  currentY -= 8;
  drawSeparator(page, currentY);
  currentY -= 14;

  return currentY;
}

/**
 * The doctor's custom exam fields as "label: value" lines, right-aligned like
 * the rest of the Arabic column. Stops before the signature block rather than
 * running off the page.
 */
function drawCustomFields(
  page: PDFPage,
  fields: ConsultationSummaryData['custom_fields'],
  y: number,
  fonts: EmbeddedFonts,
  pageWidth: number
): number {
  const rows = (fields ?? []).filter((f) => f.label && f.value);
  if (rows.length === 0) return y;

  const FLOOR = 190;
  const fontSize = 9;
  const lineHeight = 14;
  const gray = rgb(0.25, 0.25, 0.25);
  const maxWidth = pageWidth - MARGIN * 2;

  let currentY = drawSectionHeader(page, 'بيانات الكشف', 'Exam data', y, fonts);
  outer: for (const row of rows) {
    const lines = wrapText(`${row.label}: ${row.value.replace(/\s*\n+\s*/g, ' — ')}`, fonts.regular, fontSize, maxWidth);
    for (const line of lines) {
      if (currentY < FLOOR) break outer;
      drawArabicText(page, line, pageWidth - MARGIN, currentY, fonts.regular, fontSize, gray);
      currentY -= lineHeight;
    }
  }
  currentY -= 8;
  drawSeparator(page, currentY);
  currentY -= 14;
  return currentY;
}

// ─── Layout ──────────────────────────────────────────────────────────────────

export function drawConsultationBody(
  page: PDFPage,
  data: ConsultationSummaryData,
  startY: number,
  fonts: EmbeddedFonts,
  pageWidth: number
): number {
  let y = startY;

  const sections: SectionDef[] = [
    {
      titleAr: 'التاريخ المرضي',
      titleEn: 'History',
      textAr: data.history_ar,
      textEn: data.history_en,
    },
    {
      titleAr: 'الفحص السريري',
      titleEn: 'Examination',
      textAr: data.examination_ar,
      textEn: data.examination_en,
    },
    {
      titleAr: 'التقييم',
      titleEn: 'Assessment',
      textAr: data.assessment_ar,
      textEn: data.assessment_en,
    },
    {
      titleAr: 'الخطة العلاجية',
      titleEn: 'Plan',
      textAr: data.plan_ar,
      textEn: data.plan_en,
    },
  ];

  for (const section of sections) {
    y = drawSection(page, section, y, fonts, pageWidth);
  }

  y = drawCustomFields(page, data.custom_fields, y, fonts, pageWidth);

  // Follow-up (Arabic only, since the interface only has followup_ar)
  if (data.followup_ar) {
    y = drawSectionHeader(page, 'المتابعة', 'Follow-up', y, fonts);
    y = drawBilingualText(page, data.followup_ar, undefined, y, fonts, pageWidth);
    y -= 8;
    drawSeparator(page, y);
    y -= 14;
  }

  return y;
}
