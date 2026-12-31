/**
 * POST /api/admin/payments/reminder — send the patient a WhatsApp reminder for
 * one of the facility's pending online payments.
 * Body: { payment_transaction_id: string }
 *
 * With WHATSAPP_PAYMENT_REMINDER_TEMPLATE set, it goes out as that approved
 * template (texts in docs/whatsapp-templates.md) and can reach any patient.
 * Without it, it is a free-form text, which WhatsApp delivers only within 24
 * hours of the patient's last message to us. Either way success means WhatsApp
 * accepted the message, not that it was delivered.
 */

import { NextRequest, NextResponse } from 'next/server';
import {
  sendWhatsAppMessage,
  sendWhatsAppTemplate,
  whatsAppConfigured,
} from '@triaji/shared/lib/whatsapp/client';
import { authenticateAdmin } from '@/lib/auth/api-auth';
import { createAdminClient } from '@/lib/supabase/server';
import { findPayment, PAYMENT_ROLES } from '@/lib/billing/tenant-payments';

export const dynamic = 'force-dynamic';

type Lang = 'ar' | 'en';
type Profile = { preferred_language: string | null };

function reminderText(lang: Lang, args: { facility: string; reference: string; amount: number; link: string }) {
  const amount = args.amount.toFixed(2);
  const facility = args.facility ? `🏥 ${args.facility}\n` : '';
  return lang === 'en'
    ? `Payment reminder 🔔\n\n${facility}📄 Reference: ${args.reference}\n💰 Amount: EGP ${amount}\n\n💳 Pay now:\n${args.link}\n\nDoctorTrio 🏥`
    : `تذكير بفاتورة غير مسددة 🔔\n\n${facility}📄 رقم المرجع: ${args.reference}\n💰 المبلغ: ${amount} جنيه\n\n💳 ادفع دلوقتي:\n${args.link}\n\nدكتور تريو 🏥`;
}

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(request: NextRequest) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;
  const { admin } = authResult;

  if (!PAYMENT_ROLES.includes(admin.role)) return fail('Forbidden', 403);
  const isPlatformAdmin = admin.role === 'platform_admin';
  if (!isPlatformAdmin && !admin.tenant_id) return fail('No tenant associated', 400);

  const body = (await request.json().catch(() => null)) as { payment_transaction_id?: unknown } | null;
  const id = body?.payment_transaction_id;
  if (typeof id !== 'string' || !id) return fail('payment_transaction_id is required', 400);

  try {
    const supabase = createAdminClient();

    // Another facility's payment gets the same answer as one that does not exist.
    const payment = await findPayment(supabase, id);
    if (!payment || (!isPlatformAdmin && payment.owner_tenant_id !== admin.tenant_id)) {
      return fail('الدفعة دي مش موجودة.', 404);
    }
    if (payment.status !== 'pending') return fail('الدفعة دي مابقتش في انتظار الدفع.', 409);

    if (!whatsAppConfigured()) {
      console.error('[payments/reminder] WhatsApp is not configured');
      return fail('التذكير ماتبعتش: واتساب مش متفعّل على النظام.', 503);
    }

    const { data: patient, error: patientError } = await supabase
      .from('patients')
      .select('phone_number, patient_profiles(preferred_language)')
      .eq('id', payment.patient_id)
      .maybeSingle();
    if (patientError) throw new Error(patientError.message);
    if (!patient?.phone_number) return fail('مفيش رقم موبايل متسجّل للمريض.', 400);

    // One profile per patient, so this embeds as an object rather than a list.
    const profiles = patient.patient_profiles as unknown as Profile | Profile[] | null;
    const profile = Array.isArray(profiles) ? profiles[0] : profiles;
    const lang: Lang = profile?.preferred_language === 'en' ? 'en' : 'ar';

    let facility = '';
    if (payment.owner_tenant_id) {
      const { data: tenant, error: tenantError } = await supabase
        .from('tenants')
        .select('name_ar, name_en')
        .eq('id', payment.owner_tenant_id)
        .maybeSingle();
      if (tenantError) throw new Error(tenantError.message);
      facility = (lang === 'en' ? tenant?.name_en : null) ?? tenant?.name_ar ?? '';
    }

    const reference = payment.triaji_reference;
    const amount = Number(payment.amount_egp);
    const template = process.env['WHATSAPP_PAYMENT_REMINDER_TEMPLATE']?.trim();
    const baseUrl = process.env['NEXT_PUBLIC_APP_URL'] || 'https://app.doctortrio.online';
    const sent = template
      ? await sendWhatsAppTemplate(patient.phone_number, {
          name: template,
          language: lang,
          // Order and count must match docs/whatsapp-templates.md.
          body: [facility || (lang === 'en' ? 'DoctorTrio' : 'دكتور تريو'), reference, amount.toFixed(2)],
          urlButton: reference,
        })
      : await sendWhatsAppMessage(
          patient.phone_number,
          reminderText(lang, { facility, reference, amount, link: `${baseUrl}/${lang}/pay/${reference}` }),
        );
    if (!sent.success) {
      console.error('[payments/reminder] WhatsApp refused the message:', sent.error);
      return fail('التذكير ماتبعتش: واتساب رفض الرسالة.', 502);
    }

    // A free-form text reaches only patients who wrote to us in the last 24 hours.
    return NextResponse.json({ success: true, recent_chats_only: !template });
  } catch (err) {
    console.error('[payments/reminder]', err);
    return fail('حصلت مشكلة والتذكير ماتبعتش. حاول تاني.', 500);
  }
}
