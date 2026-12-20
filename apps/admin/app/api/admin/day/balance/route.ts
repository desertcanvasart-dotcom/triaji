import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin, requireClinicAccess } from '@/lib/auth/api-auth';
import { createAdminClient } from '@/lib/supabase/server';
import { openInvoices } from '@/lib/clinic/balances';
import { normalizePatientPhone } from '@triaji/shared/constants/phone';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/day/balance?phone=…
 * What one patient still owes this clinic: their invoices with money left on
 * them, oldest first. The phone identifies the patient across visits.
 */
export async function GET(request: NextRequest) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;
  const { admin } = authResult;
  const clinicCheck = requireClinicAccess(admin);
  if (clinicCheck) return clinicCheck;

  const tenantId = admin.tenant_id;
  if (!tenantId) return NextResponse.json({ error: 'Tenant ID required' }, { status: 400 });

  const raw = request.nextUrl.searchParams.get('phone') ?? '';
  const phone = normalizePatientPhone(raw) ?? raw.trim();
  if (!phone) return NextResponse.json({ error: 'phone is required' }, { status: 400 });

  const supabase = createAdminClient();
  const invoices = (await openInvoices(supabase, tenantId)).filter((i) => i.phone === phone);
  const total = Math.round(invoices.reduce((sum, i) => sum + i.remaining_egp, 0) * 100) / 100;

  return NextResponse.json({ phone, total_remaining_egp: total, invoices });
}
