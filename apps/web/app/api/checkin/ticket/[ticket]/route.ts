import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@triaji/shared/supabase';
import { verifyTicketToken } from '@/lib/display-token';
import { TICKET_COLUMNS, loadDoctorHeader, ticketView, type TicketEntry } from '@/lib/checkin';

export const dynamic = 'force-dynamic';

/**
 * GET /api/checkin/ticket/[ticket] — a patient's live queue ticket: their
 * number, how many are ahead, the number in the room, and whether it is their
 * turn. Public (the signed ticket is the credential); short name only.
 */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ ticket: string }> }) {
  const entryId = verifyTicketToken((await params).ticket);
  if (!entryId) return NextResponse.json({ error: 'invalid_ticket' }, { status: 404 });

  try {
    const supabase = createServerClient();
    const { data: entry } = await supabase.from('clinic_queue').select(TICKET_COLUMNS).eq('id', entryId).maybeSingle();
    if (!entry) return NextResponse.json({ error: 'invalid_ticket' }, { status: 404 });

    const header = await loadDoctorHeader(supabase, (entry as TicketEntry).doctor_id);
    if (!header) return NextResponse.json({ error: 'invalid_ticket' }, { status: 404 });

    return NextResponse.json(await ticketView(supabase, entry as TicketEntry, header), {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    console.error('[checkin/ticket] failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'unavailable' }, { status: 500 });
  }
}
