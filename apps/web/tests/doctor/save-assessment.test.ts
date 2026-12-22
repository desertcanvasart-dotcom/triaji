// Saving a quick assessment with a patient in today's queue. The database is a small in-memory stand-in.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const DOCTOR = '11111111-1111-4111-8111-111111111111';
const h = vi.hoisted(() => ({
  role: 'doctor' as 'doctor' | 'assistant',
  doctor: '11111111-1111-4111-8111-111111111111',
  tables: {} as Record<string, Record<string, unknown>[]>,
  down: false,
}));

/** Only what these routes use: filters, order, insert and single rows. */
function from(name: string) {
  const rows = (h.tables[name] ??= []);
  let found = [...rows];
  let error: { code: string; message: string } | null = null;
  const missing = name === 'quick_assessments' && h.down;
  if (missing) error = { code: 'PGRST205', message: 'missing' };
  const q: Record<string, unknown> = {
    select: () => q,
    eq: (c: string, v: unknown) => ((found = found.filter((r) => r[c] === v)), q),
    in: (c: string, v: unknown[]) => ((found = found.filter((r) => v.includes(r[c]))), q),
    order: (c: string) => ((found = [...found].sort((a, b) => String(a[c]).localeCompare(String(b[c]), 'en', { numeric: true }))), q),
    insert: (row: Record<string, unknown>) => {
      if (missing) return q;
      if (row.id && rows.some((r) => r.id === row.id)) error = { code: '23505', message: 'duplicate' };
      else {
        const full = { id: `${name}-${rows.length + 1}`, status: 'waiting', arrived_at: '2026-12-22T10:00:00Z', ...row };
        rows.push(full);
        found = [full];
      }
      return q;
    },
    maybeSingle: async () => ({ data: missing ? null : (found[0] ?? null), error }),
    single: async () => ({ data: error ? null : found[0], error }),
    then: (done: (v: unknown) => unknown) => Promise.resolve({ data: missing ? null : found, error }).then(done),
  };
  for (const same of ['gte', 'lt', 'or', 'limit', 'not']) q[same] = () => q;
  return q;
}
const db = { from, rpc: async () => ({ data: h.tables.clinic_queue!.length + 1, error: null }) };

vi.mock('@/lib/auth/doctor-account', () => ({
  authenticateDoctorWorkspace: async () => ({ id: 'a1', doctor_id: h.doctor, name_ar: 'د', actor: { role: h.role, user_id: 'u1', name: 'x' } }),
  getDoctorServiceClient: () => db,
}));
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = {
      create: async () => ({
        content: [{ type: 'text', text: JSON.stringify({ urgency: 'routine', summary_ar: 'ملخص سري', possible_causes: [{ name: 'سبب سري', kind: 'likely', points_to: ['كحة'] }] }) }],
      }),
    };
  },
}));
import { POST as assess } from '@/app/api/doctor/quick-intake/route';
import { GET as today, POST as act } from '@/app/api/doctor/today/route';
import { unseal } from '@/lib/doctor/quick-assessment/saved';

const call = async (fn: (r: never) => Promise<Response>, body: Record<string, unknown>) => {
  const res = await fn(new Request('http://x', { method: 'POST', body: JSON.stringify(body) }) as never);
  return { status: res.status, body: await res.json() };
};
const run = async (oxygen = 88) =>
  (await call(assess, { biological_sex: 'male', age: 45, locale: 'en', symptoms: [{ name: 'Cough' }, { name: 'Fever' }], vitals: { oxygen } })).body;
const add = (sealed: unknown, more = {}) =>
  call(act, { action: 'walk_in', patient_name: 'مريض تجريبي', patient_phone: '01000000000', assessment: sealed, locale: 'en', ...more });
const board = async () => (await (await today({ nextUrl: new URL('http://x/?locale=en') } as never)).json()).rows;
const saved = () => h.tables.quick_assessments ?? [];

describe('saving a quick assessment', () => {
  beforeEach(() => {
    process.env.ANTHROPIC_API_KEY = 'test';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'secret';
    Object.assign(h, { role: 'doctor', doctor: DOCTOR, down: false, tables: { doctors: [{ id: DOCTOR, tenant_id: 't1' }], clinic_queue: [] } });
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('stores nothing until it is added to the queue', async () => {
    await run();
    expect([saved().length, h.tables.clinic_queue!.length]).toEqual([0, 0]);
  });
  it('adds the patient, fills the complaint and marks the day list', async () => {
    const r = await add((await run()).sealed);
    expect(r).toMatchObject({ status: 200, body: { assessment_saved: true, entry: { chief_complaint_ar: 'Cough, Fever', source: 'walk_in' } } });
    expect(saved()).toMatchObject([{ queue_id: r.body.entry.id, doctor_id: DOCTOR, urgency: 'emergency', created_by_role: 'doctor', input: { vitals: { oxygen: 88 } } }]);
    expect(await board()).toMatchObject([{ state: 'waiting', urgency: 'emergency' }]);
  });
  it('keeps the full result for the doctor when an assistant saves, without showing it to them', async () => {
    h.role = 'assistant';
    const shown = await run();
    expect(JSON.stringify(shown)).not.toContain('سري');
    expect(Buffer.from(shown.sealed, 'base64url').toString('utf8')).not.toContain('سري');
    await add(shown.sealed);
    expect(saved()).toMatchObject([{ created_by_role: 'assistant', result: { for_doctor: true, summary_ar: 'ملخص سري', possible_causes: [{ name: 'سبب سري' }] } }]);
    expect(JSON.stringify(await board())).not.toContain('سري');
  });
  it('does not queue the same assessment twice', async () => {
    const { sealed } = await run();
    await add(sealed);
    expect((await add(sealed)).status).toBe(409);
    expect([saved().length, h.tables.clinic_queue!.length]).toEqual([1, 1]);
  });
  it('links to someone waiting, once, and the latest one counts', async () => {
    h.tables.clinic_queue = [
      { id: 'q1', doctor_id: DOCTOR, status: 'waiting', queue_number: 1, source: 'walk_in' },
      { id: 'q2', doctor_id: DOCTOR, status: 'waiting', queue_number: 2, source: 'walk_in' },
      { id: 'q3', doctor_id: DOCTOR, status: 'completed', queue_number: 3, source: 'walk_in' },
      { id: 'q4', doctor_id: 'other', status: 'waiting', queue_number: 1, source: 'walk_in' },
    ];
    // The route asks for today's entries only.
    const { cairoToday } = await import('@/lib/doctor/queue');
    for (const q of h.tables.clinic_queue) q.queue_date = cairoToday();
    const link = (sealed: unknown, queue_id: string) => call(act, { action: 'link_assessment', assessment: sealed, queue_id, locale: 'en' });
    const first = (await run()).sealed;
    expect([(await link(first, 'q1')).status, (await link(first, 'q1')).status, (await link(first, 'q2')).status]).toEqual([200, 200, 409]);
    const second = (await run(98)).sealed;
    expect([(await link(second, 'q3')).status, (await link(second, 'q4')).status]).toEqual([409, 404]);
    saved()[0]!.assessed_at = '2026-12-22T08:00:00Z';
    expect((await link(second, 'q1')).status).toBe(200);
    expect((await board()).map((r: { urgency: string | null }) => r.urgency)).toEqual(['routine', null, null]);
  });
  it('refuses a changed, old or foreign copy', async () => {
    const { sealed } = await run();
    const changed = sealed.slice(0, -6) + (sealed.endsWith('AAAAAA') ? 'BBBBBB' : 'AAAAAA');
    for (const bad of [changed, 'x', '', 5, null]) expect((await call(act, { action: 'link_assessment', assessment: bad, queue_id: 'q1' })).status).toBe(400);
    expect((await add(changed)).status).toBe(400);
    expect(unseal(sealed, 'someone-else')).toBeNull();
    vi.useFakeTimers({ now: Date.now() + 13 * 3600_000 });
    expect(unseal(sealed, DOCTOR)).toBeNull();
    vi.useRealTimers();
    expect(h.tables.clinic_queue).toHaveLength(0);
  });
  it('still queues the patient, honestly, when saving fails, and the day list opens', async () => {
    h.down = true;
    const { sealed } = await run();
    const r = await add(sealed);
    expect(r).toMatchObject({ status: 200, body: { success: true, assessment_saved: false } });
    expect(await board()).toMatchObject([{ urgency: null }]);
    h.down = false;
    expect((await call(act, { action: 'link_assessment', assessment: sealed, queue_id: r.body.entry.id })).status).toBe(200);
  });
  it('leaves an ordinary walk-in as it was', async () => {
    const r = await add(undefined);
    expect(r.status).toBe(200);
    expect(r.body).not.toHaveProperty('assessment_saved');
    expect(r.body.entry.chief_complaint_ar).toBeNull();
  });
});
