-- Migration 098: a doctor's own ready choices
--
-- The doctor's forms offer ready choices (diagnoses, medicines, how often,
-- advice…). Those ship with the app. This table keeps the ones a doctor adds:
-- typed once, saved with one tap, offered first next time. Documents and
-- records keep their own copy of the text, so removing a choice never changes
-- anything already saved.

CREATE TABLE IF NOT EXISTS doctor_choices (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  doctor_id   UUID NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL,
  text_ar     TEXT,
  text_en     TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT doctor_choices_kind_len CHECK (char_length(kind) BETWEEN 1 AND 60),
  CONSTRAINT doctor_choices_some_text CHECK (COALESCE(text_ar, text_en) IS NOT NULL),
  CONSTRAINT doctor_choices_ar_len CHECK (text_ar IS NULL OR char_length(text_ar) BETWEEN 1 AND 300),
  CONSTRAINT doctor_choices_en_len CHECK (text_en IS NULL OR char_length(text_en) BETWEEN 1 AND 300)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_doctor_choices_text
  ON doctor_choices (doctor_id, kind, lower(COALESCE(text_ar, '')), lower(COALESCE(text_en, '')));

ALTER TABLE doctor_choices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_role_all ON doctor_choices;
CREATE POLICY service_role_all ON doctor_choices
  FOR ALL USING (auth.role() = 'service_role');

NOTIFY pgrst, 'reload schema';
