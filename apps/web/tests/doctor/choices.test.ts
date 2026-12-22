// Ready choices: the lists themselves, the search, and /api/doctor/choices against an in-memory table.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { readyChoices, searchChoices, normalise } from '@/lib/doctor/choices/lists';
import { CLINICAL_KINDS, DESK_KINDS } from '@/lib/doctor/choices/kinds';
import { DRUGS, DRUG_STRENGTHS } from '@/lib/doctor/choices/drugs';

describe('lists', () => {
  it('are complete, unique, and safe for the interaction query', () => {
    for (const k of [...CLINICAL_KINDS, ...DESK_KINDS]) {
      const l = readyChoices(k);
      expect(l.length, k).toBeGreaterThan(4);
      for (const c of l) { expect(c.ar && c.en, `${k} ${c.ar}`).toBeTruthy(); expect(c.ar.length).toBeLessThan(120); }
      if (!['history','visit_note'].includes(k)) for (const s of ['ar','en'] as const) {
        const d = l.map((c) => normalise(c[s])).filter((x, i, a) => a.indexOf(x) !== i);
        expect(d, `${k} ${s}`).toEqual([]);
      }
    }
    for (const d of DRUGS) expect(d.en).not.toMatch(/[,()"%]/);
  });
  it('finds by arabic variants, trade name, latin', () => {
    expect(searchChoices(readyChoices('drug'), 'augm')[0]?.en).toContain('Amoxicillin and');
    expect(searchChoices(readyChoices('drug'), 'اموكسي').length).toBe(2);
    expect(searchChoices(readyChoices('condition'), 'hy')[0]?.en).toBe('Hypertension');
    expect(searchChoices(readyChoices('duration'), '٧')[0]?.en).toBe('7 days');
  });
});

// ---- route against an in-memory table
const h = vi.hoisted(() => ({ rows: [] as any[], role: 'doctor', doctor: 'd1', missing: false, n: 0 }));
vi.mock('@/lib/auth/doctor-account', () => ({
  authenticateDoctorWorkspace: async () => (h.role === 'none' ? null : { doctor_id: h.doctor, actor: { role: h.role } }),
  getDoctorServiceClient: () => ({ from: () => {
    let f: ((r: any) => boolean)[] = []; let op = 'select'; let val: any;
    const run = () => {
      if (h.missing) return { data: null, error: { code: 'PGRST205', message: 'x' } };
      const hit = h.rows.filter((r) => f.every((g) => g(r)));
      if (op === 'insert') { const r = { id: `00000000-0000-4000-8000-${String(++h.n).padStart(12, '0')}`, ...val }; h.rows.push(r); return { data: [r], error: null }; }
      if (op === 'update') hit.forEach((r) => Object.assign(r, val));
      if (op === 'delete') h.rows = h.rows.filter((r) => !hit.includes(r));
      return { data: hit, error: null };
    };
    const q: any = { select: () => q, order: () => q, limit: () => q, eq: (c: string, v: any) => (f.push((r) => r[c] === v), q), in: (c: string, v: any[]) => (f.push((r) => v.includes(r[c])), q),
      insert: (v: any) => ((op = 'insert'), (val = v), q), update: (v: any) => ((op = 'update'), (val = v), q), delete: () => ((op = 'delete'), q),
      single: async () => { const r = run(); return { data: r.data?.[0] ?? null, error: r.error }; }, then: (ok: any) => ok(run()) };
    return q;
  } }),
}));
import { NextRequest } from 'next/server';
import { onlyDigits } from '@triaji/shared/constants/phone';
import { addSymptom, symptomsText } from '@/components/doctor/SymptomList';
import { GET, POST, DELETE } from '@/app/api/doctor/choices/route';
const url = 'http://x/api/doctor/choices';
const post = (b: any) => POST(new NextRequest(url, { method: 'POST', body: JSON.stringify(b) }));
const list = async () => (await (await GET(new NextRequest(url))).json());
describe('route', () => {
  beforeEach(() => Object.assign(h, { rows: [], role: 'doctor', doctor: 'd1', missing: false }));
  it('adds once, fills in the other language, keeps doctors apart', async () => {
    expect((await post({ kind: 'diagnosis', ar: ' مرض  نادر ' })).status).toBe(201);
    expect((await post({ kind: 'diagnosis', ar: 'مرض نادر' })).status).toBe(200);
    expect((await (await post({ kind: 'diagnosis', ar: 'مرض نادر', en: 'Rare' })).json()).choice.en).toBe('Rare');
    expect((await list()).choices).toHaveLength(1);
    h.doctor = 'd2'; expect((await list()).choices).toHaveLength(0);
    await DELETE(new NextRequest(`${url}?id=${h.rows[0].id}`, { method: 'DELETE' })); expect(h.rows).toHaveLength(1);
    h.doctor = 'd1'; await DELETE(new NextRequest(`${url}?id=${h.rows[0].id}`, { method: 'DELETE' })); expect(h.rows).toHaveLength(0);
  });
  it('assistant: front desk only', async () => {
    await post({ kind: 'drug', en: 'Secret' });
    h.role = 'assistant';
    expect((await post({ kind: 'drug', en: 'X1' })).status).toBe(403);
    expect((await post({ kind: 'complaint', ar: 'وجع' })).status).toBe(201);
    expect((await list()).choices.map((c: any) => c.kind)).toEqual(['complaint']);
    await DELETE(new NextRequest(`${url}?id=${h.rows[0].id}`, { method: 'DELETE' })); expect(h.rows).toHaveLength(2);
  });
  it('refuses bad input, signed out, and survives a missing table', async () => {
    expect((await post({ kind: 'nope', ar: 'x' })).status).toBe(400);
    expect((await post({ kind: 'field:zz', ar: 'x' })).status).toBe(400);
    expect((await post({ kind: 'drug' })).status).toBe(400);
    expect((await post({ kind: 'drug', ar: 'x'.repeat(301) })).status).toBe(400);
    h.missing = true; expect((await list()).available).toBe(false); expect((await (await post({ kind: 'drug', ar: 'xx' })).json()).saved).toBe(false);
    h.role = 'none'; expect((await post({ kind: 'drug', ar: 'x' })).status).toBe(401);
  });
});

describe('quick assessment', () => {
  it('keeps Arabic digits', () => {
    expect(onlyDigits('٤٥')).toBe('45');
    expect(onlyDigits('۴۵ سنة')).toBe('45');
    expect(onlyDigits('4a5')).toBe('45');
  });
  it('lists symptoms once each, one per line', () => {
    let l = addSymptom([], ' ألم  بالصدر ');
    l = addSymptom(addSymptom(l, 'ألم بالصدر'), '  ');
    expect(l).toHaveLength(1);
    l = addSymptom(l, 'كحة');
    expect(symptomsText([{ ...l[0]!, since: 'من يومين', severity: 'severe' }, l[1]!], 'ar')).toBe('- ألم بالصدر، من يومين، شديد\n- كحة');
  });
});
