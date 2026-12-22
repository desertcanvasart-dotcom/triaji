/** Checks and totals for a lab or pharmacy invoice. Pure; used by the form and the API. */

export interface InvoiceLine {
  description: string;
  qty: number;
  unit_price_egp: number;
}

export interface InvoiceTotals {
  subtotal: number;
  patientPays: number;
}

export type InvoiceProblem = 'lines' | 'line' | 'discount' | 'insurance' | 'over' | 'zero';

export const INVOICE_PROBLEMS: Record<InvoiceProblem, string> = {
  lines: 'أضف بند واحد على الأقل (لحد 100 بند).',
  line: 'كل بند لازم يكون له اسم وعدد وسعر صحيح.',
  discount: 'الخصم غير صحيح.',
  insurance: 'المبلغ اللي على التأمين غير صحيح.',
  over: 'الخصم والتأمين أكبر من إجمالي الفاتورة.',
  zero: 'إجمالي الفاتورة صفر — اكتب سعر البنود.',
};

export const MAX_LINES = 100;
const MAX_TOTAL = 1_000_000;
const round2 = (n: number) => Math.round(n * 100) / 100;
const money = (v: unknown): number | null => {
  const n = v === '' || v === null || v === undefined ? 0 : Number(v);
  return Number.isFinite(n) && n >= 0 && n <= MAX_TOTAL ? round2(n) : null;
};

export function invoiceTotals(lines: InvoiceLine[], discount: number, insurance: number): InvoiceTotals {
  const subtotal = round2(lines.reduce((sum, l) => sum + round2(l.qty * l.unit_price_egp), 0));
  return { subtotal, patientPays: round2(subtotal - discount - insurance) };
}

/** Clean lines and amounts, or the first thing wrong with them. */
export function checkInvoice(input: {
  lines: unknown;
  discount?: unknown;
  insurance?: unknown;
}): { ok: true; lines: InvoiceLine[]; discount: number; insurance: number; totals: InvoiceTotals } | { ok: false; problem: InvoiceProblem } {
  if (!Array.isArray(input.lines) || input.lines.length === 0 || input.lines.length > MAX_LINES) return { ok: false, problem: 'lines' };
  const lines: InvoiceLine[] = [];
  for (const raw of input.lines as Record<string, unknown>[]) {
    const description = typeof raw?.description === 'string' ? raw.description.trim().slice(0, 200) : '';
    const qty = Number(raw?.qty);
    const price = raw?.unit_price_egp === '' || raw?.unit_price_egp == null ? null : money(raw.unit_price_egp);
    if (!description || !Number.isInteger(qty) || qty < 1 || qty > 1000 || price === null) return { ok: false, problem: 'line' };
    lines.push({ description, qty, unit_price_egp: price });
  }
  const discount = money(input.discount);
  if (discount === null) return { ok: false, problem: 'discount' };
  const insurance = money(input.insurance);
  if (insurance === null) return { ok: false, problem: 'insurance' };
  const totals = invoiceTotals(lines, discount, insurance);
  if (totals.subtotal <= 0 || totals.subtotal > MAX_TOTAL) return { ok: false, problem: 'zero' };
  if (totals.patientPays < 0) return { ok: false, problem: 'over' };
  return { ok: true, lines, discount, insurance, totals };
}
