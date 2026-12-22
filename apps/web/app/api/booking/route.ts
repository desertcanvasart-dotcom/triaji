import { NextRequest, NextResponse } from 'next/server';
import { createBooking, createBookingPaymentPending, SlotTakenError, SlotNotFoundError } from '@/lib/booking/engine';
import { allowBookingAttempt } from '@/lib/booking/throttle';

interface BookingRequestBody {
  sessionId: string;
  doctorId: string;
  slotId: string;
  patientName: string;
  phoneNumber: string;
  notes?: string;
  payment_requested?: boolean;
  lang?: string;
}

/**
 * Validate Egyptian phone number format: 010/011/012/015 + 8 digits = 11 digits
 */
function isValidEgyptianPhone(phone: string): boolean {
  const cleaned = phone.replace(/[\s\-()]/g, '');
  return /^(010|011|012|015)\d{8}$/.test(cleaned);
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as BookingRequestBody;
    const { sessionId, doctorId, slotId, patientName, phoneNumber, notes, payment_requested, lang } = body;

    // Validate required fields
    if (!sessionId || !doctorId || !slotId || !patientName || !phoneNumber) {
      return NextResponse.json(
        { error: 'جميع الحقول مطلوبة: sessionId, doctorId, slotId, patientName, phoneNumber' },
        { status: 400 }
      );
    }

    // Validate phone format
    if (!isValidEgyptianPhone(phoneNumber)) {
      return NextResponse.json(
        { error: 'من فضلك أدخل رقم موبايل مصري صحيح' },
        { status: 400 }
      );
    }

    // Validate patient name
    if (patientName.trim().length < 2) {
      return NextResponse.json(
        { error: 'من فضلك أدخل اسمك بالكامل' },
        { status: 400 }
      );
    }

    // Guests book here (chat flow and the embeddable widget), so there is no
    // sign-in to lean on: throttle per IP and per phone instead.
    const cleanedPhone = phoneNumber.replace(/[\s\-()]/g, '');
    if (!(await allowBookingAttempt('triage-book', request, cleanedPhone))) {
      return NextResponse.json(
        { error: 'محاولات كتير، استنى شوية وحاول تاني' },
        { status: 429 }
      );
    }

    // ─── Payment-requested flow ───────────────────────────────────────
    if (payment_requested) {
      const result = await createBookingPaymentPending({
        sessionId,
        doctorId,
        slotId,
        patientName: patientName.trim(),
        phoneNumber: phoneNumber.trim(),
        notes,
      }, lang === 'en' ? 'en' : 'ar');

      return NextResponse.json(result);
    }

    // ─── Standard flow (no payment) ──────────────────────────────────
    const result = await createBooking({
      sessionId,
      doctorId,
      slotId,
      patientName: patientName.trim(),
      phoneNumber: phoneNumber.trim(),
      notes,
    });

    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof SlotTakenError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    if (err instanceof SlotNotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }

    console.error('[POST /api/booking] Error:', err);
    const message = err instanceof Error ? err.message : 'خطأ غير متوقع';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
