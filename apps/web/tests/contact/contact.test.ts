// The public contact form. The database, the counter and the email service are small stand-ins.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ID = '22222222-2222-4222-8222-222222222222';
const h = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  insertError: null as { code: string; message: string } | null,
  updateError: null as { code: string; message: string } | null,
  counters: new Map<string, string>(),
  steps: [] as string[],
}));

vi.mock('@triaji/shared/supabase', () => ({
  createServerClient: () => ({
    from: () => ({
      insert: (row: Record<string, unknown>) => ({
        select: () => ({
          single: async () => {
            if (h.insertError) return { data: null, error: h.insertError };
            h.steps.push('stored');
            const id = `row-${h.rows.length + 1}`;
            h.rows.push({ id, email_status: 'pending', ...row });
            return { data: { id }, error: null };
          },
        }),
      }),
      update: (change: Record<string, unknown>) => ({
        eq: async (_: string, id: string) => {
          if (!h.updateError) Object.assign(h.rows.find((r) => r.id === id)!, change);
          return { error: h.updateError };
        },
      }),
    }),
  }),
}));
vi.mock('@/lib/cache/redis', () => ({
  redis: {
    get: async (k: string) => h.counters.get(k) ?? null,
    set: async (k: string, v: string) => void h.counters.set(k, v),
  },
}));

import { POST } from '@/app/api/contact/route';
import { CONTACT_LIMITS, contactEmail, readContactMessage } from '@/lib/contact/message';

const good = {
  locale: 'en', name: 'Test Visitor', phone: '01000000000', email: 'visitor@example.com',
  subject: 'Made-up subject', message: 'Made-up message',
};
const send = (body: unknown, ip = '10.0.0.1') =>
  POST(new Request('http://localhost/api/contact', {
    method: 'POST',
    headers: { 'x-forwarded-for': ip },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }) as never);

const fetchMock = vi.fn();
let logs: unknown[][] = [];

beforeEach(() => {
  Object.assign(h, { rows: [], insertError: null, updateError: null, steps: [] });
  h.counters.clear();
  logs = [];
  for (const level of ['log', 'error', 'warn', 'info'] as const) {
    vi.spyOn(console, level).mockImplementation((...args) => void logs.push(args));
  }
  vi.stubEnv('RESEND_API_KEY', 'test-key');
  fetchMock.mockReset().mockImplementation(async () => (h.steps.push('emailed'), new Response('{}')));
  vi.stubGlobal('fetch', fetchMock);
});

describe('storing and emailing', () => {
  it('stores the message, then emails support with replies going to the visitor', async () => {
    const res = await send(good);
    expect([res.status, await res.json()]).toEqual([200, { success: true }]);
    expect(h.steps).toEqual(['stored', 'emailed']);
    expect(h.rows[0]).toMatchObject({ ...good, email_status: 'sent', email_error: null });
    const mail = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(mail).toMatchObject({ to: 'support@doctortrio.online', reply_to: 'visitor@example.com' });
    expect(mail.text).toContain('Made-up message');
  });

  it('keeps the message and records why when the email is refused', async () => {
    fetchMock.mockResolvedValue(new Response('domain not verified', { status: 403 }));
    expect((await send(good)).status).toBe(200);
    expect(h.rows[0]).toMatchObject({ email_status: 'failed', email_error: 'Resend error: domain not verified' });
  });

  it('keeps the message when the email service cannot be reached or has no key', async () => {
    fetchMock.mockRejectedValue(new Error('timed out'));
    expect((await send(good)).status).toBe(200);
    expect(h.rows[0]).toMatchObject({ email_status: 'failed', email_error: 'timed out' });

    vi.stubEnv('RESEND_API_KEY', '');
    vi.stubEnv('NODE_ENV', 'production');
    expect((await send(good)).status).toBe(200);
    vi.stubEnv('NODE_ENV', 'test');
    expect(h.rows[1]).toMatchObject({ email_status: 'failed', email_error: 'RESEND_API_KEY is not configured' });
  });

  it('still succeeds when only the email result cannot be recorded', async () => {
    h.updateError = { code: 'XX000', message: 'down' };
    expect((await send(good)).status).toBe(200);
    expect(h.rows[0]!.email_status).toBe('pending');
  });

  it('never reports success, or emails, when the message was not stored', async () => {
    h.insertError = { code: 'PGRST205', message: `no table for ${good.name}` };
    const res = await send(good);
    expect([res.status, await res.json()]).toEqual([500, { error: 'failed' }]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('logs nothing the visitor typed', async () => {
    await send(good);
    fetchMock.mockResolvedValue(new Response(`bad reply_to ${good.email}`, { status: 422 }));
    await send(good);
    h.insertError = { code: '23514', message: `failing row contains ${good.name}` };
    await send(good);
    const all = JSON.stringify(logs);
    expect(logs.length).toBeGreaterThan(0);
    for (const v of [good.name, good.phone, good.email, good.subject, good.message]) expect(all).not.toContain(v);
  });
});

describe('limits', () => {
  it('stops the fourth message from one phone, and the eleventh from one address', async () => {
    for (let i = 0; i < 3; i++) expect((await send(good, `10.0.1.${i}`)).status).toBe(200);
    // The same number typed another way is still the same number.
    const again = await send({ ...good, phone: '٠١٠ ٠٠٠٠ ٠٠٠٠' }, '10.0.1.9');
    expect([again.status, await again.json()]).toEqual([429, { error: 'too_many' }]);
    expect(h.rows).toHaveLength(3);

    for (let i = 0; i < 10; i++) expect((await send({ ...good, phone: `0110000000${i}` })).status).toBe(200);
    expect((await send({ ...good, phone: '01200000000' })).status).toBe(429);
  });

  it('refuses a body that is not JSON', async () => {
    expect((await send('not json')).status).toBe(400);
  });

  it.each(Object.entries(CONTACT_LIMITS))('refuses a %s over %i characters', async (field, max) => {
    const res = await send({ ...good, [field]: '1'.repeat(max + 1) });
    expect([res.status, await res.json()]).toEqual([400, { error: 'invalid', field }]);
    expect(h.rows).toHaveLength(0);
  });
});

describe('reading the form', () => {
  it('needs name, phone, subject and message; email is optional', () => {
    for (const field of ['name', 'phone', 'subject', 'message']) {
      expect(readContactMessage({ ...good, [field]: '  ' })).toEqual({ ok: false, field });
      expect(readContactMessage({ ...good, [field]: { a: 1 } })).toEqual({ ok: false, field });
    }
    expect(readContactMessage({ ...good, email: '' })).toMatchObject({ ok: true, value: { email: null } });
    expect(readContactMessage(null)).toEqual({ ok: false, field: 'name' });
  });

  it('accepts Arabic digits and foreign numbers, not words', () => {
    expect(readContactMessage({ ...good, phone: '٠١٠٠٠٠٠٠٠٠٠' })).toMatchObject({ value: { phone: '01000000000' } });
    expect(readContactMessage({ ...good, phone: '+44 (20) 7946-0000' })).toMatchObject({ ok: true });
    for (const phone of ['call me', '123', '0'.repeat(16)]) {
      expect(readContactMessage({ ...good, phone })).toEqual({ ok: false, field: 'phone' });
    }
  });

  it('refuses addresses that could not be replied to', () => {
    for (const email of ['nope', 'a@b', 'a b@c.com', 'a@b.com, x@y.com', 'a@b.com\nBcc: x@y.com']) {
      expect(readContactMessage({ ...good, email })).toEqual({ ok: false, field: 'email' });
    }
  });

  it('shows typed HTML as text and keeps personal details out of the subject line', () => {
    const mail = contactEmail(ID, { ...good, locale: 'en', message: '<img src=x onerror=alert(1)>' });
    expect(mail.html).not.toContain('<img');
    expect(mail.subject).toBe('Contact form message 22222222');
  });
});
