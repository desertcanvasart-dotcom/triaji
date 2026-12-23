import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ ai: '', updates: [] as Record<string, unknown>[], historyFails: false, match: vi.fn() }));

vi.mock('@/lib/triage/claude-client', () => ({ callClaude: async () => h.ai }));
vi.mock('@/lib/triage/doctor-matcher', () => ({ matchDoctors: h.match }));
vi.mock('@/lib/triage/profile-loader', () => ({ loadFullPatientProfile: async () => null }));
vi.mock('@/lib/history/summary-generator', () => ({ generateSessionSummary: async () => {} }));
vi.mock('@/lib/records/analyser', () => ({ getRecentHealthRecords: async () => [] }));
vi.mock('@/lib/embeddings/retriever', () => ({ retrieveByText: async () => [] }));
vi.mock('@/lib/triage/session-manager', () => ({
  getSession: async () => ({ id: 's', status: 'active', patient_id: 'p', extracted_symptoms: [] }),
  getPatientProfile: async () => null,
  getSessionMessages: async () => {
    if (h.historyFails) throw new Error('down');
    return [];
  },
  saveMessages: async () => {},
  updateSession: async (_: string, u: Record<string, unknown>) => void h.updates.push(u),
  markSessionEscalated: async () => {},
}));

import { handlePatientMessage } from '@/lib/triage/orchestrator';
import { parseAIResponse } from '@/lib/triage/response-parser';

const block = (o: object) => '```json\n' + JSON.stringify(o) + '\n```';
const EMERGENCY = { emergency: true, escalation_type: 'call_ambulance', reason_ar: 'سبب', instructions_ar: 'اتصل بـ 123' };

beforeEach(() => { h.updates = []; h.historyFails = false; h.match.mockReset(); });

describe('an emergency only the AI spots', () => {
  it('is reported to the chat like one the rules catch', async () => {
    h.ai = block(EMERGENCY);
    const r = await handlePatientMessage('s', 'I have severe chest pain and shortness of breath', 'en');
    expect(r).toMatchObject({
      isEmergency: true, sessionComplete: true, response: 'اتصل بـ 123',
      emergency: { escalationType: 'call_ambulance', reasonAr: 'سبب', instructionsAr: 'اتصل بـ 123' },
    });
    expect(r.recommendation).toBeUndefined();
    expect(h.match).not.toHaveBeenCalled();
    expect(h.updates[0]).toMatchObject({ status: 'escalated', emergency_triggered: true });
  });

  it('leaves an ordinary question alone', async () => {
    h.ai = 'من إمتى؟';
    const r = await handlePatientMessage('s', 'صداع خفيف');
    expect(r).toMatchObject({ isEmergency: false, sessionComplete: false, response: 'من إمتى؟' });
    expect(r.emergency).toBeUndefined();
  });

  it('still checks for danger when the earlier messages cannot be read', async () => {
    h.historyFails = true;
    expect((await handlePatientMessage('s', 'ابني اتشنج')).isEmergency).toBe(true);
    await expect(handlePatientMessage('s', 'صداع خفيف')).rejects.toThrow();
  });
});

describe('reading the AI’s emergency', () => {
  it.each([
    ['cut off', 'كلام\n```json\n{"emergency": true, "reason_ar": "ال'],
    ['no code block', 'كلام\n' + JSON.stringify(EMERGENCY)],
  ])('%s: still an emergency, and no raw code is shown', (_, text) => {
    const p = parseAIResponse(text);
    expect(p.determination).toMatchObject({ emergency: true });
    expect(p.textResponse).toBe('كلام');
    expect(p.sessionComplete).toBe(true);
  });

  it('always has instructions with 123', () => {
    const p = parseAIResponse(block({ emergency: true }));
    expect(p.textResponse).toContain('123');
  });
});
