-- 096: the doctor search looks at every clinic, not only the main one
-- (batch 4 follow-up, "nearest to me").
--
-- find_doctors_near: a doctor is near when ANY of their active clinics with a
-- map pin is within the radius. Each doctor appears once, described by their
-- nearest clinic: its address, visit price, governorate and distance.
--
-- find_doctors_by_governorate: a doctor matches when their main governorate OR
-- any active clinic is in that governorate; the clinic there leads.
--
-- Signatures and result columns are unchanged, so callers need no change.
-- Both stay SECURITY INVOKER: the app calls them with the service key, and
-- doctor_locations stays readable by service_role only.

CREATE OR REPLACE FUNCTION find_doctors_near(
  p_specialty_id  UUID,
  p_patient_lat   FLOAT,
  p_patient_lng   FLOAT,
  p_radius_km     FLOAT DEFAULT 100,
  p_tenant_id     UUID DEFAULT NULL,
  p_limit         INT  DEFAULT 5
)
RETURNS TABLE (
  id                    UUID,
  name_ar               TEXT,
  title_ar              TEXT,
  specialty_id          UUID,
  specialty_name_ar     TEXT,
  governorate_name_ar   TEXT,
  clinic_address_ar     TEXT,
  consultation_fee_egp  DECIMAL,
  rating_avg            DECIMAL,
  rating_count          INTEGER,
  languages             TEXT[],
  photo_url             TEXT,
  distance_km           FLOAT
) AS $$
  WITH here AS (
    SELECT ST_SetSRID(ST_MakePoint(p_patient_lng, p_patient_lat), 4326)::GEOGRAPHY AS pt
  ),
  nearest AS (
    SELECT DISTINCT ON (d.id)
      d.id,
      d.name_ar,
      d.title_ar,
      d.specialty_id,
      s.name_ar AS specialty_name_ar,
      COALESCE(gl.name_ar, g.name_ar, '') AS governorate_name_ar,
      COALESCE(
        NULLIF(concat_ws('، ', NULLIF(btrim(l.address_ar), ''), NULLIF(btrim(l.area_ar), '')), ''),
        d.clinic_address_ar
      ) AS clinic_address_ar,
      COALESCE(l.visit_fee_egp, d.consultation_fee_egp) AS consultation_fee_egp,
      d.rating_avg,
      d.rating_count,
      d.languages,
      d.photo_url,
      ROUND((ST_Distance(l.location::GEOGRAPHY, here.pt) / 1000)::DECIMAL, 1)::FLOAT AS distance_km
    FROM   doctors d
    JOIN   doctor_locations l ON l.doctor_id = d.id AND l.is_active AND l.location IS NOT NULL
    JOIN   specialties s ON s.id = d.specialty_id
    LEFT JOIN governorates g  ON g.id  = d.governorate_id
    LEFT JOIN governorates gl ON gl.id = l.governorate_id
    CROSS JOIN here
    WHERE  d.specialty_id = p_specialty_id
      AND  d.is_active = true
      AND  d.accepting_new_patients = true
      AND  d.available_for_booking = true
      AND  (
             d.tenant_id = p_tenant_id
             OR d.tenant_id IS NULL
             OR EXISTS (
               SELECT 1 FROM doctor_tenants dt
               WHERE dt.doctor_id = d.id AND dt.tenant_id = p_tenant_id
             )
           )
      AND  ST_DWithin(l.location::GEOGRAPHY, here.pt, p_radius_km * 1000)
    ORDER  BY d.id, ST_Distance(l.location::GEOGRAPHY, here.pt)
  )
  SELECT * FROM nearest
  ORDER  BY distance_km ASC
  LIMIT  p_limit;
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION find_doctors_by_governorate(
  p_specialty_id    UUID,
  p_governorate_id  UUID,
  p_tenant_id       UUID DEFAULT NULL,
  p_limit           INT  DEFAULT 5
)
RETURNS TABLE (
  id                    UUID,
  name_ar               TEXT,
  title_ar              TEXT,
  specialty_id          UUID,
  specialty_name_ar     TEXT,
  governorate_name_ar   TEXT,
  clinic_address_ar     TEXT,
  consultation_fee_egp  DECIMAL,
  rating_avg            DECIMAL,
  rating_count          INTEGER,
  languages             TEXT[],
  photo_url             TEXT,
  distance_km           FLOAT
) AS $$
  SELECT
    d.id,
    d.name_ar,
    d.title_ar,
    d.specialty_id,
    s.name_ar AS specialty_name_ar,
    g.name_ar AS governorate_name_ar,
    COALESCE(
      NULLIF(concat_ws('، ', NULLIF(btrim(l.address_ar), ''), NULLIF(btrim(l.area_ar), '')), ''),
      d.clinic_address_ar
    ) AS clinic_address_ar,
    COALESCE(l.visit_fee_egp, d.consultation_fee_egp) AS consultation_fee_egp,
    d.rating_avg,
    d.rating_count,
    d.languages,
    d.photo_url,
    0::FLOAT AS distance_km   -- no precise distance without lat/lng
  FROM   doctors d
  JOIN   specialties s ON s.id = d.specialty_id
  JOIN   governorates g ON g.id = p_governorate_id
  LEFT JOIN LATERAL (
    SELECT dl.address_ar, dl.area_ar, dl.visit_fee_egp
    FROM   doctor_locations dl
    WHERE  dl.doctor_id = d.id AND dl.is_active AND dl.governorate_id = p_governorate_id
    ORDER  BY dl.is_main DESC, dl.sort_order
    LIMIT  1
  ) l ON true
  WHERE  d.specialty_id = p_specialty_id
    AND  (d.governorate_id = p_governorate_id OR EXISTS (
           SELECT 1 FROM doctor_locations dl2
           WHERE dl2.doctor_id = d.id AND dl2.is_active AND dl2.governorate_id = p_governorate_id
         ))
    AND  d.is_active = true
    AND  d.accepting_new_patients = true
    AND  d.available_for_booking = true
    AND  (
           d.tenant_id = p_tenant_id
           OR d.tenant_id IS NULL
           OR EXISTS (
             SELECT 1 FROM doctor_tenants dt
             WHERE dt.doctor_id = d.id AND dt.tenant_id = p_tenant_id
           )
         )
  ORDER  BY d.rating_avg DESC
  LIMIT  p_limit;
$$ LANGUAGE sql STABLE;

NOTIFY pgrst, 'reload schema';
