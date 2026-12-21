import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorWorkspace, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { generateDueExpenses } from '@/lib/doctor/expenses';

export const dynamic = 'force-dynamic';

/** POST /api/doctor/recurring-expenses/run — create the expenses that are due now. Returns how many. */
export async function POST(request: NextRequest) {
  const account = await authenticateDoctorWorkspace(request);
  if (!account || !account.doctor_id) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const created = await generateDueExpenses(getDoctorServiceClient(), account.doctor_id);
  return NextResponse.json({ success: true, created });
}
