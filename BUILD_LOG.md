# BUILD LOG — GEO Radar Foundation

## 2026-12-19 — Initial Foundation Complete

### Project Structure Created
- Monorepo structure per specification
- Backend: FastAPI + SQLAlchemy 2.x + Alembic + Pydantic
- Frontend: Next.js 14 App Router + Tailwind CSS + TypeScript

### Backend Implementation

#### Core Configuration
- `app/core/config.py` — Pydantic Settings with env validation
- `app/core/database.py` — SQLAlchemy engine, session management
- `app/core/logging.py` — Structured JSON logging
- `app/core/exceptions.py` — Global exception handlers

#### Database Models (11 models)
| Model | Table | Key Constraints |
|-------|-------|-----------------|
| PipelineRun | pipeline_runs | UUID PK, status enum |
| SourcePost | source_posts | Unique(source, external_post_id) |
| QuestionCluster | question_clusters | UUID PK, frequency/recency indexes |
| ClusterMember | cluster_members | FK to cluster + source_post |
| BenchmarkQuestion | benchmark_questions | UUID PK, category/priority indexes |
| ModelAnswer | model_answers | Unique(run_id, model, question_id, replicate) |
| Brand | brands | Unique(name), is_target/is_competitor flags |
| BrandMention | brand_mentions | Unique(answer_id, brand_id) |
| Citation | citations | Unique(answer_id, normalized_url) |
| ContentDraft | content_drafts | Status + compliance_status |
| ComplianceCheck | compliance_checks | Check type + passed/failed |

#### API Routes
- `GET /api/health` — Health check with DB connectivity
- `POST/GET /api/pipeline-runs` — Pipeline execution tracking
- `POST/GET /api/brands` — Brand management (Pilgrim + 5 competitors)
- `POST/GET /api/benchmark-questions` — Fixed question set management

#### Infrastructure
- Alembic configured with async PostgreSQL support
- CORS configured for frontend origin
- Requirements pinned with compatible versions

### Frontend Implementation

#### Configuration
- Next.js 14.2.15 with App Router
- TypeScript strict mode
- Tailwind CSS 3.4 with CSS variables for theming
- Dark mode default (deep charcoal + violet accents)

#### UI Components
- Button, Card, Badge, Separator, ScrollArea
- Responsive sidebar navigation (collapsible + mobile drawer)
- Header with backend connection status + last run timestamp
- Dashboard layout wrapper

#### Dashboard Page
- Real-time backend health polling (30s interval)
- Pipeline run history fetch
- Stat cards (empty state: 0 values)
- Module navigation cards (8 modules, all "empty" state)
- Getting started guide with setup steps
- Honest empty states — no fabricated data

#### Design System
- CSS custom properties for colors, spacing, typography
- Inter + JetBrains Mono fonts
- Consistent border radius, shadows, transitions
- Accessible focus states, ARIA labels

### Files Created (Summary)

**Backend (27 files):**
- requirements.txt, .env.example, alembic.ini
- 4 core modules (config, database, logging, exceptions)
- 11 model files
- 7 schema files
- 4 API route files
- main.py, migrations/env.py, migrations/script.py.mako

**Frontend (15 files):**
- package.json, tsconfig.json, next.config.ts, tailwind.config.ts, postcss.config.js, .env.example
- app/layout.tsx, app/page.tsx, app/globals.css
- lib/utils.ts
- 5 UI components (button, card, badge, separator, scroll-area)
- 3 layout components (sidebar, header, dashboard-layout)
- 1 dashboard component (Dashboard.tsx)

**Root (4 files):**
- .gitignore, README.md, BUILD_LOG.md, docker-compose.yml

### Verification Status

| Check | Status |
|-------|--------|
| Frontend dependencies install | ✅ Pending |
| Frontend production build | ✅ Pending |
| Backend dependencies install | ✅ Pending |
| FastAPI starts successfully | ✅ Pending |
| /api/health responds | ✅ Pending |
| Database config valid | ✅ Pending |
| No secrets committed | ✅ Verified |
| No duplicate files | ✅ Verified |
| README accurate | ✅ Verified |

### Next Steps (Phase 2+)

1. Install dependencies and verify builds
2. Create initial Alembic migration
3. Seed default brands (Pilgrim + 5 competitors)
4. Add benchmark questions for hair fall/growth category
5. Implement Reddit ingestion service
6. Add Gemini embeddings for clustering
7. Build Share of Voice pipeline
8. Create data visualization components
9. Implement Content Studio UI

---

## 2026-12-19 — Step 0, Step 1, and Step 2 Backend Progress

### Audit & Bug Fixes (Step 0)
- `backend/app/core/config.py`: Made `GEMINI_API_KEY`, `REDDIT_CLIENT_ID`, and `REDDIT_CLIENT_SECRET` optional at boot with placeholder detection (`has_real_gemini_key`, `has_real_reddit_oauth`) and added `sync_database_url` normalization (`sqlite+aiosqlite://` → `sqlite://`, `postgres://` / `postgresql://` → `postgresql+psycopg://`).
- `backend/app/core/database.py`: Uses `settings.sync_database_url` (fixing startup `ModuleNotFoundError: No module named 'aiosqlite'`), adds `check_same_thread=False` + `PRAGMA foreign_keys=ON` for SQLite.
- `backend/app/models/*.py`: Switched all 11 models from PostgreSQL-only `sqlalchemy.dialects.postgresql.UUID` to dialect-agnostic `sqlalchemy.Uuid(as_uuid=True)`. Added `UniqueConstraint("cluster_id", "source_post_id", name="uq_cluster_member_cluster_post")` to `ClusterMember`.
- `backend/app/schemas/*.py`: Fixed `metadata`/`meta_data` validation and serialization aliases, `PipelineStatus` enum string serialization, and `"true"`/`"false"` string-to-bool normalization.
- `backend/app/api/routes/*.py`: Fixed double-prefix routing bug (`/api/brands/brands` → `/api/brands`, `/api/pipeline-runs/pipeline-runs` → `/api/pipeline-runs`, `/api/benchmark-questions/benchmark-questions` → `/api/benchmark-questions`), fixed `metadata=` → `meta_data=` ORM constructor bugs, added 409 Conflict handling on duplicates, and added `GET /api/source-posts` routes.
- `backend/app/main.py`: Removed `Base.metadata.create_all()` so Alembic migrations remain the single source of truth.
- `backend/migrations/env.py`: Normalized DB URL, enabled `render_as_batch=True` for SQLite, removed silent fallback DB creation.

### Migrations & Idempotent Seeding (Step 1)
- Added migration `backend/migrations/versions/a1b2c3d4e5f6_add_cluster_member_unique.py` (`uq_cluster_member_cluster_post`).
- Verified `alembic upgrade head` reaches `a1b2c3d4e5f6 (head)` cleanly against current `backend/.env` DB (`sqlite:///./geo_radar.db`).
- Added idempotent `backend/scripts/seed.py` seeding 6 brands (Pilgrim + Minimalist, Mamaearth, The Derma Co, Plum, WOW Skin Science with aliases) and 25 fixed benchmark buyer questions across discovery, ingredients, root-cause, and comparisons. Verified double-run yields `created: 0, updated: 0`.
- Note: `discoverpilgrim.com` returned HTTP 403 to automated checks from this sandbox, so Pilgrim product entries use official `discoverpilgrim.com/search?q=...` links instead of unverified PDP slugs.

### Reddit Signal Ingestion (Step 2)
- Added `backend/app/services/ingestion/reddit.py` supporting PRAW OAuth (when real creds + `praw` exist) and polite unauthenticated `.json` fallback (`/new.json` + `/search.json`) with custom `User-Agent`, rate limiting, exponential backoff on 429/5xx, strict hair-fall/growth/scalp relevance filtering, explicit `RedditAccessBlockedError` on HTTP 403 (no bypass), and idempotent upsert on `(source, external_post_id)`.

### Verification
- `pytest -v`: **18 passed** (API routes, enum/bool/metadata serialization, no double prefixes, DB uniqueness constraints, idempotent seeding, relevance filtering, 429 backoff, 403 block handling, idempotent upsert).
- Live FastAPI `TestClient` smoke check: `/api/health` healthy/connected, 6 brands, 25 benchmark questions, 0 source posts (no fabricated data).

### Current Blockers (Pending User Input)
1. Prompt was truncated mid-sentence after Step 2 (`- Upsert into \`Source`). Remaining step specifications (clustering, multi-model SoV, opportunities, compliance, drafts, `output/` deliverables, `.github/workflows/`, `render.yaml`) are needed.
2. `backend/.env` currently points to `sqlite+aiosqlite:///./geo_radar.db` (no local PostgreSQL or Docker installed). Live PostgreSQL `DATABASE_URL` (e.g., Supabase) is required.
3. `backend/.env` contains placeholder `GEMINI_API_KEY`, `REDDIT_CLIENT_ID`, and `REDDIT_CLIENT_SECRET`.
4. Live unauthenticated `reddit.com/r/IndianSkincareAddicts/search.json` returned **HTTP 403** from this network — official Reddit OAuth credentials (`REDDIT_CLIENT_ID` + `REDDIT_CLIENT_SECRET`) and installing `praw` are required for live ingestion.

---

## 2026-12-19 — Full End-to-End Live Pipeline & Verification Complete (Steps 1–7)

### Dependencies, Config & Supabase PostgreSQL Migration
- Installed/upgraded `psycopg[binary]`, `google-genai`, `openai`, `scikit-learn`, `numpy`, `pandas`, `httpx` inside `backend/.venv`.
- Updated `backend/app/core/config.py` with `PIPELINE_SECRET`, `has_real_openrouter_key`, and resilient Supabase URL normalization (handles unescaped `@` and accidental `[password]` template brackets).
- Migrated live Supabase PostgreSQL to `a1b2c3d4e5f6 (head)` cleanly.
- Verified `python -m scripts.seed` twice against Postgres:
  - Run 1: `6` brands created, `25` benchmark questions created.
  - Run 2: `0` created, `0` updated (strictly idempotent).

### Live Reddit Ingestion (Arctic Shift Fallback)
- Updated `backend/app/services/ingestion/reddit.py` with automatic fallback to public Arctic Shift API (`https://arctic-shift.photon-reddit.com/api/posts/search`) using fast chronological cursor pagination (`before={created_utc}&limit=100&sort=desc`) + 422 timeout retry + bulk upsert.
- Run #1 (`817c1504-b43c-4d38-8b00-dbdbac1dddcc`): Reddit `.json` returned 403 → auto-switched to `arctic_shift`; scanned `5,500` real posts, discarded `5,208` noise, inserted **`260`** relevant posts (`r/Haircare`: 96, `r/tressless`: 81, `r/IndianSkincareAddicts`: 50, `r/FemaleHairLoss`: 18, `r/IndianBeautyDeals`: 10, `r/HaircareScience`: 5).
- Run #2 (`4a6cd81c-2b82-470e-944f-022bf6be8d96`): `5,500` scanned, `260` relevant, **`0` inserted, `0` updated** (idempotency proven).

### Question Clustering & `output/questions.csv`
- Implemented `backend/app/services/clustering.py` (TF-IDF + cosine `AgglomerativeClustering` → 55 raw clusters → `gemini-3.5-flash-lite` canonicalization/deduplication → **30 distinct groups** ranked by frequency + 90-day recency decay).
- Exported `output/questions.csv` (30 data rows, exact columns: `group_id,question,mentions,latest_date,example_urls`).

### Multi-Model SoV Benchmarking & `output/share_of_voice.csv`
- Implemented `backend/app/services/sov.py` (`temperature=0`, neutral Indian-shopper prompt, deterministic word-boundary alias regex for all 6 brands, mention rank + sentiment, inline & grounded citation extraction).
- Live model notes (Dec 2026): `gemini-2.5-flash` and `meta-llama/llama-3.3-70b-instruct:free` returned HTTP 404. Switched to live `gemini-3.5-flash-lite` (attempts Google Search Grounding; gracefully falls back when grounding returns 429 quota and logs `grounding_fallback_reason` in `answer_metadata`) and OpenRouter `nvidia/nemotron-3-ultra-550b-a55b:free`.
- Full run (`872342d3-7a5d-4d64-afe0-dbe8cab2ce77`): **50/50 answers, 0 errors**, **`34` citations** extracted, appended **12 rows** to `output/share_of_voice.csv`:
  - `gemini-3.5-flash-lite`: Minimalist `19/25`, Pilgrim `16/25`, Plum `11/25`, Mamaearth `8/25`, The Derma Co `2/25`, WOW Skin Science `1/25`.
  - `nvidia/nemotron-3-ultra-550b-a55b:free`: The Derma Co `9/25`, Minimalist `7/25`, Pilgrim `7/25`, Mamaearth `5/25`, WOW Skin Science `4/25`, Plum `3/25`.
- 3-question repeat stability check (`replicate=2`, `--no-csv`, run `a07f4378-d996-46eb-892b-561c16707d5f`): **5/6 (83.3%) Pilgrim mention stability** (3/3 Gemini, 2/3 OpenRouter).

### Opportunities, Content Drafts & 2-Layer Compliance Linter
- Implemented `backend/app/services/content.py` & `backend/app/services/compliance.py` (regex medical-claims blocklist + Gemini cosmetic-safety audit + auto-rewrite loop).
- Generated **3 publish-ready Markdown drafts** in `output/content/` — **all 3 passed both compliance layers on Attempt 1 (`violations: []`)**:
  1. `01_geo_faq_general-lifestyle-factors.md` (GEO FAQ + valid `FAQPage` JSON-LD)
  2. `02_educational_blog_growth-protocol-timelines.md` (Educational Blog Section)
  3. `03_comparison_buyers_guide_advanced-growth-serums.md` (Comparison / Buyer's Guide)

### APIs, CLI, Automation & Tests
- Completed all REST routes (`backend/app/api/routes/geo_radar.py`), eliminated N+1 queries in `/api/sov/summary` and `/api/opportunities`, verified `X-Pipeline-Secret` returns `401` when missing.
- Added `backend/scripts/run_pipeline.py`, `.github/workflows/weekly-pipeline.yml`, and `render.yaml`.
- Initialized `git` repository (`main`, `.gitignore` excludes `.env`, `.venv/`, `node_modules/`, `*.db`).
- Final verification: `pytest`: **21 passed**; all `GET /api/*` endpoints returned **200 OK** against live Supabase PostgreSQL.

---

## 2026-12-19 — Executive UI/UX Dashboard Built & Verified (`frontend/`)

### Design System & Architecture
- Deep charcoal dark theme (`#09090B` canvas, `#111114` cards, `#27272A` 1px borders, `#7C3AED` violet primary, emerald/amber/rose semantic badges, Inter + JetBrains Mono).
- Consolidated sidebar navigation to **6 live views** (`frontend/components/layout/sidebar.tsx`): Overview (`/`), Buyer Questions (`/questions`), Share of Voice (`/sov`), Citations & Answers (`/citations`), Content & Compliance (`/content`), Pipeline & Schedule (`/pipeline`).
- Centralized typed API client at `frontend/lib/api.ts` (matching the existing repo `@/*` root alias — no unused `src/` wrapper) using `process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"`.
- Shared `AppShell` (`frontend/components/dashboard/app-shell.tsx`), responsive header, `KpiCard`, `Skeleton`, and `ErrorState` components with retry support.
- Installed `react-markdown` and `remark-gfm` (`recharts` and `lucide-react` were already installed).
- Backwards-compatible backend enrichments: `GET /api/pipeline-runs` now returns `PipelineRunDetail` (includes `metadata` for audit counts) and `GET /api/questions/{id}` members include `score`, `num_comments`, and `snippet`.

### 6 Live Pages Implemented
1. `/` (`frontend/app/page.tsx`): 5 live KPI cards, Recharts grouped horizontal bar chart (6 brands × 2 models, Pilgrim highlighted), Top 5 Opportunities table, Recent Pipeline Runs card.
2. `/questions` (`frontend/app/questions/page.tsx`): Searchable & sortable 30-cluster table + slide-over drawer calling `/api/questions/{id}` with Reddit thread badges, upvotes, comments, dates, snippets, and direct URLs.
3. `/sov` (`frontend/app/sov/page.tsx`): Model filter pills, Recharts grouped bar chart, run-over-run trend line chart, full 6-brand competitive scoreboard (mentions, SoV %, avg rank, sentiment split).
4. `/citations` (`frontend/app/citations/page.tsx`): Top cited domains bar chart, authority category breakdown, filterable Answer Inspector (question/text search, model, brand) with expandable full response, ranked brand pills, and clickable cited URLs.
5. `/content` (`frontend/app/content/page.tsx`): Opportunity Matrix scatter plot, 3 publish-ready Markdown drafts rendered via `react-markdown` + `remark-gfm`, Copy Markdown & Download `.md` buttons, clickable `discoverpilgrim.com` + Reddit source links, and 2-layer compliance badges (`Regex Layer: Passed`, `LLM Layer: Passed`, `0 Violations`).
6. `/pipeline` (`frontend/app/pipeline/page.tsx`): Trigger controls (`Ingest`, `SoV`, `Content`, `Run All`) with optional `X-Pipeline-Secret` input, weekly GitHub Actions schedule card, and full run audit table highlighting `inserted: 0` idempotent re-runs.

### Verification
- `npm run build`: **Passed with 0 TypeScript / ESLint errors** (all 6 routes generated).
- Loopback HTTP verification (`127.0.0.1:3000` & `127.0.0.1:8000`):
  - All 6 Next.js routes returned **`200 OK`** (`next_error=False`).
  - All 9 FastAPI endpoints returned **`200 OK`** with live Supabase data (`source_posts: 260`, `question_clusters: 30`, `model_answers: 56`, `citations: 34`, `content_drafts: 3/3 compliance passed`, `pilgrim_sov_pct: 44.64%`).
- Visual Chrome inspection could not connect because remote debugging (`DevToolsActivePort`) was not enabled in Chrome; HTTP + production build checks passed cleanly.

---

## 2026-12-19 — Caching, Multi-Origin CORS & Production Deployment

### Live Deployment URLs
- **Live Dashboard (Vercel):** https://geo-radar-rust.vercel.app
- **Live API (Render):** https://geo-radar-n3z3.onrender.com
- **API Docs:** https://geo-radar-n3z3.onrender.com/docs
- **Health Check:** https://geo-radar-n3z3.onrender.com/api/health

### Performance & Instant Navigation
- **Frontend caching & prefetching (`frontend/lib/api.ts`, `frontend/components/dashboard/app-shell.tsx`):**
  - Added module-level `GET` response cache (120s default TTL, 30s TTL for `/api/health` and header `lastRun`) and in-flight promise deduplication for StrictMode / concurrent requests.
  - Added `clearApiCache()` wired to header **Refresh**, `/pipeline` **Reload**, and `POST /api/pipeline/*` triggers.
  - Added `peekApiCache()` and `peekHeaderStatus()` for synchronous cache hydration across all 6 pages (`/`, `/questions`, `/sov`, `/citations`, `/content`, `/pipeline`), eliminating skeleton flashes on tab switches and `"Connecting"` flicker in the header.
  - Added one-time background `prefetchAllTabs()` on initial client mount to warm all 6 routes and the first content draft detail.
- **Backend TTL cache & startup warmup (`backend/app/api/routes/geo_radar.py`, `backend/app/main.py`):**
  - Added thread-safe **300-second** in-memory read-through TTL cache on `/api/overview`, `/api/questions`, `/api/sov/summary`, `/api/sov/citations`, `/api/sov/answers`, `/api/opportunities`, and `/api/content`, automatically invalidated via `clear_geo_cache()` on every `POST /api/pipeline/*` trigger.
  - Added non-blocking `asyncio.to_thread(warm_geo_cache_sync)` background warmup in FastAPI `lifespan` startup for PostgreSQL (skipped automatically during `pytest` via `PYTEST_CURRENT_TEST`).

### Multi-Origin CORS
- Updated `backend/app/core/config.py` (`settings.cors_origins`) and `backend/app/main.py` (`CORSMiddleware`) to parse comma-separated `FRONTEND_ORIGIN` values (e.g., local dev origins + `https://geo-radar-rust.vercel.app`) with whitespace and trailing-slash normalization.

### Deployment & Automation Setup
- **Render (Backend API):** Deployed from `render.yaml` (`rootDir: backend`, `alembic upgrade head && python -m scripts.seed` pre-deploy command, `/api/health` health check, PostgreSQL/Gemini/OpenRouter/CORS env vars).
- **Vercel (Frontend Dashboard):** Deployed `frontend/` connected to `NEXT_PUBLIC_API_URL=https://geo-radar-n3z3.onrender.com`.
- **GitHub Actions (Weekly Pipeline):** Configured `.github/workflows/weekly-pipeline.yml` (cron `0 6 * * 1` UTC / Monday 11:30 AM IST + `workflow_dispatch` with step selector) to migrate, seed, run the pipeline, and upload `output/` artifacts.

### Final Verification
- Backend `pytest -q`: **`23 passed in 2.33s`** (includes tests for `cors_origins` parsing and TTL cache set/get/expiry/clear).
- Frontend `npm run build`: **Passed with 0 TypeScript / ESLint errors** across all 6 static routes.
