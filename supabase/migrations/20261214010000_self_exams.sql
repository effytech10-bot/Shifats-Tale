-- Migration: self exams for students (practice sets of kind SELF_EXAM)
-- File: supabase/migrations/20261214010000_self_exams.sql
--
-- A teacher picks up to 100 bank questions and sends them as a "সেলফ পরীক্ষা".
-- The PDF has the questions and, on its last page, an OMR answer sheet with a
-- QR code. A student fills the sheet at home, scans it with the app (student
-- mode), and the site marks it at once and shows the right answers.
--
--   practice_sets          + marks, negative marks, time and attempt limit
--   practice_attempts      one row per sheet a student submits
--   student_app_tokens     a student's sign-in on the app (only a hash is kept)
--
-- Self-exam marks never go into exam_results, so they never mix with real
-- exam marks or rankings.
--
-- Needs 20261214000000_practice_sets.sql first. Purely additive. Safe to run
-- again.

ALTER TABLE public.practice_sets
  ADD COLUMN IF NOT EXISTS marks_per_question NUMERIC(5,2) NOT NULL DEFAULT 1
    CHECK (marks_per_question > 0 AND marks_per_question <= 100),
  ADD COLUMN IF NOT EXISTS negative_marks NUMERIC(5,2) NOT NULL DEFAULT 0
    CHECK (negative_marks >= 0 AND negative_marks <= 100),
  -- suggested time, printed on the paper; the app does not stop anyone
  ADD COLUMN IF NOT EXISTS duration_minutes INTEGER
    CHECK (duration_minutes IS NULL OR duration_minutes BETWEEN 1 AND 600),
  -- NULL = as many times as they like
  ADD COLUMN IF NOT EXISTS max_attempts INTEGER
    CHECK (max_attempts IS NULL OR max_attempts BETWEEN 1 AND 50);

-- One OMR sheet holds at most 100 questions.
ALTER TABLE public.practice_sets DROP CONSTRAINT IF EXISTS practice_sets_self_exam_size;
ALTER TABLE public.practice_sets ADD CONSTRAINT practice_sets_self_exam_size
  CHECK (kind <> 'SELF_EXAM' OR question_count <= 100);

CREATE INDEX IF NOT EXISTS practice_sets_kind_idx ON public.practice_sets (kind, opens_at DESC);

CREATE TABLE IF NOT EXISTS public.practice_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  practice_set_id UUID NOT NULL REFERENCES public.practice_sets(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.student_profiles(id) ON DELETE CASCADE,
  attempt_no INTEGER NOT NULL CHECK (attempt_no >= 1),
  -- SCAN: a sheet scanned with the app · WEB: answered on the site (later)
  source TEXT NOT NULL DEFAULT 'SCAN' CHECK (source IN ('SCAN', 'WEB')),
  -- the app's own id for this submit, so a retry never makes a second row
  client_id TEXT CHECK (client_id IS NULL OR client_id ~ '^[A-Za-z0-9_-]{8,64}$'),
  -- one value per question in printed order: 0-3 = ক-ঘ, -1 = blank, -2 = more than one
  answers SMALLINT[] NOT NULL,
  -- the right answers when it was marked (-1 = the bank had none)
  answer_key SMALLINT[] NOT NULL,
  correct_count INTEGER NOT NULL CHECK (correct_count >= 0),
  wrong_count INTEGER NOT NULL CHECK (wrong_count >= 0),
  blank_count INTEGER NOT NULL CHECK (blank_count >= 0),
  score NUMERIC(8,2) NOT NULL,
  total_marks NUMERIC(8,2) NOT NULL CHECK (total_marks > 0),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT practice_attempts_sizes CHECK (
    cardinality(answers) = cardinality(answer_key)
    AND cardinality(answers) BETWEEN 1 AND 100
    AND correct_count + wrong_count + blank_count <= cardinality(answers)
  ),
  CONSTRAINT practice_attempts_no UNIQUE (practice_set_id, student_id, attempt_no)
);

CREATE UNIQUE INDEX IF NOT EXISTS practice_attempts_client_idx
  ON public.practice_attempts (student_id, client_id) WHERE client_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS practice_attempts_student_idx
  ON public.practice_attempts (student_id, submitted_at DESC);
CREATE INDEX IF NOT EXISTS practice_attempts_set_idx
  ON public.practice_attempts (practice_set_id, submitted_at DESC);

-- Saves a marked sheet. Numbers the attempt, keeps to the set's attempt limit,
-- and returns the row already saved when the same client_id comes again.
-- Called by the site's server (service role) only, after its own checks.
CREATE OR REPLACE FUNCTION public.submit_practice_attempt(
  p_set UUID,
  p_student UUID,
  p_client_id TEXT,
  p_source TEXT,
  p_answers SMALLINT[],
  p_key SMALLINT[],
  p_correct INTEGER,
  p_wrong INTEGER,
  p_blank INTEGER,
  p_score NUMERIC,
  p_total NUMERIC
)
RETURNS SETOF public.practice_attempts
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_max INTEGER;
  v_next INTEGER;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_set::text || ':' || p_student::text, 0));

  IF p_client_id IS NOT NULL THEN
    RETURN QUERY SELECT * FROM public.practice_attempts
      WHERE student_id = p_student AND client_id = p_client_id;
    IF FOUND THEN
      RETURN;
    END IF;
  END IF;

  SELECT max_attempts INTO v_max FROM public.practice_sets WHERE id = p_set;
  SELECT COALESCE(MAX(attempt_no), 0) + 1 INTO v_next
    FROM public.practice_attempts
    WHERE practice_set_id = p_set AND student_id = p_student;
  IF v_max IS NOT NULL AND v_next > v_max THEN
    RAISE EXCEPTION 'ATTEMPTS_USED' USING ERRCODE = 'P0001';
  END IF;

  RETURN QUERY INSERT INTO public.practice_attempts (
    practice_set_id, student_id, attempt_no, source, client_id, answers, answer_key,
    correct_count, wrong_count, blank_count, score, total_marks
  ) VALUES (
    p_set, p_student, v_next, p_source, p_client_id, p_answers, p_key,
    p_correct, p_wrong, p_blank, p_score, p_total
  ) RETURNING *;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_practice_attempt(UUID, UUID, TEXT, TEXT, SMALLINT[], SMALLINT[], INTEGER, INTEGER, INTEGER, NUMERIC, NUMERIC)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_practice_attempt(UUID, UUID, TEXT, TEXT, SMALLINT[], SMALLINT[], INTEGER, INTEGER, INTEGER, NUMERIC, NUMERIC)
  TO service_role;

CREATE TABLE IF NOT EXISTS public.student_app_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  device_name TEXT NOT NULL DEFAULT '' CHECK (char_length(device_name) <= 80),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS student_app_tokens_profile_idx
  ON public.student_app_tokens (profile_id, created_at DESC);

-- Teachers may read self-exam results directly; everything else goes through
-- the site's server. Nobody reads app tokens except the server.
ALTER TABLE public.practice_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_app_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS select_practice_attempts ON public.practice_attempts;
CREATE POLICY select_practice_attempts ON public.practice_attempts
  FOR SELECT TO authenticated
  USING (public.is_active_teacher());

REVOKE ALL ON public.practice_attempts, public.student_app_tokens FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.practice_attempts FROM authenticated;
REVOKE ALL ON public.student_app_tokens FROM authenticated;
