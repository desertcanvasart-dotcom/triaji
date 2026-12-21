-- 090 — Doctor–patient messages.
--
-- A private conversation between one doctor's practice (the doctor and their
-- assistants) and one patient. A conversation is keyed by the patient's phone
-- number, because one person can have several `patients` rows under that phone
-- (an account row, a row per clinic, their children) and should see one inbox.
--
-- Who may start one is decided in the app (a booking with the doctor or an
-- active follow-up). The doctor can close a conversation; the patient then can
-- read it but not reply until the doctor opens it again.
--
-- Service role only: patients sign in with a signed cookie, not Supabase Auth,
-- so every read and write goes through the web app's API.

CREATE TABLE IF NOT EXISTS doctor_patient_threads (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id            UUID NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  patient_phone        TEXT NOT NULL CHECK (patient_phone ~ '^0[0-9]{9,11}$'),
  patient_id           UUID REFERENCES patients(id) ON DELETE SET NULL,
  patient_name         TEXT,
  status               TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  started_by           TEXT NOT NULL CHECK (started_by IN ('doctor', 'patient')),
  last_message_at      TIMESTAMPTZ,
  last_message_preview TEXT,
  last_sender          TEXT CHECK (last_sender IN ('doctor', 'assistant', 'patient')),
  doctor_unread        INT NOT NULL DEFAULT 0 CHECK (doctor_unread >= 0),
  patient_unread       INT NOT NULL DEFAULT 0 CHECK (patient_unread >= 0),
  doctor_read_at       TIMESTAMPTZ,
  patient_read_at      TIMESTAMPTZ,
  patient_notified_at  TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (doctor_id, patient_phone)
);

CREATE INDEX IF NOT EXISTS idx_dp_threads_doctor ON doctor_patient_threads (doctor_id, last_message_at DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_dp_threads_phone ON doctor_patient_threads (patient_phone, last_message_at DESC NULLS LAST);

CREATE TABLE IF NOT EXISTS doctor_patient_messages (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id   UUID NOT NULL REFERENCES doctor_patient_threads(id) ON DELETE CASCADE,
  sender      TEXT NOT NULL CHECK (sender IN ('doctor', 'assistant', 'patient')),
  sender_name TEXT,
  body        TEXT NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dp_messages_thread ON doctor_patient_messages (thread_id, created_at);

ALTER TABLE doctor_patient_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE doctor_patient_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service role manages threads" ON doctor_patient_threads;
CREATE POLICY "service role manages threads" ON doctor_patient_threads
  FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "service role manages messages" ON doctor_patient_messages;
CREATE POLICY "service role manages messages" ON doctor_patient_messages
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- Post a message and update the conversation in one step, so the unread
-- counts can't drift from the messages. A patient can't post to a closed
-- conversation (raises 'thread_closed').
CREATE OR REPLACE FUNCTION post_thread_message(
  p_thread_id   UUID,
  p_sender      TEXT,
  p_sender_name TEXT,
  p_body        TEXT
) RETURNS doctor_patient_messages
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_thread doctor_patient_threads;
  v_msg    doctor_patient_messages;
BEGIN
  SELECT * INTO v_thread FROM doctor_patient_threads WHERE id = p_thread_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'thread_not_found';
  END IF;
  IF p_sender = 'patient' AND v_thread.status = 'closed' THEN
    RAISE EXCEPTION 'thread_closed';
  END IF;

  INSERT INTO doctor_patient_messages (thread_id, sender, sender_name, body)
  VALUES (p_thread_id, p_sender, p_sender_name, btrim(p_body))
  RETURNING * INTO v_msg;

  UPDATE doctor_patient_threads SET
    last_message_at      = v_msg.created_at,
    last_message_preview = left(regexp_replace(v_msg.body, '\s+', ' ', 'g'), 140),
    last_sender          = p_sender,
    doctor_unread        = CASE WHEN p_sender = 'patient' THEN doctor_unread + 1 ELSE 0 END,
    patient_unread       = CASE WHEN p_sender = 'patient' THEN 0 ELSE patient_unread + 1 END,
    doctor_read_at       = CASE WHEN p_sender = 'patient' THEN doctor_read_at ELSE v_msg.created_at END,
    patient_read_at      = CASE WHEN p_sender = 'patient' THEN v_msg.created_at ELSE patient_read_at END
  WHERE id = p_thread_id;

  RETURN v_msg;
END;
$$;

REVOKE EXECUTE ON FUNCTION post_thread_message(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION post_thread_message(UUID, TEXT, TEXT, TEXT) TO service_role;
