const LIVE_SITE = 'https://doctortrio.online';

/**
 * The patient and doctor site's address, for links that leave this panel.
 *
 * On the live server an address on "localhost" is a copied development setting:
 * it opens nothing on anyone's device, so the live site is used instead.
 */
export function siteUrl(): string {
  const set = process.env['NEXT_PUBLIC_APP_URL']?.trim().replace(/\/+$/, '');
  if (!set) return LIVE_SITE;
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:|\/|$)/i.test(set);
  return isLocal && process.env.NODE_ENV === 'production' ? LIVE_SITE : set;
}
