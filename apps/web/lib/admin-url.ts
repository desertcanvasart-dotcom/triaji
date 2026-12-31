/** The provider (admin) app: its own env var, else local dev on :3001, else production. */
export function adminUrl(): string {
  const env = process.env.NEXT_PUBLIC_ADMIN_URL;
  if (env) return env.replace(/\/$/, '');
  if (typeof window !== 'undefined' && /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)) {
    return 'http://localhost:3001';
  }
  return 'https://admin.doctortrio.online';
}
