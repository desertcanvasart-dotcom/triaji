-- Migration 084: file attachments in custom exam fields
--
-- Adds a `file` field type to the doctor's own exam fields (migration 078):
-- an X-ray, a photo of a lesion, a scanned report. The file itself goes in the
-- existing private `clinical-documents` storage bucket under
--   exam-files/{doctor_account_id}/{booking_id}/...
-- and exam_field_values.value holds a small JSON description of it
--   {"path": "...", "name": "...", "mime": "...", "size": 12345}
-- The path is never sent to the browser; the file is opened through
-- GET /api/doctor/consultation/[bookingId]/fields/[fieldId]/file, which checks
-- the doctor owns the visit and redirects to a short-lived signed URL.

ALTER TABLE doctor_exam_fields DROP CONSTRAINT IF EXISTS doctor_exam_fields_type;
ALTER TABLE doctor_exam_fields
  ADD CONSTRAINT doctor_exam_fields_type
  CHECK (field_type IN ('text', 'long_text', 'number', 'select', 'boolean', 'file'));
