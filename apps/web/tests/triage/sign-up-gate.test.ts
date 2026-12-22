import { expect, it } from 'vitest';
import { waitsForSignUp } from '@/lib/triage/sign-up-gate';

const calm = { isEmergency: false };

it('asks for sign-up on the third message, once', () => {
  expect(waitsForSignUp(calm, 2, false)).toBe(false);
  expect(waitsForSignUp(calm, 3, false)).toBe(true);
  expect(waitsForSignUp(calm, 4, true)).toBe(false);
});

it('never holds back an emergency', () => {
  expect(waitsForSignUp({ isEmergency: true }, 3, false)).toBe(false);
  expect(waitsForSignUp({ isEmergency: false, recommendation: { urgencyLevel: 'emergency' } }, 3, false)).toBe(false);
});
