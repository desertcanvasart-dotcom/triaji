-- Migration 104: the doctor form's missing fields
--
-- The hospital's Add Doctor form has always asked for an English title, a
-- phone number, an English bio and years of experience, but the table never had
-- them, so every save failed. All four are optional.
--
-- Apply BEFORE deploying the code that goes with it. Safe to run twice.
--
-- Undo (deletes anything typed in these fields):
--   ALTER TABLE doctors
--     DROP COLUMN IF EXISTS title_en,
--     DROP COLUMN IF EXISTS phone,
--     DROP COLUMN IF EXISTS bio_en,
--     DROP COLUMN IF EXISTS years_of_experience;
--   NOTIFY pgrst, 'reload schema';

ALTER TABLE doctors
  ADD COLUMN IF NOT EXISTS title_en            TEXT,
  ADD COLUMN IF NOT EXISTS phone               TEXT,
  ADD COLUMN IF NOT EXISTS bio_en              TEXT,
  ADD COLUMN IF NOT EXISTS years_of_experience SMALLINT;

COMMENT ON COLUMN doctors.phone IS 'The facility''s contact number for the doctor. For staff: never show it on patient pages.';

NOTIFY pgrst, 'reload schema';
