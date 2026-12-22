import type { NextRequest } from 'next/server';
import { createInvoice, listInvoices } from '@/lib/billing/provider-invoices';

export const dynamic = 'force-dynamic';

export const GET = (request: NextRequest) => listInvoices(request, 'pharmacy');
export const POST = (request: NextRequest) => createInvoice(request, 'pharmacy');
