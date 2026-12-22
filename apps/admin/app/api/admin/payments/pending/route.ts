/**
 * GET /api/admin/payments/pending — the facility's 50 newest online payments
 * still waiting to be paid.
 *
 * Read here rather than in the browser: row level security gives signed-in
 * browsers no rows from payment_transactions.
 */

import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin } from '@/lib/auth/api-auth';
import { createAdminClient } from '@/lib/supabase/server';
import { listPayments, PAYMENT_ROLES } from '@/lib/billing/tenant-payments';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;

  const { admin } = authResult;

  if (!PAYMENT_ROLES.includes(admin.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  if (!admin.tenant_id) {
    return NextResponse.json({ error: 'No tenant associated' }, { status: 400 });
  }

  try {
    const payments = await listPayments(createAdminClient(), {
      tenantId: admin.tenant_id,
      status: 'pending',
      limit: 50,
    });
    return NextResponse.json({
      payments: payments.map((p) => ({
        id: p.id,
        triaji_reference: p.triaji_reference,
        amount_egp: Number(p.amount_egp),
        provider: p.provider,
        patient_name: p.patients?.name_ar ?? '-',
        created_at: p.created_at,
      })),
    });
  } catch (err) {
    console.error('[payments/pending]', err);
    return NextResponse.json({ error: 'Could not load payments.' }, { status: 500 });
  }
}
