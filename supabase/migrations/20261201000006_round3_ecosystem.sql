-- ============================================================
-- TUTO ROUND 3: FULL ECOSYSTEM MIGRATION (Safe & Idempotent)
-- Extends existing Supabase tables and creates missing schemas
-- with strict Row Level Security (RLS), anonymity views,
-- real-time synchronization, and leaderboard safeguards.
-- ============================================================

-- 1. EXTEND USERS PROFILE (Part 3, 9, 12, 14)
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS username TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS usn TEXT,
  ADD COLUMN IF NOT EXISTS bio TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS branch TEXT NOT NULL DEFAULT 'CSE',
  ADD COLUMN IF NOT EXISTS semester SMALLINT NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS avatar_url TEXT,
  ADD COLUMN IF NOT EXISTS anonymous_alias TEXT,
  ADD COLUMN IF NOT EXISTS streak INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Backfill anonymous_alias for existing users without exposing personal data
UPDATE public.users
SET anonymous_alias = CASE
  WHEN role = 'faculty' THEN 'Faculty #' || UPPER(SUBSTRING(REPLACE(id::text, '-', ''), 1, 4))
  ELSE 'Student #' || UPPER(SUBSTRING(REPLACE(id::text, '-', ''), 1, 4))
END
WHERE anonymous_alias IS NULL;

-- Update new user trigger to auto-assign stable anonymous_alias and role metadata
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_role TEXT := COALESCE(NEW.raw_app_meta_data->>'role', NEW.raw_user_meta_data->>'role', 'student');
  v_alias TEXT;
BEGIN
  IF v_role NOT IN ('student', 'faculty') THEN
    v_role := 'student';
  END IF;
  v_alias := CASE
    WHEN v_role = 'faculty' THEN 'Faculty #' || UPPER(SUBSTRING(REPLACE(NEW.id::text, '-', ''), 1, 4))
    ELSE 'Student #' || UPPER(SUBSTRING(REPLACE(NEW.id::text, '-', ''), 1, 4))
  END;

  INSERT INTO public.users (id, display_name, username, role, college, branch, semester, anonymous_alias, points)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1), 'TUTO User'),
    COALESCE(NEW.raw_user_meta_data->>'username', split_part(NEW.email, '@', 1) || '_' || SUBSTRING(NEW.id::text, 1, 4)),
    v_role,
    COALESCE(NEW.raw_user_meta_data->>'college', 'VTU Affiliated Institution'),
    COALESCE(NEW.raw_user_meta_data->>'branch', 'CSE'),
    COALESCE(NULLIF(NEW.raw_user_meta_data->>'semester', '')::SMALLINT, 5),
    v_alias,
    0
  ) ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

-- Restrict users table SELECT policy so private USN/profile fields are only visible to self
DROP POLICY IF EXISTS "Users can read profiles" ON public.users;
DROP POLICY IF EXISTS "Users can read own full profile" ON public.users;
CREATE POLICY "Users can read own full profile" ON public.users
  FOR SELECT TO authenticated USING (auth.uid() = id);

-- Safe Public Leaderboard View (NEVER exposes USN, email, avatar_url, or real name if needed)
CREATE OR REPLACE VIEW public.safe_leaderboard AS
SELECT
  ROW_NUMBER() OVER (ORDER BY points DESC, created_at ASC) AS rank,
  COALESCE(anonymous_alias, 'Student #' || UPPER(SUBSTRING(REPLACE(id::text, '-', ''), 1, 4))) AS public_name,
  display_name,
  college,
  branch,
  semester,
  points,
  streak
FROM public.users
WHERE role = 'student';

-- Seed Mathematics M4 if not present (completes M1-M4 + TOC, CN, DSA)
INSERT INTO public.subjects (code, name, short_name, semester, scheme) VALUES
  ('BMATS401', 'Mathematics for CSE Stream-IV', 'M4', 4, '2022')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.branch_subject_map (subject_id, branch)
SELECT s.id, b.branch
FROM public.subjects s
CROSS JOIN (VALUES ('CSE'), ('CSE-AIML')) AS b(branch)
WHERE s.code = 'BMATS401'
ON CONFLICT (subject_id, branch) DO NOTHING;

-- 2. STUDENT DASHBOARD TASKS & REMINDERS (Part 2)
CREATE TABLE IF NOT EXISTS public.tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  subject_code TEXT,
  due_date TIMESTAMPTZ,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tasks_user ON public.tasks(user_id, completed, created_at DESC);
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own tasks" ON public.tasks;
CREATE POLICY "Users manage own tasks" ON public.tasks
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.reminders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  subject_code TEXT,
  remind_at TIMESTAMPTZ NOT NULL,
  is_triggered BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_reminders_user_due ON public.reminders(user_id, remind_at);
ALTER TABLE public.reminders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own reminders" ON public.reminders;
CREATE POLICY "Users manage own reminders" ON public.reminders
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 3. AI TUTOR CONVERSATIONS & PRIVATE MY NOTEBOOK (Part 4, 5, 6)
CREATE TABLE IF NOT EXISTS public.ai_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK (mode IN ('vtu', 'general')) DEFAULT 'vtu',
  branch TEXT,
  semester SMALLINT,
  subject_code TEXT,
  title TEXT NOT NULL,
  messages JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ai_conv_user ON public.ai_conversations(user_id, updated_at DESC);
ALTER TABLE public.ai_conversations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own conversations" ON public.ai_conversations;
CREATE POLICY "Users manage own conversations" ON public.ai_conversations
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.notebook_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  question TEXT NOT NULL,
  answer_text TEXT NOT NULL,
  steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  mode TEXT NOT NULL CHECK (mode IN ('vtu', 'general')) DEFAULT 'vtu',
  subject_code TEXT,
  topic TEXT,
  citations JSONB NOT NULL DEFAULT '[]'::jsonb,
  tags TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notebook_user ON public.notebook_entries(user_id, created_at DESC);
ALTER TABLE public.notebook_entries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own notebook" ON public.notebook_entries;
CREATE POLICY "Users manage own notebook" ON public.notebook_entries
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 4. RUSH HOURS: PYQs, FACULTY IMPORTANT QUESTIONS, MOCK TESTS (Part 7 & 8)
CREATE TABLE IF NOT EXISTS public.pyq_papers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_code TEXT NOT NULL,
  semester SMALLINT NOT NULL DEFAULT 5,
  exam_year TEXT NOT NULL,
  scheme TEXT NOT NULL DEFAULT '2022',
  title TEXT NOT NULL,
  storage_path TEXT,
  uploaded_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_pyq_papers_subj ON public.pyq_papers(subject_code, semester);
ALTER TABLE public.pyq_papers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated read pyq_papers" ON public.pyq_papers;
CREATE POLICY "Authenticated read pyq_papers" ON public.pyq_papers FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Faculty manage pyq_papers" ON public.pyq_papers;
CREATE POLICY "Faculty manage pyq_papers" ON public.pyq_papers FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role = 'faculty'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role = 'faculty'));

CREATE TABLE IF NOT EXISTS public.pyq_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  paper_id UUID REFERENCES public.pyq_papers(id) ON DELETE CASCADE,
  subject_code TEXT NOT NULL,
  semester SMALLINT NOT NULL DEFAULT 5,
  module_number SMALLINT NOT NULL DEFAULT 1,
  marks SMALLINT NOT NULL DEFAULT 8,
  exam_year TEXT NOT NULL,
  question_text TEXT NOT NULL,
  cluster_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_pyq_questions_subj ON public.pyq_questions(subject_code, module_number, exam_year);
ALTER TABLE public.pyq_questions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated read pyq_questions" ON public.pyq_questions;
CREATE POLICY "Authenticated read pyq_questions" ON public.pyq_questions FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Faculty manage pyq_questions" ON public.pyq_questions;
CREATE POLICY "Faculty manage pyq_questions" ON public.pyq_questions FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role = 'faculty'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role = 'faculty'));

CREATE TABLE IF NOT EXISTS public.faculty_important_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  faculty_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  subject_code TEXT NOT NULL,
  semester SMALLINT NOT NULL DEFAULT 5,
  module_number SMALLINT NOT NULL DEFAULT 1,
  question_text TEXT NOT NULL,
  explanation TEXT,
  reference_url TEXT,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_imp_q_subj ON public.faculty_important_questions(subject_code, module_number, is_published);
ALTER TABLE public.faculty_important_questions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Students read published imp questions" ON public.faculty_important_questions;
CREATE POLICY "Students read published imp questions" ON public.faculty_important_questions
  FOR SELECT TO authenticated
  USING (is_published = TRUE OR faculty_id = auth.uid());
DROP POLICY IF EXISTS "Faculty manage imp questions" ON public.faculty_important_questions;
CREATE POLICY "Faculty manage imp questions" ON public.faculty_important_questions
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role = 'faculty'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role = 'faculty'));

CREATE TABLE IF NOT EXISTS public.mock_test_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_code TEXT NOT NULL,
  semester SMALLINT NOT NULL DEFAULT 5,
  module_number SMALLINT NOT NULL DEFAULT 1,
  question_text TEXT NOT NULL,
  options JSONB NOT NULL,
  correct_index SMALLINT NOT NULL CHECK (correct_index >= 0 AND correct_index <= 3),
  explanation TEXT NOT NULL,
  source_ref TEXT,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_mcq_subj ON public.mock_test_questions(subject_code, module_number);
ALTER TABLE public.mock_test_questions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated read mcqs" ON public.mock_test_questions;
CREATE POLICY "Authenticated read mcqs" ON public.mock_test_questions FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Faculty manage mcqs" ON public.mock_test_questions;
CREATE POLICY "Faculty manage mcqs" ON public.mock_test_questions FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role = 'faculty'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role = 'faculty'));

CREATE TABLE IF NOT EXISTS public.test_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  subject_code TEXT NOT NULL,
  module_number SMALLINT,
  mode TEXT NOT NULL CHECK (mode IN ('timed', 'practice')) DEFAULT 'practice',
  total_questions INTEGER NOT NULL,
  correct_count INTEGER NOT NULL,
  score_points INTEGER NOT NULL DEFAULT 0,
  percentage NUMERIC(5,2) NOT NULL,
  answers_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_attempts_user ON public.test_attempts(user_id, created_at DESC);
ALTER TABLE public.test_attempts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own test attempts" ON public.test_attempts;
CREATE POLICY "Users manage own test attempts" ON public.test_attempts
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 5. ANONYMOUS COMMUNITY & MODERATION (Part 9)
CREATE TABLE IF NOT EXISTS public.community_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  author_role TEXT NOT NULL CHECK (author_role IN ('student', 'faculty')),
  anonymous_label TEXT NOT NULL,
  tag TEXT NOT NULL DEFAULT 'Question',
  subject_code TEXT,
  title TEXT,
  body TEXT NOT NULL,
  is_announcement BOOLEAN NOT NULL DEFAULT FALSE,
  report_count INTEGER NOT NULL DEFAULT 0,
  is_hidden BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_comm_posts_created ON public.community_posts(is_hidden, created_at DESC);
ALTER TABLE public.community_posts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated insert own post" ON public.community_posts;
CREATE POLICY "Authenticated insert own post" ON public.community_posts
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = author_id);
DROP POLICY IF EXISTS "Faculty moderate posts" ON public.community_posts;
CREATE POLICY "Faculty moderate posts" ON public.community_posts
  FOR UPDATE TO authenticated
  USING (auth.uid() = author_id OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role = 'faculty'));

CREATE TABLE IF NOT EXISTS public.community_replies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  author_role TEXT NOT NULL CHECK (author_role IN ('student', 'faculty')),
  anonymous_label TEXT NOT NULL,
  body TEXT NOT NULL,
  report_count INTEGER NOT NULL DEFAULT 0,
  is_hidden BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_comm_replies_post ON public.community_replies(post_id, created_at ASC);
ALTER TABLE public.community_replies ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated insert own reply" ON public.community_replies;
CREATE POLICY "Authenticated insert own reply" ON public.community_replies
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = author_id);

CREATE TABLE IF NOT EXISTS public.community_votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_comm_vote UNIQUE (post_id, user_id)
);
ALTER TABLE public.community_votes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own community votes" ON public.community_votes;
CREATE POLICY "Users manage own community votes" ON public.community_votes
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.community_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type TEXT NOT NULL CHECK (target_type IN ('post', 'reply')),
  target_id UUID NOT NULL,
  reporter_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_comm_report UNIQUE (target_type, target_id, reporter_id)
);
ALTER TABLE public.community_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users insert own community reports" ON public.community_reports;
CREATE POLICY "Users insert own community reports" ON public.community_reports
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = reporter_id);

-- Strictly stripped public views (NEVER include author_id)
CREATE OR REPLACE VIEW public.safe_community_posts AS
SELECT
  id, author_role, anonymous_label, tag, subject_code, title, body, is_announcement, created_at
FROM public.community_posts
WHERE is_hidden = FALSE AND report_count < 3;

CREATE OR REPLACE VIEW public.safe_community_replies AS
SELECT
  id, post_id, author_role, anonymous_label, body, created_at
FROM public.community_replies
WHERE is_hidden = FALSE AND report_count < 3;

-- 6. CONFUSION MAP & SMART BOARD SYNC (Part 10)
CREATE TABLE IF NOT EXISTS public.confusion_topics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_code TEXT NOT NULL,
  semester SMALLINT NOT NULL DEFAULT 5,
  module_number SMALLINT NOT NULL DEFAULT 1,
  topic_name TEXT NOT NULL,
  is_completed BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  faculty_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_confusion_topic UNIQUE (subject_code, module_number, topic_name)
);
CREATE INDEX IF NOT EXISTS idx_conf_topics_subj ON public.confusion_topics(subject_code, semester, module_number);
ALTER TABLE public.confusion_topics ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated read confusion topics" ON public.confusion_topics;
CREATE POLICY "Authenticated read confusion topics" ON public.confusion_topics FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Faculty manage confusion topics" ON public.confusion_topics;
CREATE POLICY "Faculty manage confusion topics" ON public.confusion_topics FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role = 'faculty'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role = 'faculty'));

CREATE TABLE IF NOT EXISTS public.confusion_votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id UUID NOT NULL REFERENCES public.confusion_topics(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  vote TEXT NOT NULL CHECK (vote IN ('understood', 'need_explanation')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_confusion_vote UNIQUE (topic_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_conf_votes_topic ON public.confusion_votes(topic_id);
ALTER TABLE public.confusion_votes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own confusion vote" ON public.confusion_votes;
CREATE POLICY "Users manage own confusion vote" ON public.confusion_votes
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 7. UNIFIED CONCEPT CLUSTER + MICRO LESSONS (Part 11)
CREATE TABLE IF NOT EXISTS public.concept_lessons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_code TEXT,
  topic TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('vtu', 'general')) DEFAULT 'vtu',
  explanation TEXT NOT NULL,
  illustrations JSONB NOT NULL DEFAULT '[]'::jsonb,
  citations JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_concept_lessons_topic ON public.concept_lessons(topic, subject_code);
ALTER TABLE public.concept_lessons ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated read concept lessons" ON public.concept_lessons;
CREATE POLICY "Authenticated read concept lessons" ON public.concept_lessons FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Authenticated insert concept lessons" ON public.concept_lessons;
CREATE POLICY "Authenticated insert concept lessons" ON public.concept_lessons FOR INSERT TO authenticated WITH CHECK (auth.uid() = created_by);

-- 8. NOTIFICATIONS (Part 13 - no Mark as Read friction)
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
  target_role TEXT CHECK (target_role IN ('student', 'faculty', 'all')) DEFAULT 'student',
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  link TEXT NOT NULL DEFAULT '/app/dashboard',
  source_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_notif_user_source UNIQUE (user_id, source_key)
);
CREATE INDEX IF NOT EXISTS idx_notif_user_created ON public.notifications(user_id, created_at DESC);
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users read own or role notifications" ON public.notifications;
CREATE POLICY "Users read own or role notifications" ON public.notifications
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR user_id IS NULL);

-- Enable Supabase Realtime safely for cross-session Student <-> Faculty sync
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['confusion_topics', 'confusion_votes', 'faculty_important_questions', 'notifications', 'community_posts', 'community_replies']
  LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END;
  END LOOP;
END $$;
