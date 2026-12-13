-- Rolls on OMR sheets may now have up to 6 digits (was 3 to 5).
-- The scanner app already reads 1 to 10 roll digits; only this check held it back.
ALTER TABLE public.omr_exam_configs
  DROP CONSTRAINT IF EXISTS omr_exam_configs_roll_digits_check;

ALTER TABLE public.omr_exam_configs
  ADD CONSTRAINT omr_exam_configs_roll_digits_check CHECK (roll_digits BETWEEN 3 AND 6);
