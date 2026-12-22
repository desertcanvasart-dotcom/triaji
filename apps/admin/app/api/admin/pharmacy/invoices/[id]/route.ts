import type { NextRequest } from 'next/server';
import { updateInvoice } from '@/lib/billing/provider-invoices';

export const dynamic = 'force-dynamic';

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return updateInvoice(request, 'pharmacy', (await params).id);
}
