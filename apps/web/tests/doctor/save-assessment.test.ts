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
  authenticateDoctorAccount: async () => (h.role === 'doctor' ? { id: 'a1', doctor_id: h.doctor, name_ar: 'د' } : null),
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
import { GET as visit } from '@/app/api/doctor/consultation/[bookingId]/assessments/route';
import { entered, visitDraft } from '@/lib/doctor/quick-assessment/visit';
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

describe('a saved assessment on the visit page', () => {
  const PHONE = '+201000000000';
  const row = (id: string, more: Record<string, unknown>) => ({ id, doctor_id: DOCTOR, patient_name_ar: id, booking_id: null, patient_id: null, patient_phone: null, arrived_at: id, ...more });
  const input = { sex: 'female', ageMonths: 360, smoker: false, pregnant: true, conditions: ['asthma'], allergies: [], medicines: ['وارفارين'], symptoms: [{ name: 'كحة', since: '', severity: 'mild' }], answers: { fever: false, blood_cough: true }, vitals: { systolic: 120, diastolic: 80, oxygen: 95, temperature: 38.5 } };
  const saved = (id: string, queue_id: string, doctor_id = DOCTOR) => ({ id, queue_id, doctor_id, input, result: { summary_ar: 'سري', possible_causes: [{ name: 'سبب سري' }] }, assessed_at: `2026-12-22T1${id}:00:00Z`, created_by_role: 'assistant' });
  const open = async (id: string) => {
    const res = await visit({ nextUrl: new URL('http://x/?locale=en') } as never, { params: Promise.resolve({ bookingId: id }) });
    return { status: res.status, body: await res.json() };
  };
  beforeEach(() => {
    Object.assign(h, {
      role: 'doctor',
      doctor: DOCTOR,
      down: false,
      tables: {
        bookings: [{ id: 'b1', doctor_id: DOCTOR, patient_id: 'p1' }, { id: 'b9', doctor_id: 'other', patient_id: 'p1' }],
        patients: [{ id: 'p1', phone_number: PHONE }],
        clinic_queue: [
          row('now', { booking_id: 'b1', patient_id: 'p1' }),
          row('before', { booking_id: 'b0', patient_id: 'p1' }),
          row('never-opened', { patient_phone: PHONE }),
          row('someone-else', { patient_id: 'p2', patient_phone: '+201000000001' }),
          row('other-doctor', { patient_id: 'p1', doctor_id: 'other' }),
        ],
        quick_assessments: [saved('1', 'now'), saved('2', 'before'), saved('3', 'never-opened'), saved('4', 'someone-else'), saved('5', 'other-doctor', 'other')],
      },
    });
  });

  it('shows this visit and the patient’s earlier ones, and nobody else’s', async () => {
    const { body } = await open('b1');
    expect(body.current.map((a: { id: string }) => a.id)).toEqual(['1']);
    expect(body.earlier.map((a: { id: string }) => a.id).sort()).toEqual(['2', '3']);
    expect(body.current[0]).toMatchObject({ patient_name: 'now', by_role: 'assistant', entered: { conditions: ['Asthma'], symptoms: ['Cough, mild'], vitals: ['Blood pressure: 120/80 mmHg', 'Temperature: 38.5 °C', 'Oxygen: 95%'] } });
    expect(body.earlier.every((a: { draft: unknown }) => a.draft === null)).toBe(true);
  });
  it('is for the visit’s own doctor only', async () => {
    expect((await open('b9')).status).toBe(404);
    h.role = 'assistant';
    expect((await open('b1')).status).toBe(401);
  });
  it('says so when it cannot load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    h.down = true;
    expect((await open('b1')).status).toBe(500);
  });
  it('drafts both languages from what was entered, never from the AI', async () => {
    const { draft } = (await open('b1')).body.current[0];
    expect(draft.historyEn).toContain('- Cough, mild\nPresent: ');
    expect(draft.historyEn).toMatch(/Not present: .*[Ff]ever/);
    expect(draft.historyAr).toContain('- كحة، خفيف');
    expect(draft.historyAr).toContain('أمراض مزمنة: ربو');
    expect(draft.examinationAr).toContain('الضغط: 120/80 mmHg');
    expect(Object.keys(draft)).toHaveLength(4);
    expect(JSON.stringify(draft)).not.toContain('سري');
  });
  it('keeps words typed by hand, and leaves out what was not entered', () => {
    const p = { ...input, sex: 'male', pregnant: null, conditions: [], medicines: [], answers: {}, vitals: {}, symptoms: [{ name: 'حاجة غريبة', since: '', severity: '' }] } as never;
    expect(visitDraft(p)).toEqual({ historyAr: '- حاجة غريبة', historyEn: '- حاجة غريبة', examinationAr: '', examinationEn: '' });
    expect(entered(p, 'ar').who).toBe('ذكر، 30 سنة');
  });
});
