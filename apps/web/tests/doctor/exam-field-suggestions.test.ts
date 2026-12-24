import { describe, expect, it } from 'vitest';
import { GENERAL_FIELDS, SPECIALTY_FIELDS, notYetAdded, suggestionBody, suggestionsFor } from '@/lib/doctor/exam-field-suggestions';
import { MAX_EXAM_FIELDS, fieldFromBody } from '@/lib/doctor/exam-fields';
import { INTAKE_PRESETS } from '@/lib/doctor/quick-assessment/specialty';

describe('suggested exam fields', () => {
  it('covers the same specialties as the quick assessment lists', () => {
    expect(SPECIALTY_FIELDS.map((s) => s.specialty_ar)).toEqual(INTAKE_PRESETS.map((p) => p.specialty_ar));
  });

  it('every suggestion is a field the save route accepts, in both languages', () => {
    for (const set of [{ specialty_ar: 'عام', fields: GENERAL_FIELDS }, ...SPECIALTY_FIELDS]) {
      expect(set.fields.length, set.specialty_ar).toBeGreaterThanOrEqual(4);
      expect(set.fields.length, set.specialty_ar).toBeLessThanOrEqual(MAX_EXAM_FIELDS);
      for (const lang of ['ar', 'en'] as const) {
        const labels = set.fields.map((f) => f[lang]);
        expect(new Set(labels).size, `${set.specialty_ar} ${lang} labels repeat`).toBe(labels.length);
        for (const field of set.fields) {
          const body = suggestionBody(field, lang);
          const parsed = fieldFromBody(body, false);
          expect(parsed.ok, `${set.specialty_ar}: ${field.en}`).toBe(true);
          if (!parsed.ok) continue;
          // Nothing is cut short or dropped on the way in.
          expect(parsed.fields.label).toBe(field[lang]);
          if (field.options) expect(parsed.fields.options).toEqual(field.options[lang]);
          if (field.unit) expect(parsed.fields.unit).toBe(field.unit);
          expect(field.unit && field.type !== 'number').toBeFalsy();
          expect(!!field.options).toBe(field.type === 'select');
        }
      }
    }
  });

  it("finds a doctor's specialty, and nothing for one that is not listed", () => {
    expect(suggestionsFor(' أسنان ')?.specialty_en).toBe('Dentistry');
    expect(suggestionsFor('تخصص تاني')).toBeNull();
    expect(suggestionsFor(null)).toBeNull();
  });

  it('leaves out what the doctor already has, under either name', () => {
    const dental = suggestionsFor('أسنان')!.fields;
    const left = notYetAdded(dental, ['رقم السن', ' procedure ', 'حقل خاص بيا']);
    expect(left).toHaveLength(dental.length - 2);
    expect(left.map((f) => f.en)).not.toContain('Tooth number');
    expect(left.map((f) => f.en)).not.toContain('Procedure');
  });
});
