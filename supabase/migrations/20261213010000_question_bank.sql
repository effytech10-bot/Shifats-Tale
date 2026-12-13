-- Migration: question bank
-- File: supabase/migrations/20261213010000_question_bank.sql
--
-- Moves the question bank out of the teacher's browser (IndexedDB) into the
-- database, so every teacher sees the same bank on any device.
--
--   qb_classes > qb_subjects > qb_chapters > qb_topics   how the bank is organised
--   qb_uploads                                          one row per uploaded paper
--   qb_stimuli                                          a shared passage (উদ্দীপক) for a group of questions
--   qb_questions                                        MCQ, multi-statement MCQ and CQ
--
-- Question images (the crops cut from the uploaded page) live in Cloudflare R2
-- under question-bank/<uuid>.<ext>; the rows only keep the object key and the
-- crop geometry the paper maker needs. Only teachers may read the bank, and
-- only the server (service role) writes it.
--
-- Needs 20261213000000_question_set_papers.sql first. Purely additive: no
-- existing table or column changes. Safe to run again.

-- -------------------------------------------------------------------------
-- 1. How the bank is organised
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.qb_classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.qb_subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES public.qb_classes(id) ON DELETE RESTRICT,
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT qb_subjects_unique_name UNIQUE (class_id, name)
);

CREATE TABLE IF NOT EXISTS public.qb_chapters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id UUID NOT NULL REFERENCES public.qb_subjects(id) ON DELETE RESTRICT,
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  -- Chapter number in the book, when it has one.
  chapter_no INTEGER CHECK (chapter_no IS NULL OR chapter_no BETWEEN 0 AND 999),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT qb_chapters_unique_name UNIQUE (subject_id, name)
);

CREATE TABLE IF NOT EXISTS public.qb_topics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chapter_id UUID NOT NULL REFERENCES public.qb_chapters(id) ON DELETE RESTRICT,
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT qb_topics_unique_name UNIQUE (chapter_id, name)
);

CREATE INDEX IF NOT EXISTS idx_qb_subjects_class ON public.qb_subjects(class_id);
CREATE INDEX IF NOT EXISTS idx_qb_chapters_subject ON public.qb_chapters(subject_id);
CREATE INDEX IF NOT EXISTS idx_qb_topics_chapter ON public.qb_topics(chapter_id);

-- A starting list of classes; teachers can rename or add more on the bank page.
INSERT INTO public.qb_classes (name, sort_order) VALUES
  ('নবম-দশম (SSC)', 1),
  ('একাদশ-দ্বাদশ (HSC)', 2),
  ('ভর্তি প্রস্তুতি', 3)
ON CONFLICT (name) DO NOTHING;

-- -------------------------------------------------------------------------
-- 2. Uploaded papers
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.qb_uploads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- The name the teacher gave the paper ("অধ্যায় ২ মডেল টেস্ট"), else the file name.
  source_name TEXT NOT NULL CHECK (char_length(btrim(source_name)) BETWEEN 1 AND 160),
  -- UPLOAD = cut from a paper on the site, IMPORT = moved from the old
  -- in-browser bank, MANUAL = added one by one.
  origin TEXT NOT NULL DEFAULT 'UPLOAD' CHECK (origin IN ('UPLOAD', 'IMPORT', 'MANUAL')),
  page_count INTEGER CHECK (page_count IS NULL OR page_count BETWEEN 0 AND 500),
  question_count INTEGER NOT NULL DEFAULT 0 CHECK (question_count >= 0),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_qb_uploads_created ON public.qb_uploads(created_at DESC);

-- -------------------------------------------------------------------------
-- 3. Shared passages (উদ্দীপক) and questions
-- -------------------------------------------------------------------------
-- parts: the crops of one passage or question, in reading order. Each entry is
--   { "key": "question-bank/<uuid>.webp", "w", "h", "pageWidth", "numberW",
--     "lineTop", "lineH", "opts": {...} | null }
-- which is the paper maker's Part with the image replaced by its R2 key.
CREATE TABLE IF NOT EXISTS public.qb_stimuli (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  upload_id UUID REFERENCES public.qb_uploads(id) ON DELETE SET NULL,
  parts JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(parts) = 'array'),
  body_text TEXT NOT NULL DEFAULT '' CHECK (char_length(body_text) <= 8000),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- MCQ        one question, four options, one answer
-- MCQ_MULTI  বহুপদী সমাপ্তিসূচক: i, ii, iii statements, then four options
-- CQ         সৃজনশীল: passage + ক খ গ ঘ parts, each with marks (cq_parts)
--
-- DRAFT questions still miss something (answer, chapter); READY ones can go
-- on a paper.
CREATE TABLE IF NOT EXISTS public.qb_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  qtype TEXT NOT NULL DEFAULT 'MCQ' CHECK (qtype IN ('MCQ', 'MCQ_MULTI', 'CQ')),
  class_id UUID NOT NULL REFERENCES public.qb_classes(id) ON DELETE RESTRICT,
  subject_id UUID NOT NULL REFERENCES public.qb_subjects(id) ON DELETE RESTRICT,
  chapter_id UUID REFERENCES public.qb_chapters(id) ON DELETE RESTRICT,
  topic_id UUID REFERENCES public.qb_topics(id) ON DELETE SET NULL,
  stimulus_id UUID REFERENCES public.qb_stimuli(id) ON DELETE RESTRICT,
  -- Position of the question under its passage (1, 2, ...).
  stimulus_order INTEGER CHECK (stimulus_order IS NULL OR stimulus_order BETWEEN 1 AND 50),
  parts JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(parts) = 'array'),
  -- Typed text, for search and for questions added without an image.
  question_text TEXT NOT NULL DEFAULT '' CHECK (char_length(question_text) <= 8000),
  -- MCQ option texts, when known: four strings ('' when not typed).
  options JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(options) = 'array'),
  -- MCQ: correct option 0-3 (ক খ গ ঘ), null when not given yet.
  answer SMALLINT CHECK (answer IS NULL OR answer BETWEEN 0 AND 3),
  explanation TEXT NOT NULL DEFAULT '' CHECK (char_length(explanation) <= 8000),
  -- CQ: [{ "label": "ক", "marks": 1, "text": "", "hint": "" }, ...]
  cq_parts JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(cq_parts) = 'array'),
  difficulty TEXT CHECK (difficulty IS NULL OR difficulty IN ('EASY', 'MEDIUM', 'HARD')),
  -- Free tags: "বোর্ড", "মডেল টেস্ট", or the teacher's own.
  tags TEXT[] NOT NULL DEFAULT '{}' CHECK (cardinality(tags) <= 20),
  board_name TEXT NOT NULL DEFAULT '' CHECK (char_length(board_name) <= 60),
  board_year INTEGER CHECK (board_year IS NULL OR board_year BETWEEN 1990 AND 2100),
  upload_id UUID REFERENCES public.qb_uploads(id) ON DELETE SET NULL,
  -- Number printed on the source paper.
  source_no INTEGER CHECK (source_no IS NULL OR source_no BETWEEN 1 AND 1000),
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'READY')),
  -- Filled from scans later: how often it was on a paper and how often answered right.
  times_used INTEGER NOT NULL DEFAULT 0 CHECK (times_used >= 0),
  times_answered INTEGER NOT NULL DEFAULT 0 CHECK (times_answered >= 0),
  times_correct INTEGER NOT NULL DEFAULT 0 CHECK (times_correct >= 0),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- A READY MCQ must have its answer and chapter.
  CONSTRAINT qb_questions_ready_mcq CHECK (
    status = 'DRAFT' OR qtype = 'CQ' OR (answer IS NOT NULL AND chapter_id IS NOT NULL)
  ),
  CONSTRAINT qb_questions_ready_cq CHECK (
    status = 'DRAFT' OR qtype <> 'CQ' OR chapter_id IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS idx_qb_questions_subject ON public.qb_questions(subject_id, chapter_id);
CREATE INDEX IF NOT EXISTS idx_qb_questions_class ON public.qb_questions(class_id);
CREATE INDEX IF NOT EXISTS idx_qb_questions_topic ON public.qb_questions(topic_id);
CREATE INDEX IF NOT EXISTS idx_qb_questions_stimulus ON public.qb_questions(stimulus_id, stimulus_order);
CREATE INDEX IF NOT EXISTS idx_qb_questions_upload ON public.qb_questions(upload_id);
CREATE INDEX IF NOT EXISTS idx_qb_questions_created ON public.qb_questions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_qb_questions_tags ON public.qb_questions USING GIN (tags);

-- -------------------------------------------------------------------------
-- 4. updated_at
-- -------------------------------------------------------------------------
DROP TRIGGER IF EXISTS set_qb_classes_updated_at ON public.qb_classes;
CREATE TRIGGER set_qb_classes_updated_at BEFORE UPDATE ON public.qb_classes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS set_qb_subjects_updated_at ON public.qb_subjects;
CREATE TRIGGER set_qb_subjects_updated_at BEFORE UPDATE ON public.qb_subjects
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS set_qb_chapters_updated_at ON public.qb_chapters;
CREATE TRIGGER set_qb_chapters_updated_at BEFORE UPDATE ON public.qb_chapters
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS set_qb_topics_updated_at ON public.qb_topics;
CREATE TRIGGER set_qb_topics_updated_at BEFORE UPDATE ON public.qb_topics
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS set_qb_stimuli_updated_at ON public.qb_stimuli;
CREATE TRIGGER set_qb_stimuli_updated_at BEFORE UPDATE ON public.qb_stimuli
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS set_qb_questions_updated_at ON public.qb_questions;
CREATE TRIGGER set_qb_questions_updated_at BEFORE UPDATE ON public.qb_questions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -------------------------------------------------------------------------
-- 5. Row level security: teachers may read, only the server writes,
--    students and visitors see nothing.
-- -------------------------------------------------------------------------
ALTER TABLE public.qb_classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qb_subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qb_chapters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qb_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qb_uploads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qb_stimuli ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qb_questions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS select_qb_classes ON public.qb_classes;
CREATE POLICY select_qb_classes ON public.qb_classes
  FOR SELECT TO authenticated USING (public.is_active_teacher());
DROP POLICY IF EXISTS select_qb_subjects ON public.qb_subjects;
CREATE POLICY select_qb_subjects ON public.qb_subjects
  FOR SELECT TO authenticated USING (public.is_active_teacher());
DROP POLICY IF EXISTS select_qb_chapters ON public.qb_chapters;
CREATE POLICY select_qb_chapters ON public.qb_chapters
  FOR SELECT TO authenticated USING (public.is_active_teacher());
DROP POLICY IF EXISTS select_qb_topics ON public.qb_topics;
CREATE POLICY select_qb_topics ON public.qb_topics
  FOR SELECT TO authenticated USING (public.is_active_teacher());
DROP POLICY IF EXISTS select_qb_uploads ON public.qb_uploads;
CREATE POLICY select_qb_uploads ON public.qb_uploads
  FOR SELECT TO authenticated USING (public.is_active_teacher());
DROP POLICY IF EXISTS select_qb_stimuli ON public.qb_stimuli;
CREATE POLICY select_qb_stimuli ON public.qb_stimuli
  FOR SELECT TO authenticated USING (public.is_active_teacher());
DROP POLICY IF EXISTS select_qb_questions ON public.qb_questions;
CREATE POLICY select_qb_questions ON public.qb_questions
  FOR SELECT TO authenticated USING (public.is_active_teacher());

REVOKE ALL ON public.qb_classes, public.qb_subjects, public.qb_chapters, public.qb_topics,
  public.qb_uploads, public.qb_stimuli, public.qb_questions FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.qb_classes, public.qb_subjects, public.qb_chapters,
  public.qb_topics, public.qb_uploads, public.qb_stimuli, public.qb_questions FROM authenticated;
