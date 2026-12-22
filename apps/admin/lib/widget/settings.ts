/** Checks for the widget settings a hospital may change (Widget & Embed page). */

export interface WidgetSettings {
  logo_url: string | null;
  primary_color: string;
  welcome_message_ar: string;
  widget_domains: string[];
  booking_mode: string;
}

export const DEFAULT_COLOR = '#0D7A7A';

const HOSTNAME = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/;

/** '0D7A7A' or '#0D7A7A' → '#0D7A7A'. Older rows were saved without the '#'. */
export function toHexColor(value: unknown): string | null {
  const match = typeof value === 'string' ? /^#?([0-9a-f]{6})$/i.exec(value.trim()) : null;
  return match ? `#${match[1]}` : null;
}

function isWebAddress(value: string): boolean {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

/**
 * Turn a request body into the columns to write. Only the fields listed here
 * can be written; anything else in the body is ignored.
 */
export function parseWidgetSettings(
  body: unknown,
): { row: Partial<WidgetSettings> } | { error: string } {
  if (!body || typeof body !== 'object') return { error: 'Invalid request.' };
  const input = body as Record<string, unknown>;
  const row: Partial<WidgetSettings> = {};

  if (input['logo_url'] !== undefined) {
    const raw = input['logo_url'] ?? '';
    const logo = typeof raw === 'string' ? raw.trim() : null;
    if (logo === null || logo.length > 2000 || (logo && !isWebAddress(logo))) {
      return { error: 'Logo URL must be a full web address starting with https://' };
    }
    row.logo_url = logo || null;
  }

  if (input['primary_color'] !== undefined) {
    const color = toHexColor(input['primary_color']);
    if (!color) return { error: 'Primary color must be a 6-digit color code, like #0D7A7A.' };
    row.primary_color = color;
  }

  if (input['welcome_message_ar'] !== undefined) {
    const message = input['welcome_message_ar'];
    if (typeof message !== 'string' || message.length > 1000) {
      return { error: 'Welcome message must be text of up to 1000 characters.' };
    }
    row.welcome_message_ar = message;
  }

  if (input['widget_domains'] !== undefined) {
    const domains = input['widget_domains'];
    if (!Array.isArray(domains) || domains.length > 50) {
      return { error: 'Allowed domains must be a list of up to 50 domains.' };
    }
    const clean = new Set<string>();
    for (const value of domains) {
      const domain = typeof value === 'string' ? value.trim().toLowerCase() : '';
      if (!HOSTNAME.test(domain)) {
        return { error: `"${String(value)}" is not a domain. Use a form like cairo-hospital.com` };
      }
      clean.add(domain);
    }
    row.widget_domains = Array.from(clean);
  }

  // The other modes need a working hospital system link, set up on the HIS page.
  if (input['booking_mode'] !== undefined) {
    if (input['booking_mode'] !== 'native') return { error: 'This booking mode is not available yet.' };
    row.booking_mode = 'native';
  }

  if (Object.keys(row).length === 0) return { error: 'Nothing to update.' };
  return { row };
}
