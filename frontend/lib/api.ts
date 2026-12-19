export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export interface HealthResponse {
  status: string;
  timestamp: string;
  version: string;
  database: string | null;
  environment: string;
}

export interface BrandSovSummary {
  brand: string;
  is_target: boolean;
  answers_mentioning: number;
  total_answers: number;
  sov_pct: number;
}

export interface PipelineRunBrief {
  id: string;
  status: string;
  started_at: string | null;
  completed_at: string | null;
}

export interface OverviewResponse {
  counts: {
    source_posts: number;
    question_clusters: number;
    benchmark_questions: number;
    model_answers: number;
    citations: number;
    content_drafts: number;
    compliance_passed_drafts: number;
    pipeline_runs: number;
  };
  pilgrim_sov_pct: number;
  brand_sov: BrandSovSummary[];
  subreddits: Record<string, number>;
  last_run: PipelineRunBrief | null;
}

export interface QuestionClusterItem {
  id: string;
  group_id: number | null;
  question: string;
  label: string | null;
  mentions: number;
  recency_score: number;
  latest_date: string | null;
  demand_score: number | null;
  example_urls: string[];
  subreddits: string[];
  created_at: string | null;
}

export interface ClusterMemberDetail {
  source_post_id: string;
  question_text: string;
  similarity_score: number;
  title: string | null;
  subreddit: string | null;
  url: string;
  posted_at: string | null;
  score?: number | null;
  num_comments?: number | null;
  snippet?: string | null;
}

export interface QuestionClusterDetail {
  id: string;
  group_id: number | null;
  question: string;
  label: string | null;
  mentions: number;
  recency_score: number;
  latest_date: string | null;
  demand_score: number | null;
  example_urls: string[];
  subreddits: string[];
  members: ClusterMemberDetail[];
}

export interface SovBrandModelRow {
  brand: string;
  is_target: boolean;
  answers_mentioning: number;
  total_questions: number;
  sov_pct: number;
  avg_rank: number | null;
  sentiments: Record<string, number>;
}

export interface SovHistoryRow {
  run_id: string;
  run_date: string | null;
  model: string;
  brand: string;
  answers_mentioning: number;
  total_questions: number;
}

export interface SovSummaryResponse {
  total_answers: number;
  models: string[];
  by_model: Record<
    string,
    {
      total_answers: number;
      brands: SovBrandModelRow[];
    }
  >;
  history: SovHistoryRow[];
}

export interface CitationItem {
  id: string;
  url: string;
  normalized_url: string;
  domain: string | null;
  title: string | null;
  position: number | null;
  model: string;
  question: string;
  created_at: string | null;
}

export interface SovCitationsResponse {
  total: number;
  top_domains: { domain: string; count: number }[];
  citations: CitationItem[];
}

export interface AnswerMention {
  brand: string;
  count: number;
  rank: number | null;
  sentiment: string | null;
  snippet: string | null;
}

export interface AnswerCitation {
  url: string;
  domain: string | null;
  title: string | null;
  position: number | null;
}

export interface SovAnswerItem {
  id: string;
  run_id: string;
  model: string;
  replicate: number;
  question_id: string;
  question: string;
  category: string | null;
  answer_text: string;
  metadata: Record<string, unknown>;
  mentions: AnswerMention[];
  citations: AnswerCitation[];
  created_at: string | null;
}

export interface OpportunityItem {
  cluster_id: string;
  group_id: number | null;
  canonical_question: string;
  cluster_label: string | null;
  reddit_mentions: number;
  recency_score: number;
  latest_date: string | null;
  example_urls: string[];
  matched_benchmark_question: string | null;
  pilgrim_sov_rate: number;
  competitor_sov_rate: number;
  gap_score: number;
  opportunity_score: number;
  recommended_product: string | null;
  target_url: string;
}

export interface ComplianceCheckItem {
  id: string;
  check_type: string;
  passed: boolean;
  severity: string | null;
  violations: Array<Record<string, unknown>>;
  details?: Record<string, unknown>;
  checked_at: string | null;
}

export interface ContentDraftItem {
  id: string;
  cluster_id: string | null;
  draft_type: string;
  title: string;
  target_url: string | null;
  status: string;
  compliance_status: string;
  metadata: Record<string, unknown>;
  compliance_checks: ComplianceCheckItem[];
  created_at: string | null;
  updated_at: string | null;
}

export interface ContentDraftDetail extends ContentDraftItem {
  content: string;
}

export interface PipelineRunItem {
  id: string;
  status: string;
  started_at: string;
  completed_at: string | null;
  error_message: string | null;
  metadata?: string | null;
}

export type PipelineStep = "ingest" | "cluster" | "sov" | "content" | "run-all";

// ---------------------------------------------------------------------------
// Module-level TTL GET cache (120s default, 30s for health/header) + dedupe
// ---------------------------------------------------------------------------
const GET_CACHE_TTL_MS = 120_000;
const HEALTH_CACHE_TTL_MS = 30_000;
const getCache = new Map<string, { data: unknown; expiresAt: number }>();
const inFlightRequests = new Map<string, Promise<unknown>>();
let hasPrefetched = false;

export type BackendStatus = "connected" | "disconnected" | "checking";

export function clearApiCache(): void {
  getCache.clear();
  inFlightRequests.clear();
  hasPrefetched = false;
}

export function peekApiCache<T>(path: string): T | null {
  const entry = getCache.get(path);
  if (!entry) return null;
  if (Date.now() >= entry.expiresAt) {
    getCache.delete(path);
    return null;
  }
  return entry.data as T;
}

export function peekHeaderStatus(): {
  backendStatus: BackendStatus;
  lastRunAt: string | null;
} {
  const health = peekApiCache<HealthResponse>("/api/health");
  const runs = peekApiCache<PipelineRunItem[]>("/api/pipeline-runs?limit=1");
  return {
    backendStatus: health
      ? health.database === "connected"
        ? "connected"
        : "disconnected"
      : "checking",
    lastRunAt: runs && runs.length > 0 ? runs[0].started_at : null,
  };
}

async function apiFetch<T>(
  path: string,
  init?: RequestInit & { skipCache?: boolean; ttlMs?: number }
): Promise<T> {
  const method = (init?.method || "GET").toUpperCase();
  const isGet = method === "GET";
  const skipCache = Boolean(init?.skipCache);
  const ttlMs = init?.ttlMs ?? GET_CACHE_TTL_MS;

  if (isGet && !skipCache) {
    const cached = peekApiCache<T>(path);
    if (cached !== null) {
      return cached;
    }
    const existing = inFlightRequests.get(path);
    if (existing) {
      return existing as Promise<T>;
    }
  }

  const url = `${API_BASE_URL}${path}`;
  const reqPromise = (async () => {
    const res = await fetch(url, {
      ...init,
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers || {}),
      },
    });
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const data = await res.json();
        detail = data.detail || data.error || detail;
      } catch {
        // ignore non-json error body
      }
      throw new Error(detail);
    }
    const data = (await res.json()) as T;
    if (isGet && !skipCache) {
      getCache.set(path, { data, expiresAt: Date.now() + ttlMs });
    }
    return data;
  })();

  if (isGet && !skipCache) {
    inFlightRequests.set(path, reqPromise);
    try {
      return await reqPromise;
    } finally {
      inFlightRequests.delete(path);
    }
  }

  return reqPromise;
}

export const api = {
  health: () => apiFetch<HealthResponse>("/api/health", { ttlMs: HEALTH_CACHE_TTL_MS }),
  overview: () => apiFetch<OverviewResponse>("/api/overview"),
  questions: (limit = 50) =>
    apiFetch<QuestionClusterItem[]>(`/api/questions?limit=${limit}`),
  questionDetail: (id: string) =>
    apiFetch<QuestionClusterDetail>(`/api/questions/${id}`),
  sovSummary: () => apiFetch<SovSummaryResponse>("/api/sov/summary"),
  sovCitations: (limit = 200) =>
    apiFetch<SovCitationsResponse>(`/api/sov/citations?limit=${limit}`),
  sovAnswers: (params?: { limit?: number; model?: string }) => {
    const qs = new URLSearchParams();
    qs.set("limit", String(params?.limit ?? 100));
    if (params?.model) qs.set("model", params.model);
    return apiFetch<SovAnswerItem[]>(`/api/sov/answers?${qs.toString()}`);
  },
  opportunities: (limit = 30) =>
    apiFetch<OpportunityItem[]>(`/api/opportunities?limit=${limit}`),
  contentList: () => apiFetch<ContentDraftItem[]>("/api/content"),
  contentDetail: (id: string) =>
    apiFetch<ContentDraftDetail>(`/api/content/${id}`),
  pipelineRuns: (limit = 50) =>
    apiFetch<PipelineRunItem[]>(
      `/api/pipeline-runs?limit=${limit}`,
      limit === 1 ? { ttlMs: HEALTH_CACHE_TTL_MS } : undefined
    ),
  triggerPipeline: async (step: PipelineStep, secret?: string) => {
    try {
      return await apiFetch<{
        run_id: string;
        status: string;
        result?: unknown;
        summary?: unknown;
      }>(`/api/pipeline/${step}`, {
        method: "POST",
        headers: secret ? { "X-Pipeline-Secret": secret } : undefined,
      });
    } finally {
      clearApiCache();
    }
  },
};

export function prefetchAllTabs(): void {
  if (typeof window === "undefined" || hasPrefetched) return;
  hasPrefetched = true;

  // Fire-and-forget warm-up for all 6 tabs so first clicks are instant
  void Promise.allSettled([
    api.overview(),
    api.questions(100),
    api.sovSummary(),
    api.sovCitations(300),
    api.sovAnswers({ limit: 150 }),
    api.opportunities(5),
    api.opportunities(15),
    api.pipelineRuns(5),
    api.pipelineRuns(50),
    api.contentList().then((drafts) => {
      if (drafts.length > 0) {
        return api.contentDetail(drafts[0].id);
      }
      return undefined;
    }),
  ]);
}

export function shortModelName(model: string): string {
  if (model.includes("gemini")) return "Gemini 3.5 Flash Lite";
  if (model.includes("nemotron")) return "Nemotron 3 Ultra";
  return model;
}

export function classifyDomain(domain: string | null): string {
  const d = (domain || "").toLowerCase();
  if (!d) return "Other";
  if (d.includes("pubmed") || d.includes("ncbi") || d.includes("nih.gov")) {
    return "Scientific / PubMed";
  }
  if (
    d.includes("healthline") ||
    d.includes("aad.org") ||
    d.includes("webmd") ||
    d.includes("dermatologytimes") ||
    d.includes("mayoclinic") ||
    d.includes("clevelandclinic") ||
    d.includes("medicalnewstoday")
  ) {
    return "Medical & Dermatology";
  }
  if (
    d.includes("discoverpilgrim") ||
    d.includes("beminimalist") ||
    d.includes("mamaearth") ||
    d.includes("thedermaco") ||
    d.includes("plumgoodness") ||
    d.includes("buywow") ||
    d.includes("nykaa") ||
    d.includes("amazon") ||
    d.includes("netmeds") ||
    d.includes("croda") ||
    d.includes("givaudan")
  ) {
    return "Brands, Retail & Ingredients";
  }
  if (d.includes("reddit")) return "Community (Reddit)";
  return "Other Web Sources";
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function safeParseJson(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

