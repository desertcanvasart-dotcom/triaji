// A small in-memory stand-in for the database, shared by the payment tests.
export type Row = Record<string, any>;

export interface StandIn {
  tables: Record<string, Row[]>;
  /** Runs once, just before the next change to the named table: another request getting in first. */
  before?: { table: string; run: () => unknown } | null;
  /** Makes retake_expired_booking fail, as when its migration is not applied. */
  rpcDown?: boolean;
}

const EXPIRED_NOTE = 'تم الإلغاء — انتهت صلاحية الدفع';

/** What migration 108 does, for one patient per slot. */
function retake(h: StandIn, id: string): string {
  const booking = h.tables.bookings!.find((b) => b.id === id);
  if (!booking) return 'NOT_FOUND';
  if (booking.status !== 'cancelled') return 'NOT_CANCELLED';
  const byExpiry =
    booking.cancellation_reason === 'payment_expired' || (!booking.cancelled_by && booking.notes_ar === EXPIRED_NOTE);
  if (!byExpiry) return 'OTHER_REASON';
  const slot = h.tables.doctor_availability!.find((s) => s.id === booking.slot_id);
  if (!slot) return 'NO_SLOT';
  if (Date.parse(slot.slot_datetime) <= Date.now()) return 'SLOT_PAST';
  if (slot.is_booked) return 'SLOT_TAKEN';
  slot.is_booked = true;
  Object.assign(booking, { status: 'confirmed', cancelled_at: null, cancelled_by: null, cancellation_reason: null });
  return 'RESTORED';
}

export const standInClient = (h: StandIn) => ({
  rpc: async (name: string, args?: Row) => {
    if (name === 'next_payment_reference') {
      return { data: `PAY-2026-00000${h.tables.payment_transactions!.length + 1}`, error: null };
    }
    if (h.rpcDown) return { data: null, error: { message: `function ${name} does not exist` } };
    return { data: retake(h, args!.p_booking_id), error: null };
  },
  from: (table: string) => {
    const tests: ((r: Row) => boolean)[] = [];
    let change: Row | null = null;
    const run = () => {
      if (change && h.before?.table === table) {
        const { run: first } = h.before;
        h.before = null;
        first();
      }
      const rows = h.tables[table]!.filter((r) => tests.every((ok) => ok(r)));
      if (change) rows.forEach((r) => Object.assign(r, change));
      return structuredClone(rows);
    };
    const one = async () => {
      const row = run()[0];
      return { data: row ?? null, error: row ? null : { message: 'no rows' } };
    };
    const query: Row = {
      select: () => query,
      limit: () => query,
      update: (c: Row) => ((change = c), query),
      eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), query),
      neq: (k: string, v: unknown) => (tests.push((r) => r[k] !== v), query),
      in: (k: string, v: unknown[]) => (tests.push((r) => v.includes(r[k])), query),
      lt: (k: string, v: string) => (tests.push((r) => r[k] < v), query),
      single: one,
      maybeSingle: async () => ({ ...(await one()), error: null }),
      insert: async (row: Row) => {
        h.tables[table]!.push({ id: `txn-${h.tables[table]!.length + 1}`, created_at: new Date().toISOString(), ...row });
        return { error: null };
      },
      then: (done: (v: unknown) => void) => done({ data: run(), error: null }),
    };
    return query;
  },
});
