/**
 * WhatsApp Business client, shared by the web and admin apps.
 *
 * Provider-switchable via WHATSAPP_PROVIDER:
 *   - 'meta'   (default) — Meta Graph API directly (graph.facebook.com).
 *   - 'zernio'          — Zernio's WhatsApp API (https://zernio.com/api/v1),
 *                         which wraps the same WABA but exposes its own routes.
 *
 * DEV_MODE: when the selected provider's credentials are absent, the senders
 * log to the console and still report success (so the app runs unconfigured).
 *
 * A message sent more than 24 hours after the person last wrote to us must use
 * an approved template (sendWhatsAppTemplate). Meta can accept a free-form
 * message and only later fail it with error 131047, so `success` means the
 * provider accepted the message, not that it was delivered.
 */

/** Meta supports each version for about two years; v25.0 expires on 29 July 2028. */
export const WHATSAPP_API_VERSION = 'v25.0';
const DEFAULT_ZERNIO_API_BASE_URL = 'https://zernio.com/api/v1';

export interface WhatsAppResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

function whatsAppProvider(): 'zernio' | 'meta' {
  return process.env.WHATSAPP_PROVIDER?.toLowerCase() === 'zernio' ? 'zernio' : 'meta';
}

/**
 * Normalise Egyptian phone number to international format for WhatsApp.
 * WhatsApp requires country code without + prefix.
 *
 * 010XXXXXXXX  → 2010XXXXXXXX
 * 0020XXXXXXXX → 20XXXXXXXX
 * +2010XXXXXXXX → 2010XXXXXXXX
 * 2010XXXXXXXX → 2010XXXXXXXX (already correct)
 */
export function normaliseEgyptianPhone(phone: string): string {
  let cleaned = phone.replace(/[\s\-()]/g, '');

  // Remove + prefix
  if (cleaned.startsWith('+')) {
    cleaned = cleaned.slice(1);
  }

  // Remove 00 international prefix
  if (cleaned.startsWith('00')) {
    cleaned = cleaned.slice(2);
  }

  // Add country code if starts with 0 (local Egyptian number)
  if (cleaned.startsWith('0')) {
    cleaned = '20' + cleaned.slice(1);
  }

  // Ensure starts with 20
  if (!cleaned.startsWith('20')) {
    cleaned = '20' + cleaned;
  }

  return cleaned;
}

/**
 * Mask a phone number for display: 010*****123
 */
export function maskPhone(phone: string): string {
  // Normalise to local format first
  let local = phone.replace(/[\s\-()]/g, '');
  if (local.startsWith('+')) local = local.slice(1);
  if (local.startsWith('00')) local = local.slice(2);
  if (local.startsWith('20')) local = '0' + local.slice(2);
  if (!local.startsWith('0')) local = '0' + local;

  if (local.length < 6) return local;
  const prefix = local.slice(0, 3);
  const suffix = local.slice(-3);
  const middle = '*'.repeat(Math.max(local.length - 6, 1));
  return `${prefix}${middle}${suffix}`;
}

/**
 * Whether messages can really be sent. Without credentials the senders below
 * only log and still report success, so callers that tell someone "it was
 * sent" must check this first.
 */
export function whatsAppConfigured(): boolean {
  return whatsAppProvider() === 'zernio'
    ? !!(process.env.ZERNIO_API_KEY && process.env.ZERNIO_WHATSAPP_ACCOUNT_ID)
    : !!(process.env.WHATSAPP_API_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

// ─── Public API (provider dispatch) ──────────────────────────────────────────

/** Send a free-form WhatsApp text message. */
export async function sendWhatsAppMessage(to: string, message: string): Promise<WhatsAppResult> {
  if (!whatsAppConfigured()) return logOnly(to, message);
  // On Zernio, opening a conversation without a template goes through Meta
  // Direct Send, which refuses accounts that are not eligible for it.
  return whatsAppProvider() === 'zernio'
    ? postToZernio(to, { category: 'utility', message })
    : postToMeta(to, { type: 'text', text: { body: message } });
}

/**
 * Send a WhatsApp document message (PDF clinical documents, etc.).
 *
 * Zernio opens a conversation, which cannot be done with a free-form document,
 * so there the PDF rides on an approved template with a document header: set
 * ZERNIO_WA_DOC_TEMPLATE_NAME (and optionally _LANG, default 'ar'). The caption
 * becomes the template's first body variable.
 */
export async function sendWhatsAppDocument(
  to: string,
  documentUrl: string,
  filename: string,
  caption: string
): Promise<WhatsAppResult> {
  if (!whatsAppConfigured()) return logOnly(to, `${filename}: ${caption}`);
  if (whatsAppProvider() === 'meta') {
    return postToMeta(to, { type: 'document', document: { link: documentUrl, filename, caption } });
  }

  const templateName = process.env.ZERNIO_WA_DOC_TEMPLATE_NAME;
  if (!templateName) {
    return {
      success: false,
      error:
        'Zernio WhatsApp document send needs an approved media-header template ' +
        '(set ZERNIO_WA_DOC_TEMPLATE_NAME); WhatsApp does not permit proactive ' +
        'free-form documents.',
    };
  }
  return postToZernio(to, {
    templateName,
    templateLanguage: process.env.ZERNIO_WA_DOC_TEMPLATE_LANG || 'ar',
    templateParams: [caption],
    headerMedia: { type: 'document', link: documentUrl, filename },
  });
}

export interface WhatsAppTemplate {
  /** The name the template was approved under. */
  name: string;
  /** The approved language code, e.g. 'ar' or 'en'. */
  language: string;
  /** Values for the body's {{1}}, {{2}}, ... in order. None may be blank. */
  body: string[];
  /** Value for {{1}} in the link of the template's first button, if it has one. */
  urlButton?: string;
}

/** Send an approved template: the only kind of message that reaches people outside the 24-hour window. */
export async function sendWhatsAppTemplate(
  to: string,
  template: WhatsAppTemplate
): Promise<WhatsAppResult> {
  // WhatsApp refuses line breaks and long runs of spaces inside a variable.
  const body = template.body.map((value) => value.replace(/\s+/g, ' ').trim());
  const { name, language, urlButton } = template;
  if (body.includes('') || urlButton === '') {
    return { success: false, error: `WhatsApp template ${name}: a variable is empty` };
  }

  if (!whatsAppConfigured()) return logOnly(to, `template ${name} (${language}): ${body.join(' | ')}`);
  if (whatsAppProvider() === 'zernio') {
    return postToZernio(to, {
      templateName: name,
      templateLanguage: language,
      // One flat list: body variables first, then link buttons.
      templateParams: urlButton ? [...body, urlButton] : body,
    });
  }

  const text = (value: string) => ({ type: 'text', text: value });
  const components: object[] = [];
  if (body.length) components.push({ type: 'body', parameters: body.map(text) });
  if (urlButton) {
    components.push({ type: 'button', sub_type: 'url', index: '0', parameters: [text(urlButton)] });
  }
  return postToMeta(to, { type: 'template', template: { name, language: { code: language }, components } });
}

// ─── Providers ───────────────────────────────────────────────────────────────

function logOnly(to: string, summary: string): WhatsAppResult {
  console.log(`[WhatsApp DEV_MODE] Would send to ${to}:`, summary.slice(0, 200));
  return { success: true, messageId: `dev-wa-${Date.now()}` };
}

function postToMeta(to: string, content: object): Promise<WhatsAppResult> {
  return post(
    `https://graph.facebook.com/${WHATSAPP_API_VERSION}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
    process.env.WHATSAPP_API_TOKEN,
    { messaging_product: 'whatsapp', to: normaliseEgyptianPhone(to), ...content }
  );
}

/** Opens (or continues) the conversation with this person and sends into it. */
function postToZernio(to: string, content: object): Promise<WhatsAppResult> {
  return post(
    `${process.env.ZERNIO_API_BASE_URL || DEFAULT_ZERNIO_API_BASE_URL}/inbox/conversations`,
    process.env.ZERNIO_API_KEY,
    {
      accountId: process.env.ZERNIO_WHATSAPP_ACCOUNT_ID,
      participantId: normaliseEgyptianPhone(to),
      ...content,
    }
  );
}

/** Both providers' answers: Meta fills `messages`, Zernio fills `data`. */
interface ProviderResponse {
  messages?: Array<{ id: string }>;
  data?: { messageId?: string };
  error?: string | { message?: string };
  message?: string;
}

async function post(url: string, token: string | undefined, body: object): Promise<WhatsAppResult> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await res.json()) as ProviderResponse;

    if (!res.ok || data.error) {
      const error = typeof data.error === 'string' ? data.error : data.error?.message;
      return { success: false, error: error ?? data.message ?? `HTTP ${res.status}` };
    }
    return { success: true, messageId: data.messages?.[0]?.id ?? data.data?.messageId };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Unknown WhatsApp error',
    };
  }
}

/**
 * Clinical document WhatsApp message templates.
 */
export function clinicalDocumentCaption(
  type: 'prescription' | 'lab_order' | 'imaging_order' | 'consultation_summary',
  doctorName: string,
  docNumber: string,
  dateAr: string
): string {
  const templates: Record<string, string> = {
    prescription: `أرسل لك الدكتور ${doctorName} روشتتك الطبية 💊\nرقم الروشتة: ${docNumber} | التاريخ: ${dateAr}\nالروشتة مرفقة. دكتور تريو 🏥`,
    lab_order: `أرسل لك الدكتور ${doctorName} طلب التحاليل 🧪\nرقم الطلب: ${docNumber} | التاريخ: ${dateAr}\nالطلب مرفق. دكتور تريو 🏥`,
    imaging_order: `أرسل لك الدكتور ${doctorName} طلب الأشعة 📡\nرقم الطلب: ${docNumber} | التاريخ: ${dateAr}\nالطلب مرفق. دكتور تريو 🏥`,
    consultation_summary: `أرسل لك الدكتور ${doctorName} ملخص كشفك 📋\nالتاريخ: ${dateAr}\nالملخص مرفق. دكتور تريو 🏥`,
  };

  return templates[type] ?? '';
}
