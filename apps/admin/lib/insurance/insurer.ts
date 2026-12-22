/** Server helpers shared by the insurer panel's APIs (/api/admin/insurance/…). */
import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin } from '@/lib/auth/api-auth';
import type { AdminUser } from '@/lib/auth/types';
import { createAdminClient } from '@/lib/supabase/server';

export type Db = ReturnType<typeof createAdminClient>;
export type Row = Record<string, unknown>;

/** Who may use each part of the panel; the same split as its menu. */
const AREAS = {
  dashboard: ['insurance_admin'],
  settings: ['insurance_admin'],
  review: ['insurance_admin', 'insurance_reviewer'],
  payments: ['insurance_admin', 'insurance_finance'],
  pay: ['insurance_finance'],
} as const;

export const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
export const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
export const numOrNull = (v: unknown) => (v === null || v === undefined ? null : num(v));
export const one = (v: unknown): Row | null => ((Array.isArray(v) ? v[0] : v) as Row | undefined) ?? null;
export const str = (v: unknown, max = 1000) => (typeof v === 'string' ? v.trim().slice(0, max) || null : null);
export const patientName = (v: unknown) => str(one(v)?.name_ar) ?? 'مريض';
export const isDate = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);

/**
 * Signs the caller in for one area. `tenant` is the insurer every query must be
 * limited to; null only for a platform admin, who sees all of them. An insurer
 * account with no company is refused rather than shown everything.
 */
export async function insurerAccess(
  request: NextRequest,
  area: keyof typeof AREAS,
): Promise<{ admin: AdminUser; tenant: string | null; db: Db } | NextResponse> {
  const auth = await authenticateAdmin(request);
  if (auth instanceof NextResponse) return auth;
  const { admin } = auth;
  const platform = admin.role === 'platform_admin';
  if (!platform && !(AREAS[area] as readonly string[]).includes(admin.role)) return bad('مالكش صلاحية هنا.', 403);
  if (!platform && !admin.tenant_id) return bad('لا توجد شركة تأمين مرتبطة بحسابك.', 403);
  return { admin, tenant: platform ? null : admin.tenant_id, db: createAdminClient() };
}

export function insurerFailure(where: string, err: unknown): NextResponse {
  console.error(`[insurer] ${where} failed:`, err instanceof Error ? err.message : ((err as Row | null)?.message ?? err));
  return bad('حصل خطأ، حاول تاني.', 500);
}

export interface SlaHours {
  routine: number;
  urgent: number;
}
export const DEFAULT_SLA: SlaHours = { routine: 24, urgent: 4 };

/** The insurer's own answer times; the defaults for a platform admin. */
export async function slaHours(db: Db, tenant: string | null): Promise<SlaHours> {
  if (!tenant) return DEFAULT_SLA;
  const { data, error } = await db
    .from('tenant_config')
    .select('pre_auth_sla_hours, urgent_preauth_sla_hours')
    .eq('tenant_id', tenant)
    .maybeSingle();
  if (error) throw error;
  return {
    routine: num(data?.pre_auth_sla_hours) || DEFAULT_SLA.routine,
    urgent: num(data?.urgent_preauth_sla_hours) || DEFAULT_SLA.urgent,
  };
}

export const OPEN_PREAUTH = ['submitted', 'under_review'];
export const OPEN_CLAIM = ['submitted', 'under_review', 'appealed'];

/** When an answer is due; null once the request is answered. */
export function slaDeadline(row: Row, sla: SlaHours): string | null {
  if (!OPEN_PREAUTH.includes(String(row.status)) || !row.submitted_at) return null;
  const hours = row.urgency === 'urgent' || row.urgency === 'emergency' ? sla.urgent : sla.routine;
  return new Date(new Date(String(row.submitted_at)).getTime() + hours * 3_600_000).toISOString();
}
