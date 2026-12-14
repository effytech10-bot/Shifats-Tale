-- Migration: practice PDFs for students
-- File: supabase/migrations/20261214000000_practice_sets.sql
--
-- A teacher picks questions in the question bank (a few, or a whole chapter,
-- up to 1000) and presses "ছাত্রদের পাঠাও". The browser draws the pages, makes
-- one PDF and puts it in Cloudflare R2 under practice-sets/<id>/<file>.pdf.
-- These tables remember which PDF went to which batches, and which students
-- downloaded it. Students only read it; there is no scan and no mark here.
--
--   practice_sets          one row per PDF sent
--   practice_set_batches   which batches get it
--   practice_set_reads     who downloaded it, and how many times
--
-- `kind` leaves room for the self exam later (SELF_EXAM); for now every row is
-- READ. Nothing is written to exam_results, so practice never mixes with real
-- exam marks.
--
-- Needs 20261213010000_question_bank.sql first. Purely additive: no existing
-- table or column changes. Safe to run again.

CREATE TABLE IF NOT EXISTS public.practice_sets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL DEFAULT 'READ' CHECK (kind IN ('READ', 'SELF_EXAM')),
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  -- who sent it, as the students should read it ("শিফাত স্যার"); the site has one teacher account
  sender_name TEXT NOT NULL DEFAULT '' CHECK (char_length(sender_name) <= 80),
  note TEXT NOT NULL DEFAULT '' CHECK (char_length(note) <= 300),
  subject TEXT NOT NULL DEFAULT '' CHECK (char_length(subject) <= 80),
  class_name TEXT NOT NULL DEFAULT '' CHECK (char_length(class_name) <= 60),
  chapters TEXT NOT NULL DEFAULT '' CHECK (char_length(chapters) <= 400),
  -- the bank questions in the PDF, in printed order
  question_ids UUID[] NOT NULL,
  question_count INTEGER NOT NULL CHECK (question_count BETWEEN 1 AND 1000),
  -- END: all answers on the last pages · INLINE: under each question · NONE: no answers
  answer_place TEXT NOT NULL DEFAULT 'END' CHECK (answer_place IN ('END', 'INLINE', 'NONE')),
  columns INTEGER NOT NULL DEFAULT 2 CHECK (columns BETWEEN 1 AND 3),
  page_count INTEGER NOT NULL CHECK (page_count BETWEEN 1 AND 2000),
  pdf_key TEXT NOT NULL CHECK (pdf_key ~ '^practice-sets/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}$'),
  pdf_bytes BIGINT NOT NULL CHECK (pdf_bytes > 0),
  -- students see it from opens_at; closes_at NULL = always
  opens_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  closes_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT practice_sets_window CHECK (closes_at IS NULL OR closes_at > opens_at),
  CONSTRAINT practice_sets_count CHECK (cardinality(question_ids) = question_count)
);

CREATE INDEX IF NOT EXISTS practice_sets_created_idx ON public.practice_sets (created_at DESC);

DROP TRIGGER IF EXISTS set_practice_sets_updated_at ON public.practice_sets;
CREATE TRIGGER set_practice_sets_updated_at
  BEFORE UPDATE ON public.practice_sets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.practice_set_batches (
  practice_set_id UUID NOT NULL REFERENCES public.practice_sets(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  PRIMARY KEY (practice_set_id, batch_id)
);

CREATE INDEX IF NOT EXISTS practice_set_batches_batch_idx ON public.practice_set_batches (batch_id);

CREATE TABLE IF NOT EXISTS public.practice_set_reads (
  practice_set_id UUID NOT NULL REFERENCES public.practice_sets(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.student_profiles(id) ON DELETE CASCADE,
  first_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  times INTEGER NOT NULL DEFAULT 1 CHECK (times >= 1),
  PRIMARY KEY (practice_set_id, student_id)
);

-- Counts a download: a new row the first time, then times + 1. Called by the
-- site's server (service role) only.
CREATE OR REPLACE FUNCTION public.record_practice_read(p_set UUID, p_student UUID)
RETURNS VOID
LANGUAGE sql
SECURITY INVOKER
SET search_path = public
AS $$
  INSERT INTO public.practice_set_reads (practice_set_id, student_id)
  VALUES (p_set, p_student)
  ON CONFLICT (practice_set_id, student_id)
  DO UPDATE SET last_at = now(), times = public.practice_set_reads.times + 1;
$$;

REVOKE ALL ON FUNCTION public.record_practice_read(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_practice_read(UUID, UUID) TO service_role;

-- The site reads and writes through the service role on the server, after its
-- own teacher / student checks. Signed-in teachers may also read directly.
ALTER TABLE public.practice_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.practice_set_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.practice_set_reads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS select_practice_sets ON public.practice_sets;
CREATE POLICY select_practice_sets ON public.practice_sets
  FOR SELECT TO authenticated
  USING (public.is_active_teacher());

DROP POLICY IF EXISTS select_practice_set_batches ON public.practice_set_batches;
CREATE POLICY select_practice_set_batches ON public.practice_set_batches
  FOR SELECT TO authenticated
  USING (public.is_active_teacher());

DROP POLICY IF EXISTS select_practice_set_reads ON public.practice_set_reads;
CREATE POLICY select_practice_set_reads ON public.practice_set_reads
  FOR SELECT TO authenticated
  USING (public.is_active_teacher());

REVOKE ALL ON public.practice_sets, public.practice_set_batches, public.practice_set_reads FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.practice_sets, public.practice_set_batches, public.practice_set_reads FROM authenticated;
