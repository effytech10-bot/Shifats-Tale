-- Migration: OMR bridge
-- File: supabase/migrations/20261212000000_omr_bridge.sql
--
-- Lets the OMR scanner app read answer sheets for exams made on this site and
-- send the scans back. The app never talks to Supabase directly: it calls the
-- site's /api/omr/v1/* routes with a device token, and those routes use the
-- service role on the server.
--
-- Purely additive: no existing table or column changes.
--
-- Later phases (several centers, billing) will add an org_id column to these
-- tables; nothing here assumes a single center beyond the existing schema.

-- -------------------------------------------------------------------------
-- 1. OMR settings per exam (one row per exam that uses OMR sheets)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.omr_exam_configs (
  exam_id UUID PRIMARY KEY REFERENCES public.exams(id) ON DELETE CASCADE,
  -- Short code printed on the sheet so a teacher can tell papers apart.
  sheet_code TEXT NOT NULL UNIQUE CHECK (sheet_code ~ '^[A-Z0-9]{6}$'),
  question_count INTEGER NOT NULL CHECK (question_count BETWEEN 1 AND 100),
  option_count INTEGER NOT NULL DEFAULT 4 CHECK (option_count = 4),
  -- 1 = no set code on the sheet; 2-4 = sets ক খ গ ঘ.
  set_count INTEGER NOT NULL DEFAULT 1 CHECK (set_count BETWEEN 1 AND 4),
  -- Roll = the last roll_digits digits of student_profiles.student_code.
  roll_digits INTEGER NOT NULL DEFAULT 3 CHECK (roll_digits BETWEEN 3 AND 5),
  marks_per_question NUMERIC(5, 2) NOT NULL DEFAULT 1 CHECK (marks_per_question > 0),
  negative_marks NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (negative_marks >= 0),
  -- One array per set; per question the correct option (0-3 = ক-ঘ) or null
  -- when the question is not counted.
  answer_keys JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(answer_keys) = 'array'),
  scanning_open BOOLEAN NOT NULL DEFAULT false,
  -- Same number as SheetConfig.layoutVersion in the app.
  layout_version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS set_omr_exam_configs_updated_at ON public.omr_exam_configs;
CREATE TRIGGER set_omr_exam_configs_updated_at
  BEFORE UPDATE ON public.omr_exam_configs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -------------------------------------------------------------------------
-- 2. Paired scanner phones
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.omr_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  -- sha256 of the bearer token; the token itself is shown to the app once.
  token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  paired_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  last_seen_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One-time codes a teacher makes on the site and types into the app.
CREATE TABLE IF NOT EXISTS public.omr_pairing_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code_hash TEXT NOT NULL UNIQUE CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  device_id UUID REFERENCES public.omr_devices(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_omr_pairing_codes_expires ON public.omr_pairing_codes(expires_at);

-- -------------------------------------------------------------------------
-- 3. Scans sent by the app
-- -------------------------------------------------------------------------
-- APPLIED    written into exam_results
-- UNMATCHED  no single active student in the batch has this roll
-- HELD       student found but not written (results published, newer scan,
--            missing answer key, ...); status_reason says why
-- DISCARDED  the teacher dismissed it
CREATE TABLE IF NOT EXISTS public.omr_scans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id UUID NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  device_id UUID REFERENCES public.omr_devices(id) ON DELETE SET NULL,
  -- Made by the app; sending the same scan twice returns the stored result.
  client_scan_id TEXT NOT NULL CHECK (client_scan_id ~ '^[A-Za-z0-9_-]{8,64}$'),
  roll TEXT NOT NULL CHECK (roll ~ '^[0-9]{1,10}$'),
  set_index INTEGER CHECK (set_index BETWEEN 0 AND 3),
  -- Per question: 0-3 = option, null = blank, -1 = invalid (multiple marks).
  answers JSONB NOT NULL CHECK (jsonb_typeof(answers) = 'array'),
  reviewed_count INTEGER NOT NULL DEFAULT 0 CHECK (reviewed_count >= 0),
  score NUMERIC(7, 2),
  correct_count INTEGER,
  wrong_count INTEGER,
  blank_count INTEGER,
  invalid_count INTEGER,
  status TEXT NOT NULL CHECK (status IN ('APPLIED', 'UNMATCHED', 'HELD', 'DISCARDED')),
  status_reason TEXT,
  student_id UUID REFERENCES public.student_profiles(id) ON DELETE SET NULL,
  enrollment_id UUID REFERENCES public.enrollments(id) ON DELETE SET NULL,
  applied_at TIMESTAMPTZ,
  scanned_at TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT unique_omr_scan_per_device UNIQUE (device_id, client_scan_id)
);

CREATE INDEX IF NOT EXISTS idx_omr_scans_exam_status ON public.omr_scans(exam_id, status);
CREATE INDEX IF NOT EXISTS idx_omr_scans_exam_student ON public.omr_scans(exam_id, student_id);

DROP TRIGGER IF EXISTS set_omr_scans_updated_at ON public.omr_scans;
CREATE TRIGGER set_omr_scans_updated_at
  BEFORE UPDATE ON public.omr_scans
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -------------------------------------------------------------------------
-- 4. Row level security: teachers may read, only the server writes
-- -------------------------------------------------------------------------
ALTER TABLE public.omr_exam_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.omr_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.omr_pairing_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.omr_scans ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS select_omr_exam_configs ON public.omr_exam_configs;
CREATE POLICY select_omr_exam_configs ON public.omr_exam_configs
  FOR SELECT TO authenticated
  USING (public.is_active_teacher());

DROP POLICY IF EXISTS select_omr_devices ON public.omr_devices;
CREATE POLICY select_omr_devices ON public.omr_devices
  FOR SELECT TO authenticated
  USING (public.is_active_teacher());

DROP POLICY IF EXISTS select_omr_scans ON public.omr_scans;
CREATE POLICY select_omr_scans ON public.omr_scans
  FOR SELECT TO authenticated
  USING (public.is_active_teacher());

-- No policy on omr_pairing_codes: only the service role reads it.

REVOKE ALL ON public.omr_exam_configs FROM anon;
REVOKE ALL ON public.omr_devices FROM anon;
REVOKE ALL ON public.omr_pairing_codes FROM anon, authenticated;
REVOKE ALL ON public.omr_scans FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.omr_exam_configs FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.omr_devices FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.omr_scans FROM authenticated;
-- The token hash is never needed in the browser: teachers get every column
-- but that one.
REVOKE SELECT ON public.omr_devices FROM authenticated;
GRANT SELECT (id, name, paired_by, last_seen_at, revoked_at, created_at)
  ON public.omr_devices TO authenticated;
