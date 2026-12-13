-- Migration: question set generator
-- File: supabase/migrations/20261213000000_question_set_papers.sql
--
-- The question set generator (/teacher/question-sets) makes an MCQ paper in
-- up to four sets (ক খ গ ঘ) and joins it to one exam of a batch. The answer
-- keys go into omr_exam_configs (the OMR bridge), so the scanner app grades the
-- students' OMR sheets and the marks land in exam_results per student. This
-- table only remembers which paper was made for which exam, so the teacher can
-- find and reprint it later.
--
-- Needs 20261212000000_omr_bridge.sql first. Purely additive; safe to run again.

CREATE TABLE IF NOT EXISTS public.question_set_papers (
  -- One paper per exam. Making a new paper for the same exam replaces the row.
  exam_id UUID PRIMARY KEY REFERENCES public.exams(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  institution TEXT NOT NULL DEFAULT '' CHECK (char_length(institution) <= 120),
  subject TEXT NOT NULL DEFAULT '' CHECK (char_length(subject) <= 80),
  class_name TEXT NOT NULL DEFAULT '' CHECK (char_length(class_name) <= 40),
  question_count INTEGER NOT NULL CHECK (question_count BETWEEN 1 AND 100),
  set_count INTEGER NOT NULL CHECK (set_count BETWEEN 1 AND 4),
  -- The answer keys as the teacher made them, one array per set, each entry
  -- ক খ গ ঘ or '' (no answer). The keys used for grading live in
  -- omr_exam_configs and can be corrected there; this is the record of the paper.
  answer_keys JSONB NOT NULL CHECK (jsonb_typeof(answer_keys) = 'array'),
  -- R2 object key of the printed PDF (all sets + answer key), when it was stored.
  paper_key TEXT CHECK (paper_key IS NULL OR paper_key ~ '^question-sets/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}$'),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS question_set_papers_created_idx ON public.question_set_papers (created_at DESC);

DROP TRIGGER IF EXISTS set_question_set_papers_updated_at ON public.question_set_papers;
CREATE TRIGGER set_question_set_papers_updated_at
  BEFORE UPDATE ON public.question_set_papers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- The site writes through the service role on the server. Teachers may read.
ALTER TABLE public.question_set_papers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS select_question_set_papers ON public.question_set_papers;
CREATE POLICY select_question_set_papers ON public.question_set_papers
  FOR SELECT TO authenticated
  USING (public.is_active_teacher());

REVOKE ALL ON public.question_set_papers FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.question_set_papers FROM authenticated;
