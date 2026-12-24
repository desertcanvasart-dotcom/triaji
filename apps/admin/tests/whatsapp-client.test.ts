import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  sendWhatsAppDocument,
  sendWhatsAppMessage,
  sendWhatsAppTemplate,
  whatsAppConfigured,
} from '@triaji/shared/lib/whatsapp/client';

const PHONE = '01000000000';
const TEMPLATE = { name: 'reminder', language: 'ar', body: ['a', 'b'], urlButton: 'REF-1' };

/** Requests handed to the provider. Nothing leaves the machine. */
let calls: { url: string; auth: string; body: Record<string, unknown> }[];
let answer: () => Response;

beforeEach(() => {
  calls = [];
  answer = () => Response.json({ messages: [{ id: 'wamid.meta' }] });
  vi.stubGlobal('fetch', async (url: string, init: { headers: Record<string, string>; body: string }) => {
    calls.push({ url, auth: init.headers['Authorization']!, body: JSON.parse(init.body) });
    return answer();
  });
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.stubEnv('WHATSAPP_PROVIDER', '');
  vi.stubEnv('WHATSAPP_API_TOKEN', 'meta-token');
  vi.stubEnv('WHATSAPP_PHONE_NUMBER_ID', 'number-1');
  vi.stubEnv('ZERNIO_API_KEY', '');
  vi.stubEnv('ZERNIO_WHATSAPP_ACCOUNT_ID', '');
  vi.stubEnv('ZERNIO_API_BASE_URL', '');
  vi.stubEnv('ZERNIO_WA_DOC_TEMPLATE_NAME', '');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function useZernio() {
  vi.stubEnv('WHATSAPP_PROVIDER', 'zernio');
  vi.stubEnv('ZERNIO_API_KEY', 'zernio-key');
  vi.stubEnv('ZERNIO_WHATSAPP_ACCOUNT_ID', 'account-1');
  answer = () => Response.json({ success: true, data: { messageId: 'wamid.zernio' } }, { status: 201 });
}

describe('WhatsApp client on Meta', () => {
  it('sends text on a supported API version', async () => {
    expect(await sendWhatsAppMessage(PHONE, 'hi')).toEqual({ success: true, messageId: 'wamid.meta' });
    expect(calls).toEqual([
      {
        url: 'https://graph.facebook.com/v25.0/number-1/messages',
        auth: 'Bearer meta-token',
        body: { messaging_product: 'whatsapp', to: '201000000000', type: 'text', text: { body: 'hi' } },
      },
    ]);
  });

  it('flattens line breaks in template variables and leaves out a missing button', async () => {
    await sendWhatsAppTemplate(PHONE, { name: 'reminder', language: 'en', body: [' a\n\tb    c '] });
    expect(calls[0]!.body['template']).toEqual({
      name: 'reminder',
      language: { code: 'en' },
      components: [{ type: 'body', parameters: [{ type: 'text', text: 'a b c' }] }],
    });
  });

  it('refuses a template with an empty variable without calling WhatsApp', async () => {
    expect((await sendWhatsAppTemplate(PHONE, { ...TEMPLATE, body: ['a', ' '] })).success).toBe(false);
    expect((await sendWhatsAppTemplate(PHONE, { ...TEMPLATE, urlButton: '' })).success).toBe(false);
    expect(calls).toEqual([]);
  });

  it('reports what Meta said when it refuses', async () => {
    answer = () => Response.json({ error: { message: 'Template name does not exist' } }, { status: 404 });
    expect(await sendWhatsAppTemplate(PHONE, TEMPLATE)).toEqual({
      success: false,
      error: 'Template name does not exist',
    });
  });
});

describe('WhatsApp client on Zernio', () => {
  beforeEach(useZernio);

  it('sends text and reads the message id', async () => {
    expect(await sendWhatsAppMessage(PHONE, 'hi')).toEqual({ success: true, messageId: 'wamid.zernio' });
    expect(calls).toEqual([
      {
        url: 'https://zernio.com/api/v1/inbox/conversations',
        auth: 'Bearer zernio-key',
        body: { accountId: 'account-1', participantId: '201000000000', category: 'utility', message: 'hi' },
      },
    ]);
  });

  it('sends a template as one flat list, link value last', async () => {
    await sendWhatsAppTemplate(PHONE, TEMPLATE);
    expect(calls[0]!.body).toEqual({
      accountId: 'account-1',
      participantId: '201000000000',
      templateName: 'reminder',
      templateLanguage: 'ar',
      templateParams: ['a', 'b', 'REF-1'],
    });
  });

  it('needs a template for documents', async () => {
    const send = () => sendWhatsAppDocument(PHONE, 'https://files.example.test/a.pdf', 'a.pdf', 'caption');
    expect((await send()).success).toBe(false);
    expect(calls).toEqual([]);
    vi.stubEnv('ZERNIO_WA_DOC_TEMPLATE_NAME', 'document');
    expect((await send()).success).toBe(true);
    expect(calls[0]!.body).toMatchObject({
      templateName: 'document',
      templateParams: ['caption'],
      headerMedia: { type: 'document', link: 'https://files.example.test/a.pdf', filename: 'a.pdf' },
    });
  });

  it.each([
    [{ error: 'TEMPLATE_REQUIRED' }, 'TEMPLATE_REQUIRED'],
    [{ error: { message: 'Not eligible' } }, 'Not eligible'],
    [{ message: 'Bad request' }, 'Bad request'],
    [{}, 'HTTP 400'],
  ])('reports a refusal: %j', async (body, error) => {
    answer = () => Response.json(body, { status: 400 });
    expect(await sendWhatsAppMessage(PHONE, 'hi')).toEqual({ success: false, error });
  });
});

it('is configured only when the chosen provider has its own keys', async () => {
  expect(whatsAppConfigured()).toBe(true);
  vi.stubEnv('WHATSAPP_PROVIDER', 'zernio');
  expect(whatsAppConfigured()).toBe(false);
  await sendWhatsAppMessage(PHONE, 'hi');
  expect(calls).toEqual([]);
  useZernio();
  expect(whatsAppConfigured()).toBe(true);
});
