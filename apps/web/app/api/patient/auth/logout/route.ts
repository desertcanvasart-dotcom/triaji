import { NextResponse } from 'next/server';

/**
 * POST /api/patient/auth/logout
 * Signs the patient out by clearing the session cookie set by verify-otp.
 */
export async function POST() {
  const response = NextResponse.json({ success: true });
  response.cookies.set('patient-token', '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 0,
    path: '/',
  });
  return response;
}
