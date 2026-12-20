import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { loadReceipt, receiptLabel } from '@triaji/shared/lib/billing/receipt';
import { authenticateWorkspaceToken, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import InvoiceReceipt from '@/components/billing/InvoiceReceipt';

export const dynamic = 'force-dynamic';

/**
 * Printable receipt for one of the doctor's invoices. Open to the doctor and
 * their assistants (the desk hands the patient the receipt), which is why it
 * sits outside the doctor-only portal layout and checks the session itself.
 */
export default async function DoctorInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const accessToken = (await cookies()).get('sb-access-token')?.value;
  const account = accessToken ? await authenticateWorkspaceToken(accessToken) : null;
  if (!account) redirect('/en/doctor/login');

  const receipt = account.doctor_id
    ? await loadReceipt(getDoctorServiceClient(), id, { doctorId: account.doctor_id })
    : null;

  if (!receipt) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center gap-3 font-cairo">
        <p className="text-gray-600">{receiptLabel('notFound', 'en')}</p>
        <a href="/en/doctor/today" className="text-sm font-medium text-[#0D7A7A]">
          {receiptLabel('back', 'en')}
        </a>
      </main>
    );
  }
  return <InvoiceReceipt receipt={receipt} lang="en" backHref="/en/doctor/today" />;
}
