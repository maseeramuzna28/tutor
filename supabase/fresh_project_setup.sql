-- ============================================================
-- TUTO: COMPLETE FRESH PROJECT SETUP (Run all in SQL Editor)
-- Includes:
-- 1. Base Schema (Users, Auth triggers, Questions, Answers, RLS)
-- 2. AI Rate Limiting (consume_ai_rate_limit RPC)
-- 3. RAG System (pgvector, 7 VTU subjects, chunks, match_chunks RPC)
-- 4. RAG RLS Policies
-- 5. Embedding Model Metadata columns
-- ============================================================

-- Extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS vector;

-- Grant schema privileges to Supabase API roles
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON ROUTINES TO anon, authenticated, service_role;

-- ============================================================
-- 1. BASE SCHEMA: USERS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.users (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('student', 'faculty')) DEFAULT 'student',
    college TEXT NOT NULL,
    points INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_points ON public.users(points DESC);
CREATE INDEX IF NOT EXISTS idx_users_college ON public.users(college);

-- 2. QUESTIONS TABLE
CREATE TABLE IF NOT EXISTS public.questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    author_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    spoken_answer TEXT,
    steps JSONB NOT NULL DEFAULT '[]'::jsonb,
    refresher TEXT,
    subject TEXT,
    concept TEXT,
    root_cause TEXT,
    visibility TEXT NOT NULL CHECK (visibility IN ('private', 'anonymous')) DEFAULT 'private',
    resolution_status TEXT NOT NULL CHECK (resolution_status IN ('open', 'resolved', 'still_stuck')) DEFAULT 'open',
    college TEXT NOT NULL,
    report_count INTEGER NOT NULL DEFAULT 0 CHECK (report_count >= 0),
    is_hidden BOOLEAN NOT NULL DEFAULT FALSE,
    published_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_questions_author ON public.questions(author_id);
CREATE INDEX IF NOT EXISTS idx_questions_feed ON public.questions(visibility, is_hidden, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_questions_concept ON public.questions(concept);
CREATE INDEX IF NOT EXISTS idx_questions_college ON public.questions(college);

-- 3. ANSWERS TABLE
CREATE TABLE IF NOT EXISTS public.answers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    is_ai BOOLEAN NOT NULL DEFAULT FALSE,
    is_staff_verified BOOLEAN NOT NULL DEFAULT FALSE,
    report_count INTEGER NOT NULL DEFAULT 0 CHECK (report_count >= 0),
    is_hidden BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_answers_question ON public.answers(question_id);
CREATE INDEX IF NOT EXISTS idx_answers_author ON public.answers(author_id);

-- 4. VOTES TABLE
CREATE TABLE IF NOT EXISTS public.votes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    target_type TEXT NOT NULL CHECK (target_type IN ('question', 'answer')),
    target_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_vote_user_target UNIQUE (user_id, target_type, target_id)
);

CREATE INDEX IF NOT EXISTS idx_votes_target ON public.votes(target_type, target_id);

-- 5. PROJECTS TABLE
CREATE TABLE IF NOT EXISTS public.projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    tags TEXT[] NOT NULL DEFAULT '{}',
    roles_needed TEXT[] NOT NULL DEFAULT '{}',
    link TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_projects_owner ON public.projects(owner_id);
CREATE INDEX IF NOT EXISTS idx_projects_created_at ON public.projects(created_at DESC);

-- 6. CONTRIBUTIONS TABLE
CREATE TABLE IF NOT EXISTS public.contributions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    message TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'accepted', 'declined')) DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_contribution_project_user UNIQUE (project_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_contributions_project ON public.contributions(project_id);
CREATE INDEX IF NOT EXISTS idx_contributions_user ON public.contributions(user_id);

-- 7. POINTS_LOG TABLE
CREATE TABLE IF NOT EXISTS public.points_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    action TEXT NOT NULL,
    points INTEGER NOT NULL CHECK (points >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_points_log_user_date ON public.points_log(user_id, created_at);

-- 8. CURRICULUM_POSTS TABLE
CREATE TABLE IF NOT EXISTS public.curriculum_posts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    faculty_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_curriculum_posts_faculty ON public.curriculum_posts(faculty_id);

-- 9. REPORTS TABLE
CREATE TABLE IF NOT EXISTS public.reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    target_type TEXT NOT NULL CHECK (target_type IN ('question', 'answer')),
    target_id UUID NOT NULL,
    reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_report_user_target UNIQUE (user_id, target_type, target_id)
);

-- RLS ON BASE TABLES
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.points_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.curriculum_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read profiles" ON public.users;
CREATE POLICY "Users can read profiles" ON public.users FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Users can insert their own profile" ON public.users;
CREATE POLICY "Users can insert their own profile" ON public.users FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update non-sensitive profile info" ON public.users;
CREATE POLICY "Users can update non-sensitive profile info" ON public.users FOR UPDATE TO authenticated USING (auth.uid() = id)
WITH CHECK (
    auth.uid() = id
    AND role = (SELECT u.role FROM public.users u WHERE u.id = auth.uid())
    AND points = (SELECT u.points FROM public.users u WHERE u.id = auth.uid())
);

DROP POLICY IF EXISTS "Authors can view all their own questions" ON public.questions;
CREATE POLICY "Authors can view all their own questions" ON public.questions FOR SELECT TO authenticated
USING (auth.uid() = author_id OR (visibility = 'anonymous' AND is_hidden = false));

DROP POLICY IF EXISTS "Users can insert their own question" ON public.questions;
CREATE POLICY "Users can insert their own question" ON public.questions FOR INSERT TO authenticated WITH CHECK (auth.uid() = author_id);

DROP POLICY IF EXISTS "Authors can update their own questions" ON public.questions;
CREATE POLICY "Authors can update their own questions" ON public.questions FOR UPDATE TO authenticated USING (auth.uid() = author_id) WITH CHECK (auth.uid() = author_id);

DROP POLICY IF EXISTS "Users can view answers of visible questions" ON public.answers;
CREATE POLICY "Users can view answers of visible questions" ON public.answers FOR SELECT TO authenticated USING (is_hidden = false OR auth.uid() = author_id);

DROP POLICY IF EXISTS "Users can insert answers" ON public.answers;
CREATE POLICY "Users can insert answers" ON public.answers FOR INSERT TO authenticated WITH CHECK (auth.uid() = author_id);

DROP POLICY IF EXISTS "Users can update own answer or faculty verify" ON public.answers;
CREATE POLICY "Users can update own answer or faculty verify" ON public.answers FOR UPDATE TO authenticated
USING (auth.uid() = author_id OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role = 'faculty'));

DROP POLICY IF EXISTS "Users can view votes" ON public.votes;
CREATE POLICY "Users can view votes" ON public.votes FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Users can insert their own vote" ON public.votes;
CREATE POLICY "Users can insert their own vote" ON public.votes FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can remove their own vote" ON public.votes;
CREATE POLICY "Users can remove their own vote" ON public.votes FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view projects" ON public.projects;
CREATE POLICY "Users can view projects" ON public.projects FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Users can create projects" ON public.projects;
CREATE POLICY "Users can create projects" ON public.projects FOR INSERT TO authenticated WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "Project owners can update projects" ON public.projects;
CREATE POLICY "Project owners can update projects" ON public.projects FOR UPDATE TO authenticated USING (auth.uid() = owner_id);

DROP POLICY IF EXISTS "Owners and applicants can view contributions" ON public.contributions;
CREATE POLICY "Owners and applicants can view contributions" ON public.contributions FOR SELECT TO authenticated
USING (auth.uid() = user_id OR EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.owner_id = auth.uid()));

DROP POLICY IF EXISTS "Users can submit contribution requests" ON public.contributions;
CREATE POLICY "Users can submit contribution requests" ON public.contributions FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Project owners can decide contributions" ON public.contributions;
CREATE POLICY "Project owners can decide contributions" ON public.contributions FOR UPDATE TO authenticated
USING (EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.owner_id = auth.uid()));

DROP POLICY IF EXISTS "Users can view their own points log" ON public.points_log;
CREATE POLICY "Users can view their own points log" ON public.points_log FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view curriculum posts" ON public.curriculum_posts;
CREATE POLICY "Users can view curriculum posts" ON public.curriculum_posts FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Only faculty can manage curriculum posts" ON public.curriculum_posts;
CREATE POLICY "Only faculty can manage curriculum posts" ON public.curriculum_posts FOR INSERT TO authenticated
WITH CHECK (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role = 'faculty'));

DROP POLICY IF EXISTS "Users can view own reports" ON public.reports;
CREATE POLICY "Users can view own reports" ON public.reports FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can submit reports" ON public.reports;
CREATE POLICY "Users can submit reports" ON public.reports FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

-- BASE FUNCTIONS & TRIGGERS
CREATE OR REPLACE FUNCTION public.check_self_vote()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE v_author_id UUID;
BEGIN
    IF NEW.target_type = 'question' THEN
        SELECT author_id INTO v_author_id FROM public.questions WHERE id = NEW.target_id;
    ELSIF NEW.target_type = 'answer' THEN
        SELECT author_id INTO v_author_id FROM public.answers WHERE id = NEW.target_id;
    END IF;
    IF v_author_id IS NOT NULL AND v_author_id = NEW.user_id THEN
        RAISE EXCEPTION 'Self-voting is strictly prohibited.';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_check_self_vote ON public.votes;
CREATE TRIGGER trg_check_self_vote BEFORE INSERT ON public.votes FOR EACH ROW EXECUTE FUNCTION public.check_self_vote();

CREATE OR REPLACE FUNCTION public.award_user_points(p_user_id UUID, p_action TEXT, p_points INTEGER)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
    v_today_start TIMESTAMPTZ := date_trunc('day', NOW());
    v_points_today INTEGER := 0;
    v_allowable_points INTEGER := 0;
    v_new_total INTEGER := 0;
    v_already_awarded BOOLEAN := FALSE;
BEGIN
    SELECT points INTO v_new_total FROM public.users WHERE id = p_user_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'User profile not found.'; END IF;

    SELECT EXISTS (
        SELECT 1 FROM public.points_log WHERE user_id = p_user_id AND action = p_action
    ) INTO v_already_awarded;

    IF v_already_awarded THEN
        SELECT points INTO v_new_total FROM public.users WHERE id = p_user_id;
        SELECT COALESCE(SUM(points), 0) INTO v_points_today FROM public.points_log WHERE user_id = p_user_id AND created_at >= v_today_start;
        RETURN jsonb_build_object('awarded', 0, 'requested', p_points, 'points_today', v_points_today, 'daily_cap', 100, 'total_points', v_new_total, 'duplicate', true);
    END IF;

    SELECT COALESCE(SUM(points), 0) INTO v_points_today FROM public.points_log WHERE user_id = p_user_id AND created_at >= v_today_start;
    IF v_points_today >= 100 THEN v_allowable_points := 0;
    ELSE v_allowable_points := LEAST(p_points, 100 - v_points_today); END IF;

    IF v_allowable_points > 0 THEN
        INSERT INTO public.points_log (user_id, action, points) VALUES (p_user_id, p_action, v_allowable_points);
        UPDATE public.users SET points = points + v_allowable_points WHERE id = p_user_id RETURNING points INTO v_new_total;
    ELSE
        SELECT points INTO v_new_total FROM public.users WHERE id = p_user_id;
    END IF;

    RETURN jsonb_build_object('awarded', v_allowable_points, 'requested', p_points, 'points_today', v_points_today + v_allowable_points, 'daily_cap', 100, 'total_points', v_new_total, 'duplicate', false);
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    INSERT INTO public.users (id, display_name, role, college, points)
    VALUES (
        NEW.id,
        COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1), 'Student'),
        COALESCE(NEW.raw_app_meta_data->>'role', 'student'),
        COALESCE(NEW.raw_user_meta_data->>'college', 'Indian Institute of Technology'),
        0
    ) ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE OR REPLACE VIEW public.anonymous_questions AS
SELECT id, text, spoken_answer, steps, refresher, subject, concept, root_cause, resolution_status, college, published_at, created_at
FROM public.questions WHERE visibility = 'anonymous' AND is_hidden = false AND report_count < 3;

-- ============================================================
-- 2. AI RATE LIMITS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.ai_rate_limits (
    key TEXT PRIMARY KEY,
    window_started_at TIMESTAMPTZ NOT NULL,
    request_count INTEGER NOT NULL CHECK (request_count >= 0)
);

CREATE INDEX IF NOT EXISTS idx_ai_rate_limits_window ON public.ai_rate_limits(window_started_at);
ALTER TABLE public.ai_rate_limits ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.consume_ai_rate_limit(
    p_key TEXT,
    p_window_seconds INTEGER,
    p_max_requests INTEGER
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_count INTEGER;
    v_window_started_at TIMESTAMPTZ;
BEGIN
    IF p_key IS NULL OR p_window_seconds < 1 OR p_max_requests < 1 THEN
        RAISE EXCEPTION 'Invalid rate limit parameters.';
    END IF;

    INSERT INTO public.ai_rate_limits (key, window_started_at, request_count)
    VALUES (p_key, NOW(), 1)
    ON CONFLICT (key) DO UPDATE
    SET window_started_at = CASE
            WHEN public.ai_rate_limits.window_started_at <= NOW() - make_interval(secs => p_window_seconds) THEN NOW()
            ELSE public.ai_rate_limits.window_started_at
        END,
        request_count = CASE
            WHEN public.ai_rate_limits.window_started_at <= NOW() - make_interval(secs => p_window_seconds) THEN 1
            ELSE public.ai_rate_limits.request_count + 1
        END
    RETURNING request_count, window_started_at INTO v_count, v_window_started_at;

    DELETE FROM public.ai_rate_limits WHERE window_started_at < NOW() - INTERVAL '1 day';

    RETURN jsonb_build_object(
        'allowed', v_count <= p_max_requests,
        'remaining', GREATEST(0, p_max_requests - v_count),
        'reset_at', v_window_started_at + make_interval(secs => p_window_seconds)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.consume_ai_rate_limit(TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_ai_rate_limit(TEXT, INTEGER, INTEGER) TO service_role;

-- ============================================================
-- 3. RAG CORE TABLES & SEED DATA
-- ============================================================
CREATE TABLE IF NOT EXISTS public.subjects (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code            TEXT NOT NULL UNIQUE,
    name            TEXT NOT NULL,
    short_name      TEXT NOT NULL,
    semester        SMALLINT NOT NULL,
    scheme          TEXT NOT NULL DEFAULT '2022',
    description     TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subjects_code   ON public.subjects(code);
CREATE INDEX IF NOT EXISTS idx_subjects_scheme ON public.subjects(scheme);

INSERT INTO public.subjects (code, name, short_name, semester, scheme) VALUES
    ('BMATS101', 'Mathematics for CSE Stream-I',           'M1',  1, '2022'),
    ('BMATS201', 'Mathematics for CSE Stream-II',          'M2',  2, '2022'),
    ('BCS301',   'Mathematics for Computer Science',        'M3',  3, '2022'),
    ('BCS405A',  'Discrete Mathematical Structures',        'DMS', 4, '2022'),
    ('BCS304',   'Data Structures and Applications',        'DSA', 3, '2022'),
    ('BCS502',   'Computer Networks',                       'CN',  5, '2022'),
    ('BCS503',   'Theory of Computation',                   'TOC', 5, '2022')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.branch_subject_map (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_id      UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
    branch          TEXT NOT NULL CHECK (branch IN ('CSE', 'CSE-AIML')),
    CONSTRAINT uq_branch_subject UNIQUE (subject_id, branch)
);

CREATE INDEX IF NOT EXISTS idx_bsm_subject ON public.branch_subject_map(subject_id);
CREATE INDEX IF NOT EXISTS idx_bsm_branch  ON public.branch_subject_map(branch);

INSERT INTO public.branch_subject_map (subject_id, branch)
SELECT s.id, b.branch
FROM   public.subjects s
CROSS  JOIN (VALUES ('CSE'), ('CSE-AIML')) AS b(branch)
WHERE  s.scheme = '2022'
ON CONFLICT (subject_id, branch) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.documents (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_id      UUID NOT NULL REFERENCES public.subjects(id) ON DELETE RESTRICT,
    storage_path    TEXT NOT NULL UNIQUE,
    original_name   TEXT NOT NULL,
    file_size_bytes BIGINT,
    doc_type        TEXT NOT NULL CHECK (doc_type IN ('syllabus', 'notes', 'model_qp', 'pyq', 'other')),
    module_number   SMALLINT,
    scheme          TEXT NOT NULL DEFAULT '2022',
    uploaded_by     UUID REFERENCES public.users(id) ON DELETE SET NULL,
    status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'done', 'failed')),
    error_message   TEXT,
    total_pages     INTEGER,
    total_chunks    INTEGER,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    processed_at    TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_documents_subject    ON public.documents(subject_id);
CREATE INDEX IF NOT EXISTS idx_documents_status     ON public.documents(status);
CREATE INDEX IF NOT EXISTS idx_documents_scheme     ON public.documents(scheme);
CREATE INDEX IF NOT EXISTS idx_documents_doc_type   ON public.documents(doc_type);

CREATE TABLE IF NOT EXISTS public.chunks (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id     UUID NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
    subject_id      UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
    content         TEXT NOT NULL,
    content_tokens  INTEGER,
    page_number     INTEGER,
    module_number   SMALLINT,
    chunk_index     INTEGER NOT NULL,
    subject_code    TEXT NOT NULL,
    scheme          TEXT NOT NULL DEFAULT '2022',
    doc_type        TEXT NOT NULL,
    embedding_model TEXT,
    embedding_dim   INTEGER,
    embedding       vector(768),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chunks_document     ON public.chunks(document_id);
CREATE INDEX IF NOT EXISTS idx_chunks_subject      ON public.chunks(subject_id);
CREATE INDEX IF NOT EXISTS idx_chunks_subject_code ON public.chunks(subject_code);
CREATE INDEX IF NOT EXISTS idx_chunks_scheme       ON public.chunks(scheme);
CREATE INDEX IF NOT EXISTS idx_chunks_embedding_hnsw
    ON public.chunks USING hnsw (embedding vector_cosine_ops)
    WITH (m = 16, ef_construction = 64);

CREATE TABLE IF NOT EXISTS public.ingestion_jobs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id     UUID NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
    triggered_by    UUID REFERENCES public.users(id) ON DELETE SET NULL,
    status          TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed')),
    attempt_number  SMALLINT NOT NULL DEFAULT 1,
    started_at      TIMESTAMPTZ,
    finished_at     TIMESTAMPTZ,
    error_message   TEXT,
    chunks_created  INTEGER,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ingestion_jobs_document ON public.ingestion_jobs(document_id);
CREATE INDEX IF NOT EXISTS idx_ingestion_jobs_status   ON public.ingestion_jobs(status);

-- RAG Vector Search RPC
CREATE OR REPLACE FUNCTION public.match_chunks(
    p_query_embedding   vector(768),
    p_subject_code      TEXT,
    p_scheme            TEXT DEFAULT '2022',
    p_module_number     SMALLINT DEFAULT NULL,
    p_match_count       INTEGER DEFAULT 6,
    p_min_similarity    FLOAT DEFAULT 0.35
)
RETURNS TABLE (
    id              UUID,
    document_id     UUID,
    subject_code    TEXT,
    content         TEXT,
    page_number     INTEGER,
    module_number   SMALLINT,
    doc_type        TEXT,
    original_name   TEXT,
    similarity      FLOAT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF p_query_embedding IS NULL THEN
        RAISE EXCEPTION 'query_embedding must not be NULL';
    END IF;
    IF p_subject_code IS NULL OR LENGTH(TRIM(p_subject_code)) = 0 THEN
        RAISE EXCEPTION 'subject_code must not be empty';
    END IF;
    IF p_match_count < 1 OR p_match_count > 50 THEN
        RAISE EXCEPTION 'match_count must be between 1 and 50';
    END IF;

    RETURN QUERY
    SELECT
        c.id,
        c.document_id,
        c.subject_code,
        c.content,
        c.page_number,
        c.module_number,
        c.doc_type,
        d.original_name,
        1 - (c.embedding <=> p_query_embedding) AS similarity
    FROM   public.chunks c
    JOIN   public.documents d ON d.id = c.document_id
    WHERE  c.subject_code = p_subject_code
      AND  c.scheme       = p_scheme
      AND  d.status       = 'done'
      AND  c.embedding IS NOT NULL
      AND  (p_module_number IS NULL OR c.module_number = p_module_number)
      AND  (1 - (c.embedding <=> p_query_embedding)) >= p_min_similarity
    ORDER BY c.embedding <=> p_query_embedding
    LIMIT  p_match_count;
END;
$$;

REVOKE ALL ON FUNCTION public.match_chunks(vector, TEXT, TEXT, SMALLINT, INTEGER, FLOAT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.match_chunks(vector, TEXT, TEXT, SMALLINT, INTEGER, FLOAT) TO service_role;

-- ============================================================
-- 4. RAG RLS POLICIES
-- ============================================================
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Anyone can read subjects" ON public.subjects;
CREATE POLICY "Anyone can read subjects" ON public.subjects FOR SELECT TO anon, authenticated USING (true);

ALTER TABLE public.branch_subject_map ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Anyone can read branch_subject_map" ON public.branch_subject_map;
CREATE POLICY "Anyone can read branch_subject_map" ON public.branch_subject_map FOR SELECT TO anon, authenticated USING (true);

ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can read documents" ON public.documents;
CREATE POLICY "Authenticated users can read documents" ON public.documents FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Faculty can insert documents" ON public.documents;
CREATE POLICY "Faculty can insert documents" ON public.documents FOR INSERT TO authenticated
WITH CHECK (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role = 'faculty'));

DROP POLICY IF EXISTS "Faculty can update documents" ON public.documents;
CREATE POLICY "Faculty can update documents" ON public.documents FOR UPDATE TO authenticated
USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role = 'faculty'));

DROP POLICY IF EXISTS "Faculty can delete documents" ON public.documents;
CREATE POLICY "Faculty can delete documents" ON public.documents FOR DELETE TO authenticated
USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role = 'faculty'));

ALTER TABLE public.chunks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can read chunks" ON public.chunks;
CREATE POLICY "Authenticated users can read chunks" ON public.chunks FOR SELECT TO authenticated USING (true);

ALTER TABLE public.ingestion_jobs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Faculty can view ingestion jobs" ON public.ingestion_jobs;
CREATE POLICY "Faculty can view ingestion jobs" ON public.ingestion_jobs FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role = 'faculty'));

DROP POLICY IF EXISTS "Faculty can insert ingestion jobs" ON public.ingestion_jobs;
CREATE POLICY "Faculty can insert ingestion jobs" ON public.ingestion_jobs FOR INSERT TO authenticated
WITH CHECK (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role = 'faculty'));
