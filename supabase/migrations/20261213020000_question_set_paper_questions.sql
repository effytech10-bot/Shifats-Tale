-- The question set generator remembers which bank questions went on each exam paper,
-- so the pick screen can put questions used in the last 30 days at the bottom and say where they came up.
-- Safe to run more than once. Until it is run, papers are still joined to exams, only without this list.

ALTER TABLE public.question_set_papers
  ADD COLUMN IF NOT EXISTS question_ids UUID[] NOT NULL DEFAULT '{}';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'question_set_papers_question_ids_max'
  ) THEN
    ALTER TABLE public.question_set_papers
      ADD CONSTRAINT question_set_papers_question_ids_max CHECK (cardinality(question_ids) <= 100);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS question_set_papers_updated_idx
  ON public.question_set_papers (updated_at DESC);

NOTIFY pgrst, 'reload schema';
