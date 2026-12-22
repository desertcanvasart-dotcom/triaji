import type { NextRequest } from 'next/server';
import { getInsurance, postInsurance } from '@/lib/billing/provider-insurance';

export const dynamic = 'force-dynamic';

export const GET = (request: NextRequest) => getInsurance(request, 'pharmacy');
export const POST = (request: NextRequest) => postInsurance(request, 'pharmacy');
