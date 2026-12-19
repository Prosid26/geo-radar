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
// Module-level + localStorage SWR GET cache, CDN Proxy & Cold-Start Retry
// ---------------------------------------------------------------------------
const GET_CACHE_TTL_MS = 120_000;
const HEALTH_CACHE_TTL_MS = 30_000;
const STALE_MAX_AGE_MS = 48 * 60 * 60 * 1000; // keep stale snapshots for 48h instant paint
const STORAGE_PREFIX = "geo_radar_swr_v2:";
const MAX_RETRY_ATTEMPTS = 3;
const FIRST_ATTEMPT_TIMEOUT_MS = 12_000;
const RETRY_DELAYS_MS = [1500, 3000];
let lastWakePingAt = 0;

function fireBackgroundWakePing(): void {
  if (typeof window === "undefined") return;
  const now = Date.now();
  if (now - lastWakePingAt < 8_000) return;
  lastWakePingAt = now;
  void fetch(`${API_BASE_URL}/api/health`, {
    method: "GET",
    cache: "no-store",
  }).catch(() => {
    // ignore wake ping errors
  });
}

interface CacheEntry {
  data: unknown;
  expiresAt: number;
  savedAt: number;
}

const getCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<unknown>>();
let hasPrefetched = false;
let storageHydrated = false;
let forceFreshNextBatch = false;

let wakingInFlight = 0;
const wakingListeners = new Set<(waking: boolean) => void>();

function notifyWaking(): void {
  const active = wakingInFlight > 0;
  wakingListeners.forEach((fn) => fn(active));
}

export function getIsWakingBackend(): boolean {
  return wakingInFlight > 0;
}

export function subscribeWakingBackend(listener: (waking: boolean) => void): () => void {
  wakingListeners.add(listener);
  listener(getIsWakingBackend());
  return () => {
    wakingListeners.delete(listener);
  };
}

function hydrateFromStorage(): void {
  if (storageHydrated || typeof window === "undefined") return;
  storageHydrated = true;
  try {
    const now = Date.now();
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key || !key.startsWith(STORAGE_PREFIX)) continue;
      const path = key.slice(STORAGE_PREFIX.length);
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as CacheEntry;
      if (parsed && typeof parsed.savedAt === "number" && now - parsed.savedAt < STALE_MAX_AGE_MS) {
        if (!getCache.has(path)) {
          getCache.set(path, parsed);
        }
      } else {
        window.localStorage.removeItem(key);
      }
    }
  } catch {
    // ignore storage errors (private browsing / quota)
  }
}

function persistToStorage(path: string, entry: CacheEntry): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${path}`, JSON.stringify(entry));
  } catch {
    // ignore quota errors
  }
}

export type BackendStatus = "connected" | "disconnected" | "checking";

export function clearApiCache(): void {
  getCache.clear();
  inFlightRequests.clear();
  hasPrefetched = false;
  forceFreshNextBatch = true;
  if (typeof window !== "undefined") {
    try {
      const keysToDelete: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (key && key.startsWith(STORAGE_PREFIX)) {
          keysToDelete.push(key);
        }
      }
      keysToDelete.forEach((k) => window.localStorage.removeItem(k));
    } catch {
      // ignore
    }
  }
  // Reset bypass window cleanly after manual refresh requests dispatch
  setTimeout(() => {
    forceFreshNextBatch = false;
  }, 1500);
}

export function hydrateSessionCache(): void {
  hydrateFromStorage();
}

export function peekApiCache<T>(path: string): T | null {
  const entry = getCache.get(path);
  if (!entry) return null;
  if (Date.now() - entry.savedAt >= STALE_MAX_AGE_MS) {
    getCache.delete(path);
    return null;
  }
  return entry.data as T;
}

export function readSwrCache<T>(path: string): T | null {
  hydrateFromStorage();
  return peekApiCache<T>(path);
}

export function peekHeaderStatus(): {
  backendStatus: BackendStatus;
  lastRunAt: string | null;
  isWaking: boolean;
} {
  const health = peekApiCache<HealthResponse>("/api/health");
  const runs = peekApiCache<PipelineRunItem[]>("/api/pipeline-runs?limit=1");
  return {
    backendStatus: health
      ? health.status === "ok" ||
        health.status === "healthy" ||
        health.database === "connected" ||
        health.database === "ok"
        ? "connected"
        : "disconnected"
      : "checking",
    lastRunAt: runs && runs.length > 0 ? runs[0].started_at : null,
    isWaking: getIsWakingBackend(),
  };
}

function isRetryableStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildProxyUrl(path: string, fresh: boolean): string {
  // `/api/overview?x=1` -> `/api/proxy/overview?x=1`
  const sub = path.replace(/^\/api\/?/, "");
  const sep = sub.includes("?") ? "&" : "?";
  return fresh ? `/api/proxy/${sub}${sep}fresh=1` : `/api/proxy/${sub}`;
}

async function fetchWithColdStartRetry(
  url: string,
  init: RequestInit,
  allowRetry: boolean
): Promise<Response> {
  const maxAttempts = allowRetry ? MAX_RETRY_ATTEMPTS : 1;
  let lastError: unknown;
  let markedWaking = false;

  try {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const controller = new AbortController();
      const timeoutMs = attempt === 1 ? FIRST_ATTEMPT_TIMEOUT_MS : 16_000;
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(url, {
          ...init,
          cache: "no-store",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json",
            ...(init?.headers || {}),
          },
        });
        clearTimeout(timeoutId);

        if (allowRetry && isRetryableStatus(res.status) && attempt < maxAttempts) {
          if (!markedWaking) {
            markedWaking = true;
            wakingInFlight++;
            notifyWaking();
            fireBackgroundWakePing();
          }
          await sleep(RETRY_DELAYS_MS[attempt - 1] ?? 3000);
          continue;
        }
        return res;
      } catch (err) {
        clearTimeout(timeoutId);
        lastError = err;
        if (allowRetry && attempt < maxAttempts) {
          if (!markedWaking) {
            markedWaking = true;
            wakingInFlight++;
            notifyWaking();
            fireBackgroundWakePing();
          }
          await sleep(RETRY_DELAYS_MS[attempt - 1] ?? 3000);
          continue;
        }
        throw err;
      }
    }
    throw lastError ?? new Error("Network request failed");
  } finally {
    if (markedWaking) {
      wakingInFlight = Math.max(0, wakingInFlight - 1);
      notifyWaking();
    }
  }
}

async function apiFetch<T>(
  path: string,
  init?: RequestInit & { skipCache?: boolean; ttlMs?: number; fresh?: boolean }
): Promise<T> {
  hydrateFromStorage();

  const method = (init?.method || "GET").toUpperCase();
  const isGet = method === "GET";
  const skipCache = Boolean(init?.skipCache);
  const fresh = Boolean(init?.fresh) || forceFreshNextBatch;
  const ttlMs = init?.ttlMs ?? GET_CACHE_TTL_MS;

  if (isGet && !skipCache && !fresh) {
    const entry = getCache.get(path);
    if (entry && Date.now() < entry.expiresAt) {
      return entry.data as T;
    }
    const existing = inFlightRequests.get(path);
    if (existing) {
      return existing as Promise<T>;
    }
  }

  const reqPromise = (async () => {
    const directUrl = `${API_BASE_URL}${path}`;
    let res: Response;

    if (isGet && !fresh && typeof window !== "undefined") {
      // Standard read-only GETs route through Vercel CDN SWR proxy first
      try {
        const proxyRes = await fetch(buildProxyUrl(path, false), {
          method: "GET",
          headers: { Accept: "application/json" },
        });
        if (proxyRes.ok) {
          res = proxyRes;
        } else {
          res = await fetchWithColdStartRetry(directUrl, init || {}, true);
        }
      } catch {
        res = await fetchWithColdStartRetry(directUrl, init || {}, true);
      }
    } else {
      // POST mutations & fresh=1 bypass go directly to backend API
      res = await fetchWithColdStartRetry(directUrl, init || {}, isGet);
    }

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
      const now = Date.now();
      const entry: CacheEntry = { data, expiresAt: now + ttlMs, savedAt: now };
      getCache.set(path, entry);
      persistToStorage(path, entry);
    }
    return data;
  })();

  if (isGet && !skipCache && !fresh) {
    inFlightRequests.set(path, reqPromise);
    try {
      return await reqPromise;
    } finally {
      inFlightRequests.delete(path);
    }
  }

  return reqPromise;
}

export interface BootstrapResponse {
  overview: OverviewResponse;
  questions: QuestionClusterItem[];
  sov_summary: SovSummaryResponse;
  citations: SovCitationsResponse;
  answers: SovAnswerItem[];
  opportunities: OpportunityItem[];
  content: ContentDraftItem[];
  pipeline_runs: PipelineRunItem[];
}

export const api = {
  bootstrap: () => apiFetch<BootstrapResponse>("/api/bootstrap"),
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

function seedCacheEntry(path: string, data: unknown, ttlMs = GET_CACHE_TTL_MS): void {
  const now = Date.now();
  const entry: CacheEntry = { data, expiresAt: now + ttlMs, savedAt: now };
  getCache.set(path, entry);
  persistToStorage(path, entry);
}

let bootstrapPromise: Promise<void> | null = null;

export function prefetchAllTabs(): void {
  if (typeof window === "undefined" || hasPrefetched) return;
  hasPrefetched = true;

  const hydrateFromBootstrap = async () => {
    try {
      const payload = await api.bootstrap();
      seedCacheEntry("/api/overview", payload.overview);
      seedCacheEntry("/api/questions?limit=100", payload.questions);
      seedCacheEntry("/api/sov/summary", payload.sov_summary);
      seedCacheEntry("/api/sov/citations?limit=300", payload.citations);
      seedCacheEntry("/api/sov/answers?limit=150", payload.answers);
      seedCacheEntry("/api/opportunities?limit=15", payload.opportunities);
      seedCacheEntry("/api/opportunities?limit=5", payload.opportunities.slice(0, 5));
      seedCacheEntry("/api/content", payload.content);
      seedCacheEntry("/api/pipeline-runs?limit=50", payload.pipeline_runs);
      seedCacheEntry("/api/pipeline-runs?limit=5", payload.pipeline_runs.slice(0, 5));
      seedCacheEntry(
        "/api/pipeline-runs?limit=1",
        payload.pipeline_runs.slice(0, 1),
        HEALTH_CACHE_TTL_MS
      );
      if (payload.content.length > 0) {
        void api.contentDetail(payload.content[0].id).catch(() => undefined);
      }
    } catch {
      // Graceful fallback to lightweight individual endpoints if /api/bootstrap fails
      await Promise.allSettled([
        api.overview(),
        api.sovSummary(),
        api.questions(100),
        api.opportunities(5),
      ]);
      await Promise.allSettled([
        api.sovCitations(300),
        api.sovAnswers({ limit: 150 }),
        api.opportunities(15),
        api.contentList(),
        api.pipelineRuns(50),
      ]);
    } finally {
      bootstrapPromise = null;
    }
  };

  if (bootstrapPromise) return;
  bootstrapPromise = hydrateFromBootstrap();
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
