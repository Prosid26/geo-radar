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
// Module-level + sessionStorage SWR GET cache & Cold-Start Retry Engine
// ---------------------------------------------------------------------------
const GET_CACHE_TTL_MS = 120_000;
const HEALTH_CACHE_TTL_MS = 30_000;
const STALE_MAX_AGE_MS = 24 * 60 * 60 * 1000; // keep stale snapshots for 24h instant paint
const SESSION_PREFIX = "geo_radar_swr_v1:";
const MAX_RETRY_ATTEMPTS = 3;
const REQUEST_TIMEOUT_MS = 25_000;

interface CacheEntry {
  data: unknown;
  expiresAt: number;
  savedAt: number;
}

const getCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<unknown>>();
let hasPrefetched = false;
let sessionHydrated = false;

// Cold-start waking backend state (subscribable by Header / AppShell)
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

function hydrateFromSessionStorage(): void {
  if (sessionHydrated || typeof window === "undefined") return;
  sessionHydrated = true;
  try {
    const now = Date.now();
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const key = window.sessionStorage.key(i);
      if (!key || !key.startsWith(SESSION_PREFIX)) continue;
      const path = key.slice(SESSION_PREFIX.length);
      const raw = window.sessionStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as CacheEntry;
      if (parsed && typeof parsed.savedAt === "number" && now - parsed.savedAt < STALE_MAX_AGE_MS) {
        if (!getCache.has(path)) {
          getCache.set(path, parsed);
        }
      } else {
        window.sessionStorage.removeItem(key);
      }
    }
  } catch {
    // ignore storage errors (e.g. private browsing quota)
  }
}

function persistToSessionStorage(path: string, entry: CacheEntry): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(`${SESSION_PREFIX}${path}`, JSON.stringify(entry));
  } catch {
    // ignore quota errors
  }
}

export type BackendStatus = "connected" | "disconnected" | "checking";

export function clearApiCache(): void {
  getCache.clear();
  inFlightRequests.clear();
  hasPrefetched = false;
  if (typeof window !== "undefined") {
    try {
      const keysToDelete: string[] = [];
      for (let i = 0; i < window.sessionStorage.length; i++) {
        const key = window.sessionStorage.key(i);
        if (key && key.startsWith(SESSION_PREFIX)) {
          keysToDelete.push(key);
        }
      }
      keysToDelete.forEach((k) => window.sessionStorage.removeItem(k));
    } catch {
      // ignore
    }
  }
}

/**
 * Populates the in-memory cache from sessionStorage on client mount.
 * Kept out of synchronous SSR hydration paths to avoid React hydration mismatches.
 */
export function hydrateSessionCache(): void {
  hydrateFromSessionStorage();
}

/**
 * Returns in-memory cached data immediately for 0ms SPA tab switching
 * (safe for SSR-to-client hydration because sessionStorage is hydrated inside useEffect).
 */
export function peekApiCache<T>(path: string): T | null {
  const entry = getCache.get(path);
  if (!entry) return null;
  if (Date.now() - entry.savedAt >= STALE_MAX_AGE_MS) {
    getCache.delete(path);
    return null;
  }
  return entry.data as T;
}

/**
 * Reads a persisted SWR snapshot (memory or sessionStorage) inside client effects.
 */
export function readSwrCache<T>(path: string): T | null {
  hydrateFromSessionStorage();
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
      ? health.database === "connected"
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
      const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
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
          }
          await sleep(1200 * Math.pow(2, attempt - 1));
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
          }
          await sleep(1200 * Math.pow(2, attempt - 1));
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
  init?: RequestInit & { skipCache?: boolean; ttlMs?: number }
): Promise<T> {
  hydrateFromSessionStorage();

  const method = (init?.method || "GET").toUpperCase();
  const isGet = method === "GET";
  const skipCache = Boolean(init?.skipCache);
  const ttlMs = init?.ttlMs ?? GET_CACHE_TTL_MS;

  if (isGet && !skipCache) {
    const entry = getCache.get(path);
    if (entry && Date.now() < entry.expiresAt) {
      return entry.data as T;
    }
    const existing = inFlightRequests.get(path);
    if (existing) {
      return existing as Promise<T>;
    }
  }

  const url = `${API_BASE_URL}${path}`;
  const reqPromise = (async () => {
    const res = await fetchWithColdStartRetry(url, init || {}, isGet);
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
      persistToSessionStorage(path, entry);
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
