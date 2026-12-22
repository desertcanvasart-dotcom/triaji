import type { NextRequest } from 'next/server';
import { invoiceOptions } from '@/lib/billing/provider-invoices';

export const dynamic = 'force-dynamic';

export const GET = (request: NextRequest) => invoiceOptions(request, 'pharmacy');
