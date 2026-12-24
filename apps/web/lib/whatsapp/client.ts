/**
 * Re-export of the shared WhatsApp client, so the web and admin apps send
 * through the same provider. Keeps the existing `@/lib/whatsapp/client`
 * imports working.
 */

export * from '@triaji/shared/lib/whatsapp/client';
