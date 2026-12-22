import { loadProviderReceipt, receiptLabel } from '@triaji/shared/lib/billing/receipt';
import { requireAdmin } from '@/lib/auth/session';
import { canBill } from '@/lib/billing/provider-invoices';
import { createAdminClient } from '@/lib/supabase/server';
import InvoiceReceipt from '@/components/billing/InvoiceReceipt';

export const dynamic = 'force-dynamic';

/** Printable receipt for one of this pharmacy's invoices. */
export default async function PharmacyInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const admin = await requireAdmin();
  const receipt =
    admin.tenant_id && canBill('pharmacy', admin.role)
      ? await loadProviderReceipt(createAdminClient(), 'pharmacy', id, admin.tenant_id)
      : null;

  if (!receipt) {
    return (
      <div dir="rtl" className="py-20 text-center">
        <p className="text-gray-600">{receiptLabel('notFound', 'ar')}</p>
        <a href="/pharmacy/billing" className="mt-3 inline-block text-sm font-medium text-teal-700">
          {receiptLabel('back', 'ar')}
        </a>
      </div>
    );
  }
  return <InvoiceReceipt receipt={receipt} lang="ar" backHref="/pharmacy/billing" />;
}
