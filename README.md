# TUTO — AI-Powered VTU Engineering Learning Platform

> *"Learning gets easier when confusion is visible."*

**TUTO** is a full-stack, voice-first academic learning platform built for college students and faculty (specialized for the **VTU 2022 Scheme** engineering curriculum). Students can ask academic doubts privately, get step-by-step RAG-grounded explanations tailored to university exam marks, upload notes/PDFs/images into a Smart Digital Notebook, prepare for exams with **Rush Hours** (PYQ frequency bank + AI rubric grader), and post doubts anonymously to peers. Faculty receive privacy-preserving concept-confusion telemetry without exposing student identities.

---

## Key Features

### 1. VTU AI Tutor (`/app/tutor`)
- **RAG-Grounded Academic Answers:** Retrieves context from verified VTU 2022 Scheme syllabus materials, textbooks, and notes stored in Supabase (`pgvector` + `gemini-embedding-2`) before generating answers via Google Gemini (`@google/genai`).
- **VTU Examination Answer Modes:** Dynamically adapts answer depth and structure for **2, 5, 6, 8, and 10 Marks** questions, including estimated mark distributions and `quick_revision` takeaways/mnemonics.
- **Socratic Voice & Interactive Steps:** Step-by-step derivations with delimiter-safe **KaTeX** LaTeX rendering, visual flowcharts, and browser Web Speech API voice playback/recognition.
- **Citation Transparency:** Displays verified VTU syllabus/document citations alongside answers.

### 2. Smart Digital Notebook (`/app/notebook`)
- **Multi-Format Upload & AI Extraction (`/api/pdf/analyze`):** Upload **PDFs (`.pdf`)**, **Images (`.png`, `.jpg`, `.jpeg`, `.webp`)**, or **Text/Markdown (`.txt`, `.md`)**. Uses `pdf-parse` for text-layer extraction and **Gemini Multimodal Vision** for scanned notes/images to generate structured summaries, concept invariants, step-by-step proofs, and flashcards.
- **Interactive Live Teacher Workspace:** Draw, highlight, or circle equations directly on documents using the interactive canvas, then trigger Gemini reasoning with synchronized audio explanations.
- **Ruled Paper & Formula Editor:** Write, preview, and organize study pages with KaTeX math support and one-click pinning from the AI Tutor or Rush Hours.

### 3. Rush Hours — VTU Exam Prep (`/app/rush-hours`)
- **PYQ Question Bank & Frequency Tracking:** Filter high-frequency VTU Previous Year Questions by subject (e.g., `BCS503`, `BCS502`, `BCS501`, `BCS301`), module (1–5), and marks scheme (`2M`–`10M`), with one-click **"Solve in AI Tutor"** and **"Pin to Notebook"**.
- **Exam Night Revision Sheets:** Module-by-module high-yield KaTeX formulas and exam-night takeaways.
- **Smart Practice Test & AI Rubric Grader (`/api/rush-hours/grade`):** Write exam answers and receive automated VTU-style rubric grading (marks awarded, letter grade, criterion-by-criterion breakdown, and missing points for full marks).
- **Past Paper Extractor (`/api/rush-hours/extract`):** Upload VTU semester question paper PDFs or photos to automatically extract and categorize questions into the bank.

### 4. Anonymous Community & Cross-College Projects (`/app/community`, `/app/projects`)
- **Identity-Stripped Campus Feed:** Students can publish doubts anonymously without exposing personal identity or PII.
- **Peer & Faculty Answers:** Upvotes with self-vote prevention, faculty verification badges, and automated profanity/report moderation.
- **Cross-College Project Hub:** Discover projects, filter by tags/colleges, and submit collaboration requests.

### 5. Faculty Pulse & Confusion Telemetry (`/app/faculty`, `/app/confusion`, `/app/outcomes`)
- **Privacy-Preserving Analytics:** Aggregates concept confusion clusters with a configurable `MIN_CLUSTER` threshold (default `3`), ensuring zero student PII exposure.
- **Curriculum Updates & Micro-Lessons:** Faculty can draft targeted clarifications and track resolution outcomes (`Helped` vs. `Still Stuck`).

### 6. Gamification & Leaderboards (`/app/rewards`, `/leaderboard`)
- Transactional points ledger with a daily cap (`100 pts/day`), college/national leaderboards, and earned academic badges.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Framework** | Next.js 15 (App Router, TypeScript, Server API Route Handlers) |
| **Frontend & Styling** | React 18, Tailwind CSS, GSAP, Motion, Lucide Icons |
| **Math & Diagrams** | KaTeX (`$...$`, `$$...$$`, `\(...\)`, `\[...\]`) |
| **AI & Multimodal** | Google Gemini Developer API (`@google/genai`) |
| **PDF & Document Parsing** | `pdf-parse` + Gemini Multimodal Vision OCR |
| **Database & Vector Search** | Supabase PostgreSQL, `pgvector` (768-dim HNSW), Row Level Security (RLS) |
| **Speech** | Browser Web Speech API (Synthesis & Recognition) |

---

## Getting Started

### Prerequisites
- **Node.js** v20+
- **npm** v10+
- A **Google Gemini API Key** from [Google AI Studio](https://aistudio.google.com/apikey)
- A **Supabase Project** (optional for local in-memory dev/test mode; required for cloud persistence & pgvector RAG)

### 1. Clone & Install
```bash
git clone https://github.com/yusuf7899-alt/demo-tutor-.git
cd demo-tutor-
npm install
```

### 2. Environment Variables
Copy `.env.example` to `.env.local` and fill in your credentials (never commit `.env.local`):
```bash
cp .env.example .env.local
```

| Variable | Description | Example / Default |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase Project URL | `https://your-project.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon / publishable key | `sb_publishable_...` |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key (server-only) | `sb_secret_...` |
| `GEMINI_API_KEY` | Google Gemini API key (server-only) | `AIza...` / `AQ...` |
| `GEMINI_MODEL` | Primary Gemini generation model | `gemini-3.5-flash` / `gemini-3.5-flash-lite` |
| `GEMINI_FALLBACK_MODEL` | Fallback model on 429/503 capacity limits | `gemini-3.5-flash-lite` |
| `GEMINI_EMBEDDING_MODEL` | Embedding model for RAG | `gemini-embedding-2` |
| `GEMINI_EMBEDDING_DIM` | Embedding vector dimension | `768` |
| `MIN_CLUSTER` | Minimum cluster size for Faculty Pulse | `3` |

### 3. Database Setup (Supabase)
Apply the schema in the Supabase SQL Editor or via Supabase CLI:
- Fresh setup: `supabase/fresh_project_setup.sql`
- Incremental migrations: `supabase/migrations/`

### 4. Run Locally
```bash
# Start development server
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

```bash
# Type check
npx tsc --noEmit

# Production build
npm run build
npm start
```

---

## Testing

Run the automated backend and API route test suites:
```bash
npm test
```
This runs `scripts/test-runner.mjs` (12 unit/domain tests) and `scripts/test-api-routes.mjs` (12 API integration tests) covering moderation, Gemini intent/key validation, gamification caps, privacy isolation, self-vote prevention, and faculty pulse thresholds.

---

## Project Structure

```text
├── src/
│   ├── app/
│   │   ├── page.tsx                  # Editorial landing page
│   │   ├── app/                      # Authenticated / preview workspace shell
│   │   │   ├── tutor/                # VTU AI Tutor
│   │   │   ├── notebook/             # Smart Digital Notebook
│   │   │   ├── rush-hours/           # Rush Hours (PYQ Bank, Revision, AI Grader)
│   │   │   ├── community/            # Anonymous Learning Community
│   │   │   ├── projects/             # Cross-College Projects
│   │   │   ├── faculty/              # Faculty Dashboard & Pulse
│   │   │   ├── confusion/            # Confusion Map
│   │   │   ├── concepts/             # Concept Clusters
│   │   │   ├── lessons/              # Micro Lessons
│   │   │   └── rewards/              # Points & Leaderboards
│   │   └── api/                      # Next.js API Route Handlers
│   │       ├── tutor/                # ask, chat, clarify, history
│   │       ├── pdf/analyze/          # Multi-format PDF/Image/Text AI analyzer
│   │       ├── rush-hours/           # extract & grade endpoints
│   │       ├── community/            # posts, replies, upvote
│   │       ├── solve/                # Core Gemini doubt solver
│   │       ├── questions/            # Private & anonymous doubt lifecycle
│   │       ├── answers/              # Peer answers & faculty verification
│   │       ├── projects/             # Cross-college collaboration
│   │       ├── pulse/                # Faculty confusion telemetry
│   │       └── rag/ingest/           # VTU syllabus/material ingestion
│   ├── components/                   # UI components (MathStepRenderer, PdfTutorWorkspace, etc.)
│   ├── lib/                          # AI engine, RAG retrieval, Supabase clients, auth, rate limiter
│   ├── services/                     # Client service layer
│   └── styles/                       # Design tokens, editorial & app CSS
├── supabase/                         # SQL schemas and migrations
└── scripts/                          # Test runners, VTU RAG ingestion & verification scripts
```

---

## License

ISC
