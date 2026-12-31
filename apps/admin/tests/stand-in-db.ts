/**
 * A small stand-in for Supabase (auth + PostgREST) that follows the live rules:
 * the browser key reads no rows and its writes change nothing without an error,
 * the service key sees everything, and an unknown column is an error.
 *
 * The access token is simply the admin user's id.
 */
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

type Row = Record<string, unknown>;

export const SERVICE_KEY = 'stand-in-service-key';
export const BROWSER_KEY = 'stand-in-browser-key';

/** Columns as on the live database (only the tables these screens touch). */
const COLUMNS: Record<string, string[]> = {
  admin_users: ['id', 'tenant_id', 'role', 'name', 'email', 'is_active', 'created_at', 'chain_id', 'branch_tenant_id', 'phone'],
  admin_facilities: ['user_id', 'tenant_id', 'role', 'created_at'],
  doctor_accounts: ['id', 'doctor_id', 'name_ar', 'email', 'syndicate_number', 'clinic_mode', 'verification_status'],
  tenants: ['id', 'name_ar', 'name_en', 'slug', 'tier', 'is_active', 'created_at'],
  tenant_config: [
    'id', 'tenant_id', 'logo_url', 'primary_color', 'welcome_message_ar', 'widget_domains', 'booking_mode',
    'accepts_online_payment', 'payment_providers', 'fawry_merchant_code', 'paymob_integration_id', 'vf_merchant_code',
    'bank_account_iban', 'clinic_booking_mode', 'clinic_specialty_ar', 'clinic_specialty_en', 'num_doctors',
    'has_walk_in_queue', 'queue_whatsapp_enabled', 'queue_sms_fallback', 'estimated_minutes_per_patient',
    'opening_time', 'closing_time', 'working_days', 'clinic_floor_ar', 'clinic_phone', 'staff_discount_max_pct',
    'lab_type', 'accreditation_number', 'medical_director_ar', 'turnaround_hours', 'urgent_turnaround_hours',
    'accepts_walk_ins', 'home_collection', 'home_collection_fee_egp', 'collection_notes_ar',
    'latitude', 'longitude', 'address_ar', 'address_en',
  ],
  payment_transactions: [
    'id', 'payable_type', 'payable_id', 'patient_id', 'provider', 'amount_egp', 'status', 'triaji_reference',
    'completed_at', 'created_at',
  ],
  patients: ['id', 'tenant_id', 'phone_number', 'name_ar'],
  // Live columns plus migration 104 (title_en, phone, bio_en, years_of_experience).
  doctors: [
    'id', 'tenant_id', 'name_ar', 'name_en', 'title_ar', 'title_en', 'specialty_id', 'sub_specialty_ids', 'bio_ar',
    'bio_en', 'photo_url', 'phone', 'languages', 'governorate_id', 'clinic_address_ar', 'location',
    'consultation_fee_egp', 'accepts_insurance', 'insurance_providers', 'accepting_new_patients',
    'available_for_booking', 'years_of_experience', 'rating_avg', 'rating_count', 'is_active', 'created_at',
  ],
  icu_units: [
    'id', 'tenant_id', 'unit_type', 'unit_name_ar', 'unit_name_en', 'total_beds', 'available_beds', 'occupied_beds',
    'floor_ar', 'floor_en', 'phone_direct', 'accepts_transfers', 'his_unit_id', 'last_his_sync_at', 'update_source',
    'is_active', 'closure_reason_ar', 'created_at', 'updated_at',
  ],
  icu_unit_changes: [
    'id', 'icu_unit_id', 'tenant_id', 'action', 'before', 'after', 'changed_by', 'changed_by_name', 'created_at',
  ],
  icu_transfer_requests: ['id', 'receiving_tenant_id', 'icu_unit_id', 'status'],
  callback_requests: [
    'id', 'tenant_id', 'session_id', 'patient_name', 'phone', 'specialty_id', 'urgency_level', 'status', 'handled_by',
    'handled_by_name', 'handled_at', 'created_at',
  ],
  doctor_tenants: ['doctor_id', 'tenant_id', 'is_primary', 'created_at'],
  specialties: ['id', 'name_ar', 'name_en', 'is_active'],
  governorates: ['id', 'name_ar', 'name_en', 'code'],
  bookings: ['id', 'tenant_id', 'status', 'appointment_datetime', 'created_at', 'doctor_id', 'patient_id'],
  clinic_queue: [
    'id', 'tenant_id', 'doctor_id', 'patient_id', 'patient_name_ar', 'patient_phone', 'queue_number', 'source',
    'booking_id', 'queue_date',
  ],
  clinic_invoices: [
    'id', 'tenant_id', 'patient_pays_egp', 'subtotal_egp', 'status', 'payment_method', 'invoice_number',
    'invoice_date', 'patient_name_ar', 'doctor_id', 'created_at', 'discount_egp', 'insurance_covered',
    'insurance_rejected_egp', 'insurance_reject_reason', 'insurer_id', 'insurance_claim_ref', 'insurance_submitted_on',
  ],
  clinic_invoice_payments: ['id', 'invoice_id', 'amount_egp'],
  doctor_insurers: [
    'id', 'doctor_id', 'name', 'provider_code', 'coverage_pct', 'payment_terms_days', 'phone', 'email', 'notes',
    'active', 'created_at', 'discount_pct',
  ],
  doctor_insurer_prices: ['insurer_id', 'visit_type_id', 'price_egp', 'created_at'],
  doctor_visit_types: ['id', 'doctor_id', 'tenant_id', 'name', 'duration_minutes', 'is_default', 'created_at', 'price_egp'],
  doctor_insurer_allocations: ['id', 'invoice_id', 'amount_egp'],
  insurance_providers: ['id', 'code', 'name_ar', 'name_en', 'type', 'logo_url', 'is_active', 'sort_order'],
  pharmacy_invoices: ['id', 'tenant_id'],
  lab_order_routing: ['id', 'lab_tenant_id'],
  insurance_claims: ['id', 'provider_tenant_id'],
};

export interface StandInDb {
  url: string;
  tables: Record<string, Row[]>;
  /** Tables whose requests fail, to check that screens show an error. */
  broken: Set<string>;
  /** Logins removed through the auth admin API. */
  deletedLogins: string[];
  close: () => Promise<void>;
}

/**
 * @param without columns to leave out of a table, or null to leave the table out: a database
 *                that has not had a migration yet.
 */
export async function startStandInDb(
  seed: Record<string, Row[]>,
  port = 0,
  without: Record<string, string[] | null> = {},
): Promise<StandInDb> {
  const tables: Record<string, Row[]> = {};
  for (const name of Object.keys(COLUMNS)) tables[name] = structuredClone(seed[name] ?? []);
  const columnsOf = (name: string): string[] | undefined => {
    const gone = without[name];
    return gone === null ? undefined : COLUMNS[name]?.filter((c) => !gone?.includes(c));
  };
  const broken = new Set<string>();
  const deletedLogins: string[] = [];

  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const reply = (status: number, body: unknown) => {
        res.writeHead(status, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Headers': '*',
          'Access-Control-Allow-Methods': '*',
        });
        res.end(JSON.stringify(body));
      };
      if (req.method === 'OPTIONS') return reply(200, {});

      const url = new URL(req.url ?? '/', 'http://stand-in');
      const token = (req.headers['authorization'] ?? '').replace('Bearer ', '');

      if (url.pathname === '/auth/v1/user') {
        const user = tables['admin_users']!.find((u) => u['id'] === token);
        return user ? reply(200, { id: user['id'], aud: 'authenticated' }) : reply(401, { message: 'bad token' });
      }

      if (req.method === 'DELETE' && url.pathname.startsWith('/auth/v1/admin/users/')) {
        deletedLogins.push(url.pathname.split('/').pop()!);
        return reply(200, {});
      }

      const name = url.pathname.replace('/rest/v1/', '');
      const columns = columnsOf(name);
      if (!columns) return reply(404, { code: 'PGRST205', message: `Could not find the table 'public.${name}' in the schema cache` });
      if (broken.has(name)) return reply(500, { message: `${name} is down` });

      const isService = req.headers['apikey'] === SERVICE_KEY;
      const single = (req.headers['accept'] ?? '').includes('vnd.pgrst.object');
      const unknown = (col: string) => !columns.includes(col);
      const missing = (col: string) =>
        reply(400, { code: '42703', message: `column ${name}.${col} does not exist` });

      const select = url.searchParams.get('select') ?? '*';
      // Embedded tables, innermost first.
      let flat = select;
      while (flat.includes('(')) flat = flat.replace(/[^,()]*\([^()]*\)/g, '');
      const plain = flat.split(',').filter((c) => c && c !== '*');
      for (const col of plain) {
        const real = col.split(':').pop()!;
        if (unknown(real)) return missing(real);
      }

      // Row level security: only the service key passes a policy.
      let rows = isService ? tables[name]! : [];
      for (const [key, value] of url.searchParams) {
        if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(key)) continue;
        if (unknown(key)) return missing(key);
        const [, op, arg = ''] = /^(\w+)\.(.*)$/.exec(value) ?? [];
        const list = arg.slice(1, -1).split(',').map((v) => v.replace(/^"|"$/g, ''));
        rows = rows.filter((r) => {
          const v = String(r[key]);
          if (op === 'eq') return v === arg;
          if (op === 'in') return list.includes(v);
          if (op === 'gte') return v >= arg;
          if (op === 'lte') return v <= arg;
          return true;
        });
      }

      if (req.method === 'POST' || req.method === 'PATCH') {
        const body = JSON.parse(Buffer.concat(chunks).toString() || '{}') as Row | Row[];
        const sent = Array.isArray(body) ? body : [body];
        const bad = sent.flatMap((row) => Object.keys(row)).find(unknown);
        if (bad) return missing(bad);
        if (!isService) {
          // An UPDATE that matches no visible row is not an error; an INSERT is.
          return req.method === 'PATCH'
            ? reply(200, [])
            : reply(403, { code: '42501', message: 'new row violates row-level security policy' });
        }
        const conflict = url.searchParams.get('on_conflict')?.split(',');
        if (req.method === 'POST') {
          rows = sent.map((values) => {
            const existing = conflict && tables[name]!.find((r) => conflict.every((c) => r[c] === values[c]));
            const row: Row = existing ?? (unknown('id') ? {} : { id: randomUUID() });
            if (!existing && !unknown('created_at')) row['created_at'] = new Date().toISOString();
            if (!existing) tables[name]!.push(row);
            return Object.assign(row, values);
          });
        } else {
          rows.forEach((r) => Object.assign(r, body));
        }
      }

      if (req.method === 'DELETE' && isService) {
        const gone = new Set(rows);
        tables[name] = tables[name]!.filter((r) => !gone.has(r));
      }

      const order = url.searchParams.get('order')?.split(',')[0]?.split('.');
      if (order) {
        const [col, dir] = order as [string, string?];
        rows = [...rows].sort((a, b) => String(a[col]).localeCompare(String(b[col])) * (dir === 'desc' ? -1 : 1));
      }
      const offset = Number(url.searchParams.get('offset') ?? 0);
      rows = rows.slice(offset, offset + Number(url.searchParams.get('limit') ?? 1000));

      const picked = rows.map((r) => {
        const out: Row = select.includes('*') ? { ...r } : {};
        for (const col of plain) {
          const [alias, real] = col.includes(':') ? col.split(':') : [col, col];
          out[alias!] = r[real!] ?? null;
        }
        if (select.includes('patients:patient_id')) {
          out['patients'] = tables['patients']!.find((p) => p['id'] === r['patient_id']) ?? null;
        }
        if (select.includes('doctor_insurers(')) {
          out['doctor_insurers'] = tables['doctor_insurers']!.find((i) => i['id'] === r['insurer_id']) ?? null;
        }
        // One profile per patient (unique patient_id), so PostgREST gives an object.
        if (select.includes('patient_profiles(')) out['patient_profiles'] = r['patient_profiles'] ?? null;
        return out;
      });

      if (!single) return reply(200, picked);
      return picked.length === 1
        ? reply(200, picked[0])
        : reply(406, { code: 'PGRST116', message: 'not a single row', details: `The result contains ${picked.length} rows` });
    });
  });

  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    tables,
    broken,
    deletedLogins,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

/** Two hospitals, two clinics and a lab, so a leak between facilities shows. */
export function sampleData(): Record<string, Row[]> {
  const admin = (id: string, role: string, tenant_id: string | null) => ({
    id, role, tenant_id, name: id, email: `${id}@example.test`, is_active: true, chain_id: null, branch_tenant_id: null,
  });
  const config = (tenant_id: string, extra: Row = {}) => ({
    tenant_id, logo_url: null, primary_color: '0D7A7A', welcome_message_ar: 'أهلاً بيك', widget_domains: [],
    booking_mode: 'native', accepts_online_payment: false, payment_providers: [], fawry_merchant_code: null,
    paymob_integration_id: null, vf_merchant_code: null, bank_account_iban: 'KEEP', clinic_booking_mode: 'both', ...extra,
  });
  const icuUnit = (id: string, tenant_id: string, extra: Row = {}) => ({
    id, tenant_id, unit_type: 'general_icu', unit_name_ar: 'رعاية مركزة', unit_name_en: 'General ICU', total_beds: 10,
    available_beds: 0, floor_ar: null, floor_en: '3rd floor', phone_direct: null, accepts_transfers: true,
    is_active: true, updated_at: '2026-12-01T00:00:00Z', ...extra,
  });
  const callback = (id: string, tenant_id: string) => ({
    id, tenant_id, session_id: `chat-${id}`, patient_name: `patient of ${tenant_id}`, phone: '01000000001',
    specialty_id: 'cardiology', urgency_level: 'urgent', status: 'new', handled_by: null, handled_by_name: null,
    handled_at: null, created_at: '2026-12-01T08:00:00Z',
  });
  const now = Date.now();
  const payment = (id: string, payable_type: string, payable_id: string, amount: number, status = 'pending', n = 0) => ({
    id, payable_type, payable_id, amount_egp: amount, status, provider: 'fawry', patient_id: 'patient-1',
    triaji_reference: `PAY-2026-${id}`, created_at: new Date(now - n * 60_000).toISOString(),
  });

  return {
    admin_users: [
      admin('hospital-admin', 'tenant_admin', 'hospital-a'),
      admin('hospital-manager', 'tenant_manager', 'hospital-a'),
      admin('platform', 'platform_admin', null),
      admin('clinic-owner', 'clinic_owner', 'clinic-a'),
      admin('clinic-billing', 'clinic_billing', 'clinic-a'),
      admin('clinic-reception', 'clinic_receptionist', 'clinic-a'),
      admin('lab-owner', 'lab_owner', 'lab-a'),
    ],
    tenants: [
      { id: 'hospital-a', slug: 'cairo-hospital', name_ar: 'مستشفى القاهرة', name_en: 'Cairo Hospital', tier: 'premium' },
      { id: 'hospital-b', slug: 'other-hospital', name_ar: 'مستشفى تانية', name_en: 'Other Hospital', tier: 'basic' },
      { id: 'clinic-a', slug: 'clinic-a', name_ar: 'عيادة أ', name_en: 'Clinic A', tier: 'clinic' },
      { id: 'clinic-b', slug: 'clinic-b', name_ar: 'عيادة ب', name_en: 'Clinic B', tier: 'clinic' },
      { id: 'lab-a', slug: 'lab-a', name_ar: 'معمل أ', name_en: 'Lab A', tier: 'lab' },
    ],
    tenant_config: [
      config('hospital-a', { widget_domains: ['cairo-hospital.com'] }),
      config('hospital-b'),
      config('clinic-a', { accepts_online_payment: true, payment_providers: ['fawry'], fawry_merchant_code: 'FW-A' }),
      config('clinic-b', { fawry_merchant_code: 'FW-B' }),
      config('lab-a'),
    ],
    patients: [{ id: 'patient-1', name_ar: 'منى أحمد', phone_number: '+201000000000' }],
    doctors: [
      { id: 'doctor-1', tenant_id: 'clinic-a', name_ar: 'د. سارة', is_active: true },
      { id: 'doctor-b', tenant_id: 'hospital-b', name_ar: 'د. كريم محمود حسن', phone: '01099999999', is_active: true },
    ],
    icu_units: [
      icuUnit('icu-a', 'hospital-a', { available_beds: 4 }),
      icuUnit('icu-b', 'hospital-b'),
    ],
    callback_requests: [
      callback('call-a', 'hospital-a'),
      callback('call-b', 'hospital-b'),
    ],
    specialties: [{ id: 'cardiology', name_ar: 'أمراض القلب', name_en: 'Cardiology', is_active: true }],
    governorates: [{ id: 'cairo', name_ar: 'القاهرة', name_en: 'Cairo', code: 'CAI' }],
    bookings: [
      { id: 'booking-a', tenant_id: 'clinic-a' },
      { id: 'booking-b', tenant_id: 'clinic-b' },
    ],
    clinic_invoices: [
      {
        id: 'invoice-a', tenant_id: 'clinic-a', patient_pays_egp: 300, subtotal_egp: 300, status: 'paid',
        payment_method: 'cash', invoice_number: 'INV-1', patient_name_ar: 'منى أحمد', doctor_id: 'doctor-1',
        created_at: new Date(now).toISOString(),
      },
      { id: 'invoice-b', tenant_id: 'clinic-b', patient_pays_egp: 999, status: 'paid', payment_method: 'cash', created_at: new Date(now).toISOString() },
    ],
    lab_order_routing: [{ id: 'routing-a', lab_tenant_id: 'lab-a' }],
    payment_transactions: [
      payment('000001', 'booking', 'booking-a', 250, 'pending', 1),
      payment('000002', 'clinic_invoice', 'invoice-a', 400, 'pending', 2),
      payment('000003', 'booking', 'booking-a', 150, 'completed', 3),
      payment('000004', 'booking', 'booking-b', 777, 'pending', 4),
      payment('000005', 'lab_invoice', 'routing-a', 120, 'pending', 5),
    ],
  };
}
