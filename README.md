# GEO Radar — Generative Engine Optimization Visibility Engine

AI-powered visibility intelligence platform tracking **Pilgrim** (`discoverpilgrim.com`) across generative AI answers, real Reddit buyer discussions, citation domains, opportunity gaps, and compliance-checked GEO content drafts in the Indian hair-fall & hair-growth category.

## Live Deployment

| Service | URL |
|---------|-----|
| **Live Dashboard (Vercel)** | https://geo-radar-rust.vercel.app |
| **Live API (Render)** | https://geo-radar-n3z3.onrender.com |
| **API Docs (Swagger)** | https://geo-radar-n3z3.onrender.com/docs |
| **Health Check** | https://geo-radar-n3z3.onrender.com/api/health |

## Architecture

```
Pilgrim_Assessment/
├── backend/
│   ├── app/
│   │   ├── api/routes/      # FastAPI REST endpoints
│   │   ├── core/            # Config (URL normalization), DB engine, logging, errors
│   │   ├── models/          # 11 SQLAlchemy 2.x models (PostgreSQL & SQLite compatible)
│   │   ├── schemas/         # Pydantic v2 request/response schemas
│   │   └── services/
│   │       ├── ingestion/   # PRAW OAuth -> public .json -> Arctic Shift fallback
│   │       ├── clustering.py # TF-IDF cosine clustering + Gemini canonicalization
│   │       ├── sov.py       # Multi-model SoV benchmarking + citation extraction
│   │       ├── content.py   # Opportunity scoring + 3 publish-ready Markdown drafts
│   │       └── compliance.py # 2-layer medical claims linter + auto-rewrite loop
│   ├── migrations/          # Alembic migrations (Postgres & SQLite batch mode)
│   ├── scripts/
│   │   ├── seed.py          # Idempotent brand (6) + benchmark question (25) seeder
│   │   └── run_pipeline.py  # CLI runner (--step all|ingest|cluster|sov|content)
│   └── tests/               # Pytest unit & API integration tests
├── output/
│   ├── questions.csv        # Top 30 clustered buyer questions (real Reddit URLs)
│   ├── share_of_voice.csv   # Append-only multi-model SoV history
│   └── content/             # 3 compliance-passed publish-ready Markdown drafts
├── .github/workflows/
│   └── weekly-pipeline.yml  # Scheduled weekly Monday 06:00 UTC + manual dispatch
├── render.yaml              # Render web service deployment blueprint
└── frontend/                # Next.js 14 App Router dashboard
```

## Quick Start (Backend)

### Windows (PowerShell)

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

# Configure backend/.env with DATABASE_URL, GEMINI_API_KEY, OPENROUTER_API_KEY
# (optional: REDDIT_CLIENT_ID, REDDIT_CLIENT_SECRET, PIPELINE_SECRET)

# Run migrations & idempotent seed
alembic upgrade head
python -m scripts.seed

# Run full pipeline (or individual steps)
python -m scripts.run_pipeline --step all
# python -m scripts.run_pipeline --step ingest
# python -m scripts.run_pipeline --step cluster
# python -m scripts.run_pipeline --step sov
# python -m scripts.run_pipeline --step content

# Start API server
uvicorn app.main:app --reload --port 8000
```

## Environment Variables (`backend/.env`)

| Variable | Description |
|----------|-------------|
| `DATABASE_URL` | PostgreSQL connection string (Supabase/Render compatible; auto-normalizes `postgresql://` → `postgresql+psycopg://`) |
| `GEMINI_API_KEY` | Google Gemini API key (used for clustering canonicalization, SoV, content generation, and LLM compliance review) |
| `OPENROUTER_API_KEY` | OpenRouter API key (used via OpenAI SDK for the second SoV model) |
| `REDDIT_CLIENT_ID` / `REDDIT_CLIENT_SECRET` | Optional official Reddit OAuth credentials (if unset or `.json` returns 403, automatically falls back to Arctic Shift public archive API) |
| `PIPELINE_SECRET` | Optional shared secret required as `X-Pipeline-Secret` header on `POST /api/pipeline/*` |
| `FRONTEND_ORIGIN` | Allowed CORS origin (default `http://localhost:3000`) |

> **Tip:** If your Supabase password contains special characters like `@`, URL-encode `@` as `%40` and omit the template `[` `]` brackets around the password when pasting `DATABASE_URL` into Render or GitHub Secrets.

## REST API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/health` | Health + DB connectivity check |
| `GET` | `/api/overview` | Aggregate counts, Pilgrim SoV %, brand SoV breakdown, subreddit counts, last run |
| `GET` | `/api/brands` | Tracked brands (Pilgrim + 5 competitors) |
| `GET` | `/api/benchmark-questions` | Fixed 25 benchmark buyer questions |
| `GET` | `/api/source-posts` | Deduplicated ingested Reddit posts |
| `GET` | `/api/questions` / `/api/questions/{id}` | Top 30 question clusters + member Reddit threads |
| `GET` | `/api/sov/summary` | Brand SoV, average rank, sentiment, and run history per model |
| `GET` | `/api/sov/citations` | Extracted citations and top cited domains |
| `GET` | `/api/sov/answers` | Stored model answers with detected mentions & citations |
| `GET` | `/api/opportunities` | Ranked opportunities (Reddit demand × Pilgrim SoV gap) |
| `GET` | `/api/content` / `/api/content/{id}` | Generated drafts + 2-layer `ComplianceCheck` audit logs |
| `GET` | `/api/pipeline-runs` | Pipeline execution history |
| `POST` | `/api/pipeline/run-all` | Trigger full pipeline (protected by `X-Pipeline-Secret` when set) |
| `POST` | `/api/pipeline/{ingest\|cluster\|sov\|content}` | Trigger individual pipeline step |

## Live Pipeline Outputs & Compliance

- **No fabricated/mock data:** All Reddit posts, clusters, answers, citations, CSVs, and drafts come strictly from live API calls persisted in PostgreSQL.
- **CSV contracts:**
  - `output/questions.csv`: `group_id,question,mentions,latest_date,example_urls` (30 rows, `YYYY-MM-DD`, `|`-separated real Reddit URLs)
  - `output/share_of_voice.csv`: `run_date,model,brand,answers_mentioning,total_questions` (append-only, 12 rows per full run)
- **Zero medical claims:** Every draft in `output/content/` passes a deterministic regex blocklist + Gemini cosmetic-safety review with automatic cosmetic-safe rewriting.
- **Model notes (Dec 2026):** `gemini-2.5-flash` and `meta-llama/llama-3.3-70b-instruct:free` returned HTTP 404 from their respective APIs, so the engine uses live `gemini-3.5-flash-lite` (attempting Google Search Grounding first and transparently recording `429` fallback metadata if grounding quota is unavailable) and OpenRouter `nvidia/nemotron-3-ultra-550b-a55b:free`.

## Tests

```powershell
cd backend
.\.venv\Scripts\pytest.exe -v
```

See [BUILD_LOG.md](BUILD_LOG.md) for full verification results and counts.
