/** The public contact form: what is accepted, and the email it sends to the team. */

export const CONTACT_EMAIL = 'support@doctortrio.online';

/** Longest value accepted per field. Migration 103 enforces the same numbers. */
export const CONTACT_LIMITS = { name: 100, phone: 30, email: 254, subject: 150, message: 5000 } as const;

export type ContactField = keyof typeof CONTACT_LIMITS;

/** Why a message was not stored. The form turns this into words. */
export type ContactError = 'invalid' | 'too_many' | 'failed';

export interface ContactMessage {
  locale: 'ar' | 'en';
  name: string;
  phone: string;
  email: string | null;
  subject: string;
  message: string;
}

const EMAIL_RE = /^[A-Za-z0-9._%+'-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

/** Arabic and Persian digits as 0-9; Egyptian phones often type them. */
const latinDigits = (s: string) =>
  s
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

/** The cleaned message, or the first field that is missing, too long or malformed. */
export function readContactMessage(
  body: unknown
): { ok: true; value: ContactMessage } | { ok: false; field: ContactField } {
  const raw = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const text = (field: ContactField) => {
    const v = raw[field];
    return typeof v === 'string' ? v.trim() : '';
  };

  const value = {
    name: text('name'),
    phone: latinDigits(text('phone')),
    email: text('email'),
    subject: text('subject'),
    message: text('message'),
  };

  for (const field of Object.keys(CONTACT_LIMITS) as ContactField[]) {
    if (value[field].length > CONTACT_LIMITS[field]) return { ok: false, field };
    if (field !== 'email' && !value[field]) return { ok: false, field };
  }
  // Any country's number, however it is spaced.
  if (!/^\+?[\d\s().-]+$/.test(value.phone) || !/^\d{7,15}$/.test(value.phone.replace(/\D/g, ''))) {
    return { ok: false, field: 'phone' };
  }
  if (value.email && !EMAIL_RE.test(value.email)) return { ok: false, field: 'email' };

  return { ok: true, value: { ...value, email: value.email || null, locale: raw.locale === 'en' ? 'en' : 'ar' } };
}

export const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** The email to the team. Its subject line holds only a reference, no personal details. */
export function contactEmail(id: string, m: ContactMessage) {
  const rows: [string, string][] = [
    ['Name', m.name],
    ['Phone', m.phone],
    ['Email', m.email ?? 'not given'],
    ['Page', m.locale === 'ar' ? 'Arabic' : 'English'],
    ['Subject', m.subject],
  ];
  return {
    to: CONTACT_EMAIL,
    subject: `Contact form message ${id.slice(0, 8)}`,
    // "Reply" goes to the visitor when they gave an address.
    ...(m.email ? { replyTo: m.email } : {}),
    text: `${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${m.message}`,
    html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;color:#1A2F4A;line-height:1.6">
${rows.map(([k, v]) => `<p style="margin:0 0 6px"><strong>${k}:</strong> <bdi>${escapeHtml(v)}</bdi></p>`).join('\n')}
<div dir="auto" style="margin-top:16px;padding:16px;background:#f8fafc;white-space:pre-wrap">${escapeHtml(m.message)}</div>
</div>`,
  };
}
