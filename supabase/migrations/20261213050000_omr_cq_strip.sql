-- Migration: CQ answer-script strip
-- File: supabase/migrations/20261213050000_omr_cq_strip.sql
--
-- A small strip stuck on a written (CQ) answer script: the student fills
-- their roll, the teacher fills the marks, and the scanner app reads both and
-- sends them here. The mark goes into exam_results.cq_marks, next to the MCQ
-- part the OMR sheet writes.
--
-- Purely additive:
--   1. omr_cq_configs: one row per exam that uses CQ strips
--   2. omr_scans.kind: MCQ (the OMR sheet, as before) or CQ (a strip). For a
--      CQ scan, score holds the marks read and answers is an empty list.
-- Every existing scan becomes kind MCQ, so nothing about them changes.

-- -------------------------------------------------------------------------
-- 1. CQ strip settings per exam
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.omr_cq_configs (
  exam_id UUID PRIMARY KEY REFERENCES public.exams(id) ON DELETE CASCADE,
  -- Printed in the strip's code cells (20 bits) and as digits, so the app
  -- knows which exam a strip belongs to.
  strip_code INTEGER NOT NULL UNIQUE CHECK (strip_code BETWEEN 1 AND 1048575),
  -- Roll = the last roll_digits digits of student_profiles.student_code.
  roll_digits INTEGER NOT NULL DEFAULT 3 CHECK (roll_digits BETWEEN 3 AND 6),
  scanning_open BOOLEAN NOT NULL DEFAULT true,
  -- Same number as CQ_STRIP_LAYOUT_VERSION in src/lib/omr/cq-strip-layout.ts.
  layout_version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS set_omr_cq_configs_updated_at ON public.omr_cq_configs;
CREATE TRIGGER set_omr_cq_configs_updated_at
  BEFORE UPDATE ON public.omr_cq_configs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.omr_cq_configs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS select_omr_cq_configs ON public.omr_cq_configs;
CREATE POLICY select_omr_cq_configs ON public.omr_cq_configs
  FOR SELECT TO authenticated
  USING (public.is_active_teacher());

REVOKE ALL ON public.omr_cq_configs FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.omr_cq_configs FROM authenticated;

-- -------------------------------------------------------------------------
-- 2. Scans: MCQ sheet or CQ strip
-- -------------------------------------------------------------------------
ALTER TABLE public.omr_scans
  ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'MCQ';

ALTER TABLE public.omr_scans DROP CONSTRAINT IF EXISTS omr_scans_kind_check;
ALTER TABLE public.omr_scans
  ADD CONSTRAINT omr_scans_kind_check CHECK (kind IN ('MCQ', 'CQ'));

CREATE INDEX IF NOT EXISTS idx_omr_scans_exam_kind_student ON public.omr_scans(exam_id, kind, student_id);
