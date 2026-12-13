-- Each set of a generated paper prints the questions in its own order. The
-- result pages need to know which bank question each printed number was on
-- every set, to show a student their chapters and the teacher each question.
-- One JSON array per set (ক খ গ ঘ in order); each entry is a bank question id
-- or null for a question that is not from the bank.
-- Safe to run more than once. Until it is run, papers are still joined to
-- exams, and result pages only match single-set papers to the bank.

ALTER TABLE public.question_set_papers
  ADD COLUMN IF NOT EXISTS set_question_ids JSONB;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'question_set_papers_set_question_ids_shape'
  ) THEN
    ALTER TABLE public.question_set_papers
      ADD CONSTRAINT question_set_papers_set_question_ids_shape CHECK (
        set_question_ids IS NULL
        OR (jsonb_typeof(set_question_ids) = 'array' AND jsonb_array_length(set_question_ids) BETWEEN 1 AND 4)
      );
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
