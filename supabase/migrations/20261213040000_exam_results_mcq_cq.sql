-- Migration: MCQ and CQ marks kept apart in exam_results
-- File: supabase/migrations/20261213040000_exam_results_mcq_cq.sql
--
-- Until now an OMR scan wrote the whole obtained_marks of a student, so a
-- scan arriving after the written (CQ) marks were typed in wiped them out.
-- Each result now has two parts:
--   mcq_marks  the OMR scan's mark (or typed by hand)
--   cq_marks   typed by hand now, later read from the CQ roll/marks strip
-- When either part is set, obtained_marks is always their sum; a result with
-- neither part keeps working exactly as before (one typed total).
--
-- Purely additive: two nullable columns and one BEFORE trigger. Nothing that
-- reads obtained_marks (grades, ranks, reports, student pages) changes.

ALTER TABLE public.exam_results
  ADD COLUMN IF NOT EXISTS mcq_marks NUMERIC(6, 2),
  ADD COLUMN IF NOT EXISTS cq_marks NUMERIC(6, 2);

ALTER TABLE public.exam_results DROP CONSTRAINT IF EXISTS exam_results_mcq_marks_check;
ALTER TABLE public.exam_results
  ADD CONSTRAINT exam_results_mcq_marks_check CHECK (mcq_marks IS NULL OR mcq_marks >= 0);
ALTER TABLE public.exam_results DROP CONSTRAINT IF EXISTS exam_results_cq_marks_check;
ALTER TABLE public.exam_results
  ADD CONSTRAINT exam_results_cq_marks_check CHECK (cq_marks IS NULL OR cq_marks >= 0);

-- Keeps obtained_marks = mcq_marks + cq_marks whenever a part is set. Runs
-- before validate_exam_result_integrity (triggers of one kind fire in name
-- order), so the total check, grade and rank reset there see the sum.
CREATE OR REPLACE FUNCTION public.sum_exam_result_parts()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.attendance_status = 'ABSENT' THEN
    NEW.mcq_marks := NULL;
    NEW.cq_marks := NULL;
  ELSIF NEW.mcq_marks IS NOT NULL OR NEW.cq_marks IS NOT NULL THEN
    NEW.obtained_marks := COALESCE(NEW.mcq_marks, 0) + COALESCE(NEW.cq_marks, 0);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS exam_results_sum_parts ON public.exam_results;
CREATE TRIGGER exam_results_sum_parts
  BEFORE INSERT OR UPDATE ON public.exam_results
  FOR EACH ROW
  EXECUTE FUNCTION public.sum_exam_result_parts();
