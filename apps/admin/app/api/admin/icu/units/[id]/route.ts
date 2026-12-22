import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin } from '@/lib/auth/api-auth';
import { canEditUnits, changeUnit } from '@/lib/icu-units';
import { createAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

async function change(request: NextRequest, { params }: Params, read: () => Promise<Record<string, unknown>>) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;
  const { admin } = authResult;
  if (!canEditUnits(admin)) {
    return NextResponse.json({ error: 'Only the hospital’s Tenant Admin can change ICU units.' }, { status: 403 });
  }

  let input: Record<string, unknown>;
  try {
    input = await read();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const result = await changeUnit(createAdminClient(), admin, (await params).id, input ?? {});
  return 'error' in result
    ? NextResponse.json({ error: result.error }, { status: result.status })
    : NextResponse.json({ unit: result.unit });
}

/** PUT /api/admin/icu/units/[id] — edit a unit, or restore it with is_active: true */
export async function PUT(request: NextRequest, context: Params) {
  return change(request, context, () => request.json());
}

/** DELETE /api/admin/icu/units/[id] — archive (nothing is deleted) */
export async function DELETE(request: NextRequest, context: Params) {
  return change(request, context, async () => ({ is_active: false }));
}
