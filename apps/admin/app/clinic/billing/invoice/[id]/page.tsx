import { loadReceipt, receiptLabel } from '@triaji/shared/lib/billing/receipt';
import { requireAdmin } from '@/lib/auth/session';
import { createAdminClient } from '@/lib/supabase/server';
import InvoiceReceipt from '@/components/billing/InvoiceReceipt';

export const dynamic = 'force-dynamic';

/** Printable receipt for one of this clinic's invoices (owner and billing roles — see middleware). */
export default async function ClinicInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const admin = await requireAdmin();
  const receipt = admin.tenant_id ? await loadReceipt(createAdminClient(), id, { tenantId: admin.tenant_id }) : null;

  if (!receipt) {
    return (
      <div dir="rtl" className="text-center py-20">
        <p className="text-gray-500">{receiptLabel('notFound', 'ar')}</p>
        <a href="/clinic/billing" className="mt-3 inline-block text-sm font-medium text-teal-700">
          {receiptLabel('back', 'ar')}
        </a>
      </div>
    );
  }
  return <InvoiceReceipt receipt={receipt} lang="ar" backHref="/clinic/billing" />;
}
