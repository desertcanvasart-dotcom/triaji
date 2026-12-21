import { NextRequest, NextResponse } from 'next/server';
import { normalizePatientPhone } from '@triaji/shared/constants/phone';
import { authenticateDoctorWorkspace, getDoctorServiceClient } from '@/lib/auth/doctor-account';

export const dynamic = 'force-dynamic';

type Locale = 'ar' | 'en';

const T = {
  unauthorized: { ar: 'سجّل دخولك الأول', en: 'Please sign in first' },
  noProfile: { ar: 'حسابك مش مربوط بملف دكتور', en: 'Your account is not linked to a doctor profile' },
  failed: { ar: 'تعذّر تحميل المرضى', en: 'Could not load your patients' },
} as const;

/** Cairo wall clock as a floating "naive-Z" ISO string, the way appointments are stored. */
function cairoNowFloating(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date());
  const v = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return `${v('year')}-${v('month')}-${v('day')}T${v('hour')}:${v('minute')}:${v('second')}.000Z`;
}

const clip = (s: string | null | undefined, n = 220) => {
  const t = (s ?? '').replace(/\s+/g, ' ').trim();
  return t ? (t.length > n ? `${t.slice(0, n - 1)}…` : t) : null;
};

interface PatientRow {
  name_ar: string | null;
  phone_number: string | null;
}

interface Summary {
  patient_id: string;
  name: string | null;
  phone: string;
  visits: number;
  no_shows: number;
  first_visit: string | null;
  last_visit: string | null;
  last_booking_id: string | null;
  next_visit: string | null;
  next_booking_id: string | null;
  note: {
    date: string | null;
    complaint: string | null;
    assessment: string | null;
    plan: string | null;
    follow_up: string | null;
  } | null;
}

/**
 * GET /api/doctor/patient-summaries?q=&locale= — every patient this doctor has
 * booked, one row per person: visits, last and next appointment, and the latest
 * visit note (complaint, assessment, plan). Assistants get the same list
 * without the notes.
 */
export async function GET(request: NextRequest) {
  const locale: Locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  const account = await authenticateDoctorWorkspace(request);
  if (!account) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });
  // An assistant gets the front-desk view: who the patients are and when they
  // come next, never the visit notes (complaint, assessment, plan).
  const clinical = account.actor.role === 'doctor';
  if (!account.doctor_id) return NextResponse.json({ error: T.noProfile[locale] }, { status: 400 });

  const supabase = getDoctorServiceClient();
  const { data: bookings, error } = await supabase
    .from('bookings')
    .select('id, patient_id, appointment_datetime, status, patients(name_ar, phone_number)')
    .eq('doctor_id', account.doctor_id)
    .order('appointment_datetime', { ascending: false })
    .limit(5000);
  if (error) {
    console.error('[doctor/patient-summaries] bookings failed:', error);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }

  const now = Date.parse(cairoNowFloating());
  const one = (v: PatientRow | PatientRow[] | null): PatientRow | null => (Array.isArray(v) ? (v[0] ?? null) : v);
  const byPatient = new Map<string, Summary>();

  // Newest first: the first past visit seen is the last one; future ones keep
  // overwriting so the soonest wins.
  for (const b of bookings ?? []) {
    const pid = b.patient_id as string | null;
    if (!pid) continue;
    const p = one(b.patients as PatientRow | PatientRow[] | null);
    let row = byPatient.get(pid);
    if (!row) {
      row = {
        patient_id: pid,
        name: p?.name_ar ?? null,
        phone: normalizePatientPhone(p?.phone_number) ?? '',
        visits: 0,
        no_shows: 0,
        first_visit: null,
        last_visit: null,
        last_booking_id: null,
        next_visit: null,
        next_booking_id: null,
        note: null,
      };
      byPatient.set(pid, row);
    }
    const at = b.appointment_datetime as string;
    const atMs = Date.parse(at);
    const status = b.status as string;
    if (status === 'cancelled') continue;
    if (status === 'no_show') { row.no_shows += 1; continue; }
    if (atMs >= now && (status === 'pending' || status === 'confirmed')) {
      row.next_visit = at;
      row.next_booking_id = b.id as string;
      continue;
    }
    if (atMs < now || status === 'completed') {
      row.visits += 1;
      row.first_visit = at;
      if (!row.last_visit) {
        row.last_visit = at;
        row.last_booking_id = b.id as string;
      }
    }
  }

  let rows = [...byPatient.values()];
  const q = (request.nextUrl.searchParams.get('q') ?? '').trim().toLowerCase().slice(0, 60);
  if (q) {
    const digits = q.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/\D/g, '');
    rows = rows.filter((r) => (r.name ?? '').toLowerCase().includes(q) || (digits.length >= 3 && r.phone.includes(digits)));
  }
  // First-timers with a booking coming up lead (soonest first), so a new
  // patient is never buried; everyone else by most recent visit.
  const ms = (v: string | null) => (v ? Date.parse(v) : 0);
  rows.sort((a, b) => {
    const aNew = !a.last_visit && !!a.next_visit;
    const bNew = !b.last_visit && !!b.next_visit;
    if (aNew !== bNew) return aNew ? -1 : 1;
    if (aNew) return ms(a.next_visit) - ms(b.next_visit);
    return ms(b.last_visit) - ms(a.last_visit);
  });
  const total = rows.length;
  rows = rows.slice(0, 300);

  // Latest visit note per patient, written by this doctor (doctor only).
  const ids = rows.map((r) => r.patient_id);
  if (clinical && ids.length) {
    const { data: notes } = await supabase
      .from('session_summaries')
      .select('patient_id, appointment_datetime, created_at, chief_complaint_ar, doctor_assessment_ar, doctor_assessment_en, doctor_plan_ar, doctor_plan_en, doctor_followup_ar, doctor_notes_ar')
      .eq('doctor_id', account.doctor_id)
      .in('patient_id', ids)
      .order('created_at', { ascending: false })
      .limit(2000);
    const seen = new Set<string>();
    const rowById = new Map(rows.map((r) => [r.patient_id, r]));
    for (const n of notes ?? []) {
      const pid = n.patient_id as string;
      if (seen.has(pid)) continue;
      seen.add(pid);
      const row = rowById.get(pid);
      if (!row) continue;
      const assessment = locale === 'en' ? n.doctor_assessment_en || n.doctor_assessment_ar : n.doctor_assessment_ar || n.doctor_assessment_en;
      const plan = locale === 'en' ? n.doctor_plan_en || n.doctor_plan_ar : n.doctor_plan_ar || n.doctor_plan_en;
      row.note = {
        date: ((n.appointment_datetime ?? n.created_at) as string | null) ?? null,
        complaint: clip(n.chief_complaint_ar as string | null, 140),
        assessment: clip((assessment as string | null) ?? (n.doctor_notes_ar as string | null)),
        plan: clip(plan as string | null),
        follow_up: clip(n.doctor_followup_ar as string | null, 140),
      };
    }
  }

  return NextResponse.json({
    clinical,
    total,
    patients: rows.map((r) => ({ ...r, phone: r.phone ? `${r.phone.slice(0, 3)}****${r.phone.slice(-4)}` : '' })),
  });
}
