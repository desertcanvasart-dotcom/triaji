import { describe, expect, it } from 'vitest';
import { normalize } from '@triaji/normalization';
import type { RulesInput } from '@triaji/rules-engine';
import type { PatientProfile } from '@triaji/shared/types';
import { checkRules, childFromMessages, monthsSince } from '@/lib/triage/child-check';

const input = (rawText: string): RulesInput => ({
  symptoms: normalize(rawText).symptoms,
  rawText,
  profile: {
    age: null, biologicalSex: null, smokingStatus: 'never', bloodPressure: 'unknown',
    diabetesType: 'none', diabetesControl: 'na', heartCondition: 'none',
    previousHeartAttack: false, brs: 0, riskLevel: 'low',
  },
});
const rule = (message: string, earlier: string[] = [], profile: unknown = null) =>
  checkRules(input(message), profile as PatientProfile | null, earlier).emergency.ruleName;

describe('recognising a child from the parent’s words', () => {
  it.each([
    ['ابني عنده 3 سنين واتشنج', 36],
    ['بنتي عندها ٨ شهور', 8],
    ['الرضيع عنده شهرين وسخن', 2],
    ['بنتي عمرها سنة', 12],
    ['ابني عنده خمس سنين', 60],
    ['my 3 year old son is hot', 36],
    ['my baby is 2 months old', 2],
    ['my 4-month-old daughter', 4],
    ['ابني سخن من يومين', undefined],
    ['ابني عنده سخونية من شهرين', undefined],
  ])('%s', (text, ageMonths) => expect(childFromMessages([text])).toEqual({ ageMonths }));

  it.each([
    'صدري بيوجعني', 'ابني عنده 30 سنة', 'عندي حساسية من وانا طفل',
    'أنا حامل والبيبي مش بيتحرك', 'أبنية كتير', 'my son is 25 years old', 'عندي 5 سنين سكر',
  ])('not a child: %s', (text) => expect(childFromMessages([text])).toBeNull());
});

describe('children’s emergency rules in the chat', () => {
  it.each([
    ['ابني عنده 3 سنين واتشنج', 'paediatric_seizure'],
    ['بنتي مش عارفة تاخد نفسها', 'paediatric_breathing'],
    ['ابني مش قادر يتنفس', 'paediatric_breathing'],
    ['الرضيع عنده شهرين وسخن', 'paediatric_fever_neonate'],
    ['ابني عنده سنتين وحرارته عالية', 'paediatric_fever_infant'],
    ['بنتي سخنة وعندها طفح جلدي', 'paediatric_rash_fever'],
  ])('%s', (text, expected) => expect(rule(text)).toBe(expected));

  it('remembers the child from an earlier message', () => {
    expect(rule('سخن', ['الرضيع عنده شهرين'])).toBe('paediatric_fever_neonate');
    expect(rule('سخن')).toBeNull();
  });

  it('does not alarm on a sign the parent denies', () => {
    expect(rule('لا مفيش تشنج ولا كتمة', ['ابني عنده 5 سنين وبيكح'])).toBeNull();
    expect(rule('مفيش سخونية بس اتشنج', ['ابني عنده 5 سنين'])).toBe('paediatric_seizure');
  });

  it('never replaces an ambulance call with a weaker answer', () => {
    const r = checkRules(input('صدري بيوجعني ومش قادر اتنفس'), null, ['ابني عنده 5 سنين']);
    expect(r.emergency.ruleName).toBe('chest_pain_with_sob');
    expect(r.emergency.escalationType).toBe('call_ambulance');
  });

  it('leaves adults as they were', () => {
    expect(rule('مش قادر اتنفس')).toBeNull();
    expect(rule('ابني اتشنج', [], { age: 40, is_paediatric: false })).toBeNull();
  });

  it('uses the child’s profile, a newborn included', () => {
    const born = new Date(Date.now() - 5 * 86400000).toISOString().slice(0, 10);
    expect(rule('سخن', [], { is_paediatric: true, date_of_birth: born })).toBe('paediatric_fever_neonate');
    expect(rule('تشنج', [], { is_paediatric: true, date_of_birth: null })).toBe('paediatric_seizure');
  });

  it('gives no medicine advice', () => {
    for (const t of ['ابني مش قادر يتنفس', 'ابني عنده سنتين وحرارته عالية']) {
      expect(checkRules(input(t), null, []).emergency.responseAr).not.toMatch(/باراسيتامول|سالبوتامول/);
    }
  });
});

it('counts full months only', () => {
  const now = new Date('2026-12-22T00:00:00Z');
  expect(monthsSince('2026-09-30', now)).toBe(2);
  expect(monthsSince('2026-09-22', now)).toBe(3);
  expect(monthsSince('2026-12-20', now)).toBe(0);
  expect(monthsSince('nonsense', now)).toBeUndefined();
});
