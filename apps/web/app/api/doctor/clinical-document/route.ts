import { NextRequest, NextResponse } from 'next/server';
import { WHATSAPP_API_VERSION } from '@/lib/whatsapp/client';
import { samePersonName } from '@/lib/doctor/same-name';
import { walkInVisit } from '@/lib/doctor/walk-in-exam';
import { createClient } from '@supabase/supabase-js';
import type { DocumentType, DoctorAssets, DocumentMeta, DocumentData } from '@/lib/pdf/generator';
import type { ConsultationSummaryData } from '@/lib/pdf/consultation-summary';
import { clinicalDocumentPdfUrl } from '@/lib/clinical-documents/storage';
import { checkDrugInteractions } from '@/lib/interactions/checker';
import { fromForm } from '@/lib/pdf/from-form';
import type { InteractionOverride, InteractionResult } from '@triaji/shared/types';

export const dynamic = 'force-dynamic';

// ─── Types ──────────────────────────────────────────────────────────────────

interface DoctorAccount {
  id: string;
  doctor_id: string;
  verification_status: 'pending' | 'verified' | 'rejected';
  name_ar: string;
  name_en: string | null;
  specialty_ar: string;
  syndicate_number: string;
  clinic_name_ar: string | null;
  clinic_name_en: string | null;
  clinic_address_ar: string | null;
  clinic_address_en: string | null;
  clinic_phone: string | null;
  signature_url: string | null;
  stamp_url: string | null;
  use_text_stamp: boolean;
}

interface RequestBody {
  bookingId: string;
  documentType: DocumentType;
  data: DocumentData;
  overrides?: InteractionOverride[];
  /** Build the PDF and return it without saving or sending anything. */
  previewOnly?: boolean;
}

interface Booking {
  id: string;
  patient_id: string;
  doctor_id: string;
  session_id: string | null;
}

interface Patient {
  id: string;
  phone_number: string;
  name_ar: string | null;
  patient_profiles: { date_of_birth: string | null }[] | null;
}

// ─── Supabase Clients ───────────────────────────────────────────────────────

function getServiceClient() {
  const url = process.env['NEXT_PUBLIC_SUPABASE_URL'];
  const key = process.env['SUPABASE_SERVICE_ROLE_KEY'];
  if (!url || !key) throw new Error('Missing Supabase env vars');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function getAnonClient() {
  const url = process.env['NEXT_PUBLIC_SUPABASE_URL'];
  const key = process.env['NEXT_PUBLIC_SUPABASE_ANON_KEY'];
  if (!url || !key) throw new Error('Missing Supabase env vars');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

// ─── Auth ───────────────────────────────────────────────────────────────────

async function authenticateDoctor(request: NextRequest): Promise<DoctorAccount | null> {
  const accessToken = request.cookies.get('sb-access-token')?.value
    ?? request.headers.get('Authorization')?.replace('Bearer ', '');
  if (!accessToken) return null;

  const anonClient = getAnonClient();
  const { data: { user }, error } = await anonClient.auth.getUser(accessToken);
  if (error || !user) return null;

  const supabase = getServiceClient();
  const { data: doctorAccount } = await supabase
    .from('doctor_accounts')
    .select('*')
    .eq('id', user.id)
    .single();

  if (!doctorAccount || doctorAccount.verification_status !== 'verified') return null;
  return doctorAccount as DoctorAccount;
}

// ─── Helpers ────────────────────────────────────────────────────────────────

function calculateAge(dateOfBirth: string): number {
  const dob = new Date(dateOfBirth);
  const now = new Date();
  let age = now.getFullYear() - dob.getFullYear();
  const monthDiff = now.getMonth() - dob.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < dob.getDate())) {
    age--;
  }
  return age;
}

/** The clinic the visit was at (migration 095); its details head the PDF. */
interface VisitPlace {
  name_ar: string | null;
  name_en: string | null;
  address_ar: string | null;
  address_en: string | null;
  area_ar: string | null;
  phone: string | null;
}

function buildDoctorAssets(account: DoctorAccount, place: VisitPlace | null): DoctorAssets {
  const street = place ? [place.address_ar, place.area_ar].filter((x) => x && x.trim()).join('، ') : '';
  return {
    name_ar: account.name_ar,
    name_en: account.name_en,
    specialty_ar: account.specialty_ar,
    syndicate_number: account.syndicate_number,
    // A visit at one of several clinics prints that clinic's name, address
    // and phone; anything the clinic leaves empty falls back to the account.
    clinic_name_ar: place?.name_ar || account.clinic_name_ar,
    clinic_name_en: place?.name_en || account.clinic_name_en,
    clinic_address_ar: street || account.clinic_address_ar,
    clinic_address_en: place?.address_en || account.clinic_address_en,
    clinic_phone: place?.phone || account.clinic_phone,
    signature_url: account.signature_url,
    stamp_url: account.stamp_url,
    use_text_stamp: account.use_text_stamp,
  };
}

// ─── POST Handler ───────────────────────────────────────────────────────────

export async function POST(request: NextRequest) {
  try {
    // 1. Authenticate doctor
    const doctorAccount = await authenticateDoctor(request);
    if (!doctorAccount) {
      return NextResponse.json(
        { error: 'غير مصرح. يرجى تسجيل الدخول' },
        { status: 401 }
      );
    }

    // 2. Parse body
    const body = (await request.json()) as RequestBody;
    const { bookingId, documentType, data: rawData, previewOnly } = body;

    if (!bookingId || !documentType || !rawData || typeof rawData !== 'object') {
      return NextResponse.json(
        { error: 'بيانات ناقصة: bookingId, documentType, data مطلوبين' },
        { status: 400 }
      );
    }

    const validTypes: DocumentType[] = ['prescription', 'lab_order', 'imaging_order', 'consultation_summary'];
    if (!validTypes.includes(documentType)) {
      return NextResponse.json(
        { error: 'نوع المستند غير صالح' },
        { status: 400 }
      );
    }

    // The forms send camelCase fields; the PDF and item tables read
    // snake_case. Convert once here (see lib/pdf/from-form.ts).
    const converted = fromForm(documentType, rawData as unknown as Record<string, unknown>);
    const data = { ...converted.pdf, items: converted.items } as DocumentData & { items: Record<string, unknown>[] };
    // The prescription form sends its override reasons inside data.
    const formOverrides = (rawData as { overrides?: InteractionOverride[] }).overrides;
    const providedOverrides = body.overrides?.length ? body.overrides : formOverrides;

    const supabase = getServiceClient();

    // 3. Verify doctor owns this booking
    const { data: booking, error: bookingError } = await supabase
      .from('bookings')
      .select('id, patient_id, doctor_id, session_id, doctor_locations:location_id ( name_ar, name_en, address_ar, address_en, area_ar, phone )')
      .eq('id', bookingId)
      .single();

    if (bookingError || !booking) {
      return NextResponse.json(
        { error: 'الحجز غير موجود' },
        { status: 404 }
      );
    }

    const typedBooking = booking as Booking;

    if (typedBooking.doctor_id !== doctorAccount.doctor_id) {
      return NextResponse.json(
        { error: 'غير مصرح بالوصول لهذا الحجز' },
        { status: 403 }
      );
    }

    // 3b. Interaction check for prescriptions
    if (documentType === 'prescription') {
      const prescriptionDrugs = (data.items as Array<{
        drug_name_ar?: string;
        drug_name_en?: string | null;
      }>)
        .filter((item) => item.drug_name_ar || item.drug_name_en)
        .map((item) => ({ medication_name_ar: item.drug_name_ar, medication_name_en: item.drug_name_en ?? undefined }));

      if (prescriptionDrugs.length > 0) {
        // Load patient's existing medications
        const { data: patientProfile } = await supabase
          .from('patient_profiles')
          .select('id')
          .eq('patient_id', typedBooking.patient_id)
          .single();

        let existingMeds: { drug_name_ar: string; drug_name_en: string | null }[] = [];
        if (patientProfile) {
          const { data: meds } = await supabase
            .from('patient_medications')
            .select('drug_name_ar, drug_name_en')
            .eq('patient_profile_id', (patientProfile as { id: string }).id);
          existingMeds = (meds ?? []) as typeof existingMeds;
        }

        // Check each prescription item against existing meds + other prescription items
        const allInteractions: InteractionResult[] = [];

        for (let i = 0; i < prescriptionDrugs.length; i++) {
          const newDrug = prescriptionDrugs[i];
          if (!newDrug) continue;
          const otherPrescriptionDrugs = prescriptionDrugs
            .filter((_, j) => j !== i)
            .map((d) => ({
              nameAr: d.medication_name_ar ?? '',
              nameEn: d.medication_name_en ?? null,
            }));

          const existingDrugsForCheck = [
            ...existingMeds.map((m) => ({
              nameAr: m.drug_name_ar,
              nameEn: m.drug_name_en,
            })),
            ...otherPrescriptionDrugs,
          ];

          if (existingDrugsForCheck.length === 0) continue;

          const result = await checkDrugInteractions(
            {
              nameAr: newDrug.medication_name_ar ?? '',
              nameEn: newDrug.medication_name_en ?? null,
            },
            existingDrugsForCheck
          );

          allInteractions.push(...result.interactions);
        }

        // Check for blockers (contraindicated/major)
        const blockers = allInteractions.filter(
          (i) => i.severity === 'contraindicated' || i.severity === 'major'
        );

        if (blockers.length > 0 && (!providedOverrides || providedOverrides.length === 0)) {
          // Return 409 with interactions — doctor must provide overrides
          return NextResponse.json(
            {
              error: 'يوجد تفاعلات دوائية خطيرة يجب التعامل معها قبل الحفظ',
              errorEn: 'Serious drug interactions found — provide override reasons to proceed',
              interactions: allInteractions,
              blockers,
            },
            { status: 409 }
          );
        }

        // Log all interactions to interaction_check_log in one insert
        // (only when saving — a preview logs nothing).
        const nowIso = new Date().toISOString();
        const logRows = allInteractions.map((interaction) => {
          const overrideForThis = providedOverrides?.find(
            (o) =>
              (o.drugA === interaction.drugA && o.drugB === interaction.drugB) ||
              (o.drugA === interaction.drugB && o.drugB === interaction.drugA)
          );
          return {
            patient_id: typedBooking.patient_id,
            doctor_account_id: doctorAccount.id,
            new_drug_name_en: interaction.drugA,
            checked_against_drugs: [interaction.drugB],
            interactions_found: [interaction],
            highest_severity: interaction.severity,
            doctor_acknowledged: true,
            acknowledgement_at: nowIso,
            override_reason_ar: overrideForThis?.overrideReasonAr ?? null,
            check_source: interaction.source,
          };
        });
        if (!previewOnly && logRows.length > 0) {
          await supabase.from('interaction_check_log').insert(logRows);
        }
      }
    }

    // 4-5. Generate the document number and fetch patient info in parallel.
    // The number comes from an atomic counter RPC (migration 063) so concurrent
    // document creations can't collide; falls back to the legacy count+1 until
    // the migration is applied.
    // A preview takes no number from the counter.
    const [{ data: rpcDocNumber, error: docNumberError }, { data: patient }, walkIn] =
      await Promise.all([
        previewOnly
          ? Promise.resolve({ data: 'PREVIEW', error: null })
          : supabase.rpc('next_clinical_document_number'),
        supabase
          .from('patients')
          .select('id, phone_number, name_ar, patient_profiles(date_of_birth)')
          .eq('id', typedBooking.patient_id)
          .single(),
        walkInVisit(supabase, bookingId),
      ]);

    let docNumber: string;
    if (!docNumberError && typeof rpcDocNumber === 'string') {
      docNumber = rpcDocNumber;
    } else {
      console.warn('[clinical-document] next_clinical_document_number RPC unavailable, using legacy count:', docNumberError?.message);
      const { count } = await supabase
        .from('health_records')
        .select('id', { count: 'exact', head: true })
        .eq('doctor_authored', true);
      const seq = (count ?? 0) + 1;
      docNumber = `TRJ-${new Date().getFullYear()}-${String(seq).padStart(5, '0')}`;
    }

    const typedPatient = patient as Patient | null;
    const patientDob = typedPatient?.patient_profiles?.[0]?.date_of_birth ?? null;

    // 6. Build PDF assets
    const placeEmbed = (booking as { doctor_locations?: VisitPlace | VisitPlace[] | null }).doctor_locations ?? null;
    const doctorAssets = buildDoctorAssets(
      doctorAccount,
      Array.isArray(placeEmbed) ? (placeEmbed[0] ?? null) : placeEmbed
    );
    const meta: DocumentMeta = {
      document_number: docNumber,
      date: new Date(),
      // A walk-in's papers carry the name given at the desk. When that is not
      // the name on the phone's record, the record's age is not theirs either.
      patient_name: walkIn?.name ?? typedPatient?.name_ar ?? null,
      patient_age: patientDob && (!walkIn || samePersonName(walkIn.name, typedPatient?.name_ar)) ? calculateAge(patientDob) : null,
    };

    // 7. Generate PDF
    // The visit summary also carries the doctor's own exam fields (migration
    // 078), read from what was saved for this visit, not from the request.
    let pdfData: DocumentData = data;
    if (documentType === 'consultation_summary') {
      const { printableFieldValues } = await import('@/lib/doctor/exam-fields');
      const customFields = await printableFieldValues(supabase, doctorAccount.id, bookingId).catch(() => []);
      pdfData = { ...(data as ConsultationSummaryData), custom_fields: customFields };
    }
    const { generateClinicalPDF } = await import('@/lib/pdf/generator');
    const pdfBytes = await generateClinicalPDF(documentType, pdfData, doctorAssets, meta);

    // A preview stops here: nothing is uploaded, saved or sent.
    if (previewOnly) {
      return NextResponse.json({ pdfBase64: Buffer.from(pdfBytes).toString('base64') });
    }

    // 8. Upload PDF to Supabase Storage
    const storagePath = `${typedBooking.patient_id}/${docNumber}.pdf`;
    const { error: uploadError } = await supabase.storage
      .from('clinical-documents')
      .upload(storagePath, pdfBytes, {
        contentType: 'application/pdf',
        upsert: false,
      });

    if (uploadError) {
      console.error('PDF upload failed:', uploadError);
      return NextResponse.json(
        { error: 'فشل في رفع ملف PDF' },
        { status: 500 }
      );
    }

    // 9-10. Create health_records entry. The bucket is private, so we store
    // the STORAGE PATH (not a public URL); readers go through the authorized
    // GET /api/clinical-document/[id]/pdf endpoint, which mints a signed URL.
    const { data: healthRecord, error: recordError } = await supabase
      .from('health_records')
      .insert({
        patient_id: typedBooking.patient_id,
        record_type: documentType,
        // file_* are NOT NULL on health_records; the generated PDF is the file.
        file_url: storagePath,
        file_name: `${docNumber}.pdf`,
        mime_type: 'application/pdf',
        doctor_authored: true,
        authored_by: doctorAccount.id,
        booking_id: bookingId,
        document_type: documentType,
        document_number: docNumber,
        pdf_url: storagePath,
      })
      .select('id')
      .single();

    if (recordError) {
      console.error('Health record insert failed:', recordError);
      return NextResponse.json(
        { error: 'فشل في حفظ السجل الطبي' },
        { status: 500 }
      );
    }

    // 11. Create child items based on document type
    const recordId = (healthRecord as { id: string }).id;

    // The rows already carry the item tables' own column names (see
    // lib/pdf/from-form.ts). A failed insert is logged, not fatal: the PDF is
    // the document of record and is already saved.
    const itemTable =
      documentType === 'prescription' ? 'prescription_items'
      : documentType === 'lab_order' ? 'lab_order_items'
      : documentType === 'imaging_order' ? 'imaging_order_items'
      : null;
    if (itemTable && data.items.length > 0) {
      const { error: itemsError } = await supabase
        .from(itemTable)
        .insert(data.items.map((item, i) => ({ ...item, health_record_id: recordId, sort_order: i })));
      if (itemsError) console.error(`[clinical-document] ${itemTable} insert failed:`, itemsError.message);
    }

    if (documentType === 'consultation_summary' && typedBooking.session_id) {
      // session_summaries columns: doctor_assessment_*, doctor_plan_*, doctor_followup_ar.
      // There is no doctor_followup_en column.
      const summary = converted.summary;
      await supabase
        .from('session_summaries')
        .update({
          doctor_assessment_ar: summary?.assessment_ar ?? null,
          doctor_assessment_en: summary?.assessment_en ?? null,
          doctor_plan_ar: summary?.plan_ar ?? null,
          doctor_plan_en: summary?.plan_en ?? null,
          doctor_followup_ar: summary?.followup_ar ?? null,
        })
        .eq('session_id', typedBooking.session_id);
    }

    // 12. WhatsApp delivery (optional, non-blocking)
    let whatsappSent = false;

    const whatsappToken = process.env['WHATSAPP_TOKEN'];
    const whatsappPhoneId = process.env['WHATSAPP_PHONE_NUMBER_ID'];
    const patientPhone = typedPatient?.phone_number;

    if (whatsappToken && whatsappPhoneId && patientPhone) {
      try {
        // Create a signed URL for temporary access (60 min)
        const { data: signedUrlData } = await supabase.storage
          .from('clinical-documents')
          .createSignedUrl(storagePath, 3600);

        if (signedUrlData?.signedUrl) {
          const documentTitleAr = documentType === 'prescription' ? 'روشتة طبية'
            : documentType === 'lab_order' ? 'طلب تحاليل'
            : documentType === 'imaging_order' ? 'طلب أشعة'
            : 'ملخص الكشف';

          const response = await fetch(
            `https://graph.facebook.com/${WHATSAPP_API_VERSION}/${whatsappPhoneId}/messages`,
            {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${whatsappToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                messaging_product: 'whatsapp',
                to: patientPhone,
                type: 'document',
                document: {
                  link: signedUrlData.signedUrl,
                  caption: `${documentTitleAr} - ${docNumber}\nمن د. ${doctorAccount.name_ar}`,
                  filename: `${docNumber}.pdf`,
                },
              }),
            }
          );

          if (response.ok) {
            whatsappSent = true;

            // Update health record with WhatsApp status
            await supabase
              .from('health_records')
              .update({
                whatsapp_sent: true,
                whatsapp_sent_at: new Date().toISOString(),
              })
              .eq('id', recordId);
          }
        }
      } catch (e) {
        console.error('WhatsApp delivery failed:', e);
      }
    }

    // 13. Return success response
    return NextResponse.json({
      documentNumber: docNumber,
      pdfUrl: clinicalDocumentPdfUrl(recordId),
      whatsappSent,
    });
  } catch (error) {
    console.error('Clinical document creation failed:', error);
    return NextResponse.json(
      { error: 'حدث خطأ غير متوقع' },
      { status: 500 }
    );
  }
}
