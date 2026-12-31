import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin } from '@/lib/auth/api-auth';
import { createAdminClient } from '@/lib/supabase/server';
import { sendEmail } from '@triaji/shared/lib/email/client';
import { facilityOwners } from '@/lib/auth/facilities';

export const dynamic = 'force-dynamic';

const NEW_LOGIN = 'You can sign in to your dashboard with the email and password you registered.';
const SAME_LOGIN =
  'Sign in to your dashboard with the email and password you already use, then choose it from the facility list at the top of the menu.';

function liveEmailHtml(name: string, facility: string, howToOpen: string): string {
  return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#1A2F4A;line-height:1.7">
  <h2 style="color:#0d9488;margin:0 0 16px">DoctorTrio</h2>
  <p>Hi ${name},</p>
  <p><strong>${facility}</strong> is now approved and live on DoctorTrio. ${howToOpen}</p>
  <p style="margin:20px 0"><a href="https://admin.doctortrio.online" style="display:inline-block;background:#0d9488;color:#fff;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:12px">Go to your dashboard</a></p>
  <p style="margin-top:24px;font-size:12px;color:#94a3b8">This is an automated message from the DoctorTrio platform.</p>
</div>`;
}

/** POST /api/admin/provider-approvals/[tenantId] — approve: activate tenant + its admin user(s) */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ tenantId: string }> }
) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;
  if (authResult.admin.role !== 'platform_admin') {
    return NextResponse.json({ error: 'Platform admin only.' }, { status: 403 });
  }

  const { tenantId } = await params;
  const supabase = createAdminClient();

  const { data: tenant, error: tenantError } = await supabase
    .from('tenants')
    .update({ is_active: true })
    .eq('id', tenantId)
    .select('name_en')
    .single();

  if (tenantError || !tenant) {
    return NextResponse.json({ error: tenantError?.message ?? 'Facility not found.' }, { status: 404 });
  }

  const { data: users, error: usersError } = await supabase
    .from('admin_users')
    .update({ is_active: true })
    .eq('tenant_id', tenantId)
    .select('name, email');

  if (usersError) {
    return NextResponse.json({ error: usersError.message }, { status: 500 });
  }

  // Tell the facility it's live (best-effort).
  const owners = await facilityOwners(supabase, [tenantId]);
  const recipients = [
    ...(users ?? []).map((u) => ({ name: u.name as string, email: u.email as string, how: NEW_LOGIN })),
    ...owners.map((o) => ({ name: o.name, email: o.email, how: SAME_LOGIN })),
  ];
  for (const r of recipients) {
    await sendEmail({
      to: r.email,
      subject: `${tenant.name_en} is now live on DoctorTrio`,
      html: liveEmailHtml(r.name ?? 'there', tenant.name_en as string, r.how),
    }).catch(() => undefined);
  }

  return NextResponse.json({ success: true, activated_users: users?.length ?? 0 });
}

/**
 * DELETE /api/admin/provider-approvals/[tenantId] — reject: remove the pending
 * facility and the login that was created for it. A login that is also something
 * else (a doctor, or in use) is never deleted.
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ tenantId: string }> }
) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;
  if (authResult.admin.role !== 'platform_admin') {
    return NextResponse.json({ error: 'Platform admin only.' }, { status: 403 });
  }

  const { tenantId } = await params;
  const supabase = createAdminClient();

  // Guard: only reject a still-pending (inactive) facility.
  const { data: tenant } = await supabase
    .from('tenants')
    .select('id, is_active')
    .eq('id', tenantId)
    .single();
  if (!tenant) {
    return NextResponse.json({ error: 'Facility not found.' }, { status: 404 });
  }
  if (tenant.is_active) {
    return NextResponse.json({ error: 'Facility is already active; deactivate it first.' }, { status: 409 });
  }

  const { data: users, error: usersError } = await supabase
    .from('admin_users')
    .select('id, is_active')
    .eq('tenant_id', tenantId);
  if (usersError) {
    return NextResponse.json({ error: usersError.message }, { status: 500 });
  }
  // A new registration has only its own inactive login. Active logins mean the
  // facility was live before and has been switched off: not a request to reject.
  if ((users ?? []).some((u) => u.is_active)) {
    return NextResponse.json(
      { error: 'This facility has active logins, so it is not a new registration. Manage it from Tenants.' },
      { status: 409 }
    );
  }

  // Remove the logins made for this registration, then the rows. A facility a
  // doctor added has no login of its own: its admin_facilities row goes with the
  // tenant, and the doctor's login stays as it is.
  const userIds = (users ?? []).map((u) => u.id as string);
  if (userIds.length > 0) {
    const { data: doctors, error: doctorsError } = await supabase
      .from('doctor_accounts')
      .select('id')
      .in('id', userIds);
    if (doctorsError) {
      return NextResponse.json({ error: doctorsError.message }, { status: 500 });
    }
    const keep = new Set((doctors ?? []).map((d) => d.id as string));
    for (const id of userIds) {
      if (!keep.has(id)) await supabase.auth.admin.deleteUser(id).catch(() => undefined);
    }
  }
  await supabase.from('admin_users').delete().eq('tenant_id', tenantId);
  await supabase.from('tenant_config').delete().eq('tenant_id', tenantId);

  const { error: delError } = await supabase.from('tenants').delete().eq('id', tenantId);
  if (delError) {
    return NextResponse.json({ error: delError.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
