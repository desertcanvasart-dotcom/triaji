import { floatingNow } from '@/lib/slots';

/** Statuses a patient can still cancel from. */
export const CANCELLABLE_STATUSES = ['pending', 'confirmed'] as const;

export type CancelBlock = 'status' | 'past' | 'paid';

/**
 * Why a patient cannot cancel this booking themselves, or null when they can.
 * A booking already paid online is left to the clinic, which handles the money.
 */
export function cancelBlock(
  booking: { status: string; appointment_datetime: string },
  paidOnline: boolean,
  now: Date = floatingNow(),
): CancelBlock | null {
  if (!(CANCELLABLE_STATUSES as readonly string[]).includes(booking.status)) return 'status';
  if (new Date(booking.appointment_datetime).getTime() <= now.getTime()) return 'past';
  if (paidOnline) return 'paid';
  return null;
}
