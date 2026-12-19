"""Compliant, idempotent Reddit signal ingestion service for GEO Radar.

Access modes (in priority order):
  1. Official Reddit OAuth API via PRAW when real REDDIT_CLIENT_ID and
     REDDIT_CLIENT_SECRET are configured in `.env` and `praw` is installed.
  2. Public unauthenticated Reddit `.json` endpoints (`/r/{sub}/search.json`
     and `/r/{sub}/new.json`) with a descriptive custom User-Agent, polite
     rate limiting, and exponential backoff on HTTP 429 / 5xx.
  3. Public Arctic Shift Reddit API (`https://arctic-shift.photon-reddit.com/api/posts/search`)
     as the automatic fallback when Reddit `.json` returns HTTP 403 or OAuth is unset.

Never performs logged-in scraping and never bypasses anti-bot gates.
"""

from __future__ import annotations

import json
import re
import time
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Dict, Iterable, List, Optional, Sequence, Tuple

import httpx
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.logging import get_logger
from app.models.source_post import SourcePost

logger = get_logger(__name__)

ARCTIC_SHIFT_BASE_URL = "https://arctic-shift.photon-reddit.com/api/posts/search"

DEFAULT_SUBREDDITS: Tuple[str, ...] = (
    "IndianSkincareAddicts",
    "HaircareScience",
    "IndianBeautyDeals",
)

SUPPLEMENTAL_SUBREDDITS: Tuple[str, ...] = (
    "Haircare",
    "tressless",
    "FemaleHairLoss",
)

DEFAULT_SEARCH_QUERIES: Tuple[str, ...] = (
    "hair fall",
    "hair growth serum",
    "rosemary oil",
    "redensyl",
    "hair thinning",
    "shampoo hair fall",
    "scalp",
    "hard water hair",
    "postpartum hair",
    "pilgrim hair",
    "minimalist hair",
    "anagain",
)

_RELEVANT_TERMS_RE = re.compile(
    r"\b("
    r"hair\s*fall|hairfall|hair\s*loss|hairloss|hair\s*growth|hair\s*thinning|"
    r"thinning\s*hair|balding|receding|shedding|telogen|alopecia|postpartum|"
    r"scalp|dandruff|flaky|buildup|itchy\s*scalp|oily\s*scalp|dry\s*scalp|"
    r"rosemary|redensyl|anagain|ana\s*gain|procapil|capixyl|minoxidil|biotin|"
    r"keratin|patua|patuá|peptides?|bhringraj|amla|onion\s*oil|"
    r"shampoo|hair\s*serum|hair\s*oil|scalp\s*scrub|hair\s*mask|conditioner|"
    r"hard\s*water|breakage|split\s*ends|frizz|hairline|baby\s*hairs?|"
    r"pilgrim|minimalist|mamaearth|derma\s*co|dermaco|wishcare|plum|wow\s*skin"
    r")\b",
    re.IGNORECASE,
)

# Require at least one hair-specific concept so skincare-only brand mentions
# (e.g. Minimalist niacinamide serum) are discarded.
_HAIR_CONTEXT_RE = re.compile(
    r"\b("
    r"hair|scalp|dandruff|shampoo|conditioner|follicle|bald|balding|"
    r"alopecia|shedding|telogen|rosemary|redensyl|anagain|procapil|capixyl|"
    r"minoxidil|bhringraj|patua|patuá|hairline|hairfall|hairloss"
    r")\b",
    re.IGNORECASE,
)

_NOISE_FLAIR_RE = re.compile(
    r"\b(meme|humou?r|satire|shitpost|haul|shelfie|empties|swatch|unboxing|selfie|deal\s*alert)\b",
    re.IGNORECASE,
)

_IMAGE_EXTENSIONS = (".jpg", ".jpeg", ".png", ".gif", ".webp")
_IMAGE_HOSTS = ("i.redd.it", "i.imgur.com", "v.redd.it")


class RedditAccessBlockedError(RuntimeError):
    """Raised when Reddit rejects unauthenticated requests (HTTP 403)."""


@dataclass
class RawRedditPost:
    external_post_id: str
    title: str
    content: str
    author: Optional[str]
    subreddit: str
    url: str
    posted_at: datetime
    flair: Optional[str] = None
    score: int = 0
    num_comments: int = 0
    is_self: bool = True
    link_url: Optional[str] = None
    over_18: bool = False
    stickied: bool = False
    removed_by_category: Optional[str] = None
    source_mode: str = "json"
    query: Optional[str] = None


@dataclass
class IngestionResult:
    mode: str
    fetched_raw: int = 0
    kept_relevant: int = 0
    discarded_noise: int = 0
    inserted: int = 0
    updated: int = 0
    subreddits_queried: List[str] = field(default_factory=list)
    errors: List[str] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "mode": self.mode,
            "fetched_raw": self.fetched_raw,
            "kept_relevant": self.kept_relevant,
            "discarded_noise": self.discarded_noise,
            "inserted": self.inserted,
            "updated": self.updated,
            "subreddits_queried": self.subreddits_queried,
            "errors": self.errors,
        }


def is_relevant_haircare_post(post: RawRedditPost, min_text_length: int = 40) -> Tuple[bool, str]:
    """Filter strictly for real hair-fall/growth/scalp buyer questions, complaints, or reviews."""
    if post.over_18:
        return False, "nsfw"
    if post.stickied:
        return False, "stickied"
    if post.removed_by_category:
        return False, "removed"
    if post.content.strip().lower() in ("[removed]", "[deleted]"):
        return False, "deleted_body"

    if post.flair and _NOISE_FLAIR_RE.search(post.flair):
        return False, "noise_flair"

    title = (post.title or "").strip()
    body = (post.content or "").strip()
    combined = f"{title}\n{body}".strip()

    link = (post.link_url or "").lower()
    is_media_post = (not post.is_self) and (
        link.endswith(_IMAGE_EXTENSIONS) or any(h in link for h in _IMAGE_HOSTS)
    )
    if is_media_post and len(body) < 30:
        return False, "image_only"

    if len(combined) < min_text_length:
        return False, "low_text"

    if not _HAIR_CONTEXT_RE.search(combined):
        return False, "no_hair_context"
    if not _RELEVANT_TERMS_RE.search(combined):
        return False, "no_relevant_term"

    return True, "ok"


def normalize_reddit_permalink(permalink: Optional[str], external_post_id: str, subreddit: str) -> str:
    if permalink:
        if permalink.startswith("http"):
            return permalink.split("?")[0]
        if permalink.startswith("/"):
            return f"https://www.reddit.com{permalink}".split("?")[0]
    return f"https://www.reddit.com/r/{subreddit}/comments/{external_post_id}/"


def _parse_post_dict(
    data: Dict[str, Any],
    subreddit: str,
    source_mode: str,
    query: Optional[str] = None,
) -> Optional[RawRedditPost]:
    post_id = data.get("id")
    if not post_id:
        return None
    created_utc = data.get("created_utc")
    posted_at = (
        datetime.fromtimestamp(float(created_utc), tz=timezone.utc)
        if created_utc is not None
        else datetime.now(timezone.utc)
    )
    sub = data.get("subreddit") or subreddit
    permalink = normalize_reddit_permalink(data.get("permalink"), str(post_id), str(sub))
    return RawRedditPost(
        external_post_id=str(post_id),
        title=str(data.get("title") or "").strip(),
        content=str(data.get("selftext") or "").strip(),
        author=str(data.get("author")) if data.get("author") else None,
        subreddit=str(sub),
        url=permalink,
        posted_at=posted_at,
        flair=str(data.get("link_flair_text")) if data.get("link_flair_text") else None,
        score=int(data.get("score") or 0),
        num_comments=int(data.get("num_comments") or 0),
        is_self=bool(data.get("is_self", True)),
        link_url=str(data.get("url")) if data.get("url") else None,
        over_18=bool(data.get("over_18", False)),
        stickied=bool(data.get("stickied", False)),
        removed_by_category=data.get("removed_by_category"),
        source_mode=source_mode,
        query=query,
    )


def _parse_json_post(child: Dict[str, Any], subreddit: str, query: Optional[str] = None) -> Optional[RawRedditPost]:
    return _parse_post_dict(child.get("data") or {}, subreddit=subreddit, source_mode="public_json", query=query)


class RedditIngestor:
    """Fetches and idempotently persists real Reddit posts into SourcePost."""

    def __init__(
        self,
        user_agent: Optional[str] = None,
        client_id: Optional[str] = None,
        client_secret: Optional[str] = None,
        request_delay_seconds: float = 1.2,
        max_retries: int = 3,
        backoff_base_seconds: float = 2.0,
        http_client: Optional[httpx.Client] = None,
        sleep_fn: Callable[[float], None] = time.sleep,
        enable_arctic_shift_fallback: bool = True,
    ) -> None:
        self.user_agent = user_agent or settings.reddit_user_agent
        self.client_id = client_id if client_id is not None else settings.reddit_client_id
        self.client_secret = client_secret if client_secret is not None else settings.reddit_client_secret
        self.request_delay_seconds = request_delay_seconds
        self.max_retries = max_retries
        self.backoff_base_seconds = backoff_base_seconds
        self._http_client = http_client
        self._sleep = sleep_fn
        self.enable_arctic_shift_fallback = enable_arctic_shift_fallback

    def _has_real_oauth(self) -> bool:
        def _real(v: Optional[str]) -> bool:
            return bool(v and v.strip() and not v.strip().lower().startswith("your_"))

        return _real(self.client_id) and _real(self.client_secret)

    def _select_mode(self) -> str:
        if self._has_real_oauth():
            try:
                import praw  # noqa: F401
                return "praw_oauth"
            except ImportError:
                logger.warning(
                    "Reddit OAuth credentials are configured, but `praw` is not installed; "
                    "trying public .json / Arctic Shift fallback."
                )
        return "public_json"

    def _get_json_with_backoff(
        self,
        client: httpx.Client,
        url: str,
        params: Dict[str, Any],
        *,
        retry_422_timeout: bool = False,
        timeout_seconds: float = 25.0,
    ) -> Dict[str, Any]:
        headers = {
            "User-Agent": self.user_agent,
            "Accept": "application/json",
        }
        last_exc: Optional[Exception] = None
        for attempt in range(self.max_retries + 1):
            try:
                resp = client.get(url, params=params, headers=headers, timeout=timeout_seconds)
            except httpx.HTTPError as exc:
                last_exc = exc
                if attempt >= self.max_retries:
                    raise
                delay = self.backoff_base_seconds * (2 ** attempt)
                logger.warning("HTTP error for %s (%s); retrying in %.1fs", url, exc, delay)
                self._sleep(delay)
                continue

            if resp.status_code == 200:
                return resp.json()

            if resp.status_code == 403 and not retry_422_timeout:
                raise RedditAccessBlockedError(
                    "Reddit returned HTTP 403 for unauthenticated public `.json` request "
                    f"({url}). Configure official Reddit OAuth (REDDIT_CLIENT_ID and "
                    "REDDIT_CLIENT_SECRET) or use the Arctic Shift public API fallback."
                )

            if resp.status_code == 422 and retry_422_timeout:
                body_text = (resp.text or "").lower()
                if "timeout" in body_text or "slow down" in body_text:
                    if attempt >= self.max_retries:
                        raise RuntimeError(f"Arctic Shift timeout after retries for {url}: {resp.text[:200]}")
                    delay = self.backoff_base_seconds * (2 ** attempt)
                    logger.warning("Arctic Shift 422 timeout for %s; backing off %.1fs", url, delay)
                    self._sleep(delay)
                    continue

            if resp.status_code == 429 or 500 <= resp.status_code < 600:
                if attempt >= self.max_retries:
                    resp.raise_for_status()
                retry_after = resp.headers.get("Retry-After")
                if retry_after and retry_after.isdigit():
                    delay = max(float(retry_after), self.backoff_base_seconds)
                else:
                    delay = self.backoff_base_seconds * (2 ** attempt)
                logger.warning(
                    "HTTP %s for %s; backing off %.1fs (attempt %d/%d)",
                    resp.status_code,
                    url,
                    delay,
                    attempt + 1,
                    self.max_retries,
                )
                self._sleep(delay)
                continue

            resp.raise_for_status()

        if last_exc:
            raise last_exc
        raise RuntimeError(f"Exhausted retries fetching {url}")

    def _fetch_via_public_json(
        self,
        subreddits: Sequence[str],
        queries: Sequence[str],
        target_count: int,
        per_page_limit: int = 50,
        stats: Optional[IngestionResult] = None,
    ) -> Tuple[List[RawRedditPost], List[str]]:
        collected: Dict[str, RawRedditPost] = {}
        errors: List[str] = []

        owns_client = self._http_client is None
        client = self._http_client or httpx.Client(follow_redirects=False)
        try:
            for sub in subreddits:
                if len(collected) >= target_count:
                    break
                new_url = f"https://www.reddit.com/r/{sub}/new.json"
                try:
                    payload = self._get_json_with_backoff(
                        client, new_url, {"limit": per_page_limit, "raw_json": 1}
                    )
                    for child in payload.get("data", {}).get("children", []):
                        parsed = _parse_json_post(child, sub)
                        if not parsed:
                            continue
                        if stats is not None:
                            stats.fetched_raw += 1
                        if parsed.external_post_id not in collected:
                            ok, _ = is_relevant_haircare_post(parsed)
                            if ok:
                                collected[parsed.external_post_id] = parsed
                            elif stats is not None:
                                stats.discarded_noise += 1
                except RedditAccessBlockedError:
                    raise
                except Exception as exc:
                    errors.append(f"r/{sub}/new.json: {exc}")
                self._sleep(self.request_delay_seconds)

                search_url = f"https://www.reddit.com/r/{sub}/search.json"
                for q in queries:
                    if len(collected) >= target_count:
                        break
                    try:
                        payload = self._get_json_with_backoff(
                            client,
                            search_url,
                            {
                                "q": q,
                                "restrict_sr": 1,
                                "sort": "relevance",
                                "t": "year",
                                "limit": per_page_limit,
                                "raw_json": 1,
                            },
                        )
                        for child in payload.get("data", {}).get("children", []):
                            parsed = _parse_json_post(child, sub, query=q)
                            if not parsed:
                                continue
                            if stats is not None:
                                stats.fetched_raw += 1
                            if parsed.external_post_id not in collected:
                                ok, _ = is_relevant_haircare_post(parsed)
                                if ok:
                                    collected[parsed.external_post_id] = parsed
                                elif stats is not None:
                                    stats.discarded_noise += 1
                    except RedditAccessBlockedError:
                        raise
                    except Exception as exc:
                        errors.append(f"r/{sub}/search.json?q={q}: {exc}")
                    self._sleep(self.request_delay_seconds)
        finally:
            if owns_client:
                client.close()

        return list(collected.values()), errors

    def _fetch_via_arctic_shift(
        self,
        subreddits: Sequence[str],
        queries: Sequence[str],
        target_count: int,
        per_page_limit: int = 100,
        stats: Optional[IngestionResult] = None,
        lookback_days: int = 365,
        max_pages_per_sub: int = 15,
    ) -> Tuple[List[RawRedditPost], List[str]]:
        """Query the public Arctic Shift Reddit archive API (read-only JSON).

        Uses fast chronological cursor pagination (`before={created_utc}&limit=100&sort=desc`)
        instead of slow full-text search queries (which frequently return HTTP 422 Timeout),
        then filters locally with `is_relevant_haircare_post`.
        """
        collected: Dict[str, RawRedditPost] = {}
        errors: List[str] = []
        cutoff_epoch = int((datetime.now(timezone.utc) - timedelta(days=lookback_days)).timestamp())

        # Distribute quota across subreddits so all target subreddits are represented
        per_sub_target = max(25, (target_count // max(len(subreddits), 1)) + 15)

        owns_client = self._http_client is None
        client = self._http_client or httpx.Client(follow_redirects=True)
        try:
            for sub in subreddits:
                if len(collected) >= target_count:
                    break
                sub_kept = 0
                before_ts: Optional[int] = None
                for page in range(max_pages_per_sub):
                    if len(collected) >= target_count or sub_kept >= per_sub_target:
                        break
                    params: Dict[str, Any] = {
                        "subreddit": sub,
                        "limit": min(per_page_limit, 100),
                        "sort": "desc",
                    }
                    if before_ts is not None:
                        params["before"] = before_ts
                    try:
                        payload = self._get_json_with_backoff(
                            client,
                            ARCTIC_SHIFT_BASE_URL,
                            params,
                            retry_422_timeout=True,
                            timeout_seconds=30.0,
                        )
                    except Exception as exc:
                        errors.append(f"arctic_shift r/{sub} page={page}: {exc}")
                        break

                    items = payload.get("data") or []
                    if not items:
                        break

                    oldest_ts: Optional[int] = None
                    for item in items:
                        created_utc = item.get("created_utc")
                        if created_utc is not None:
                            ts_int = int(float(created_utc))
                            if oldest_ts is None or ts_int < oldest_ts:
                                oldest_ts = ts_int
                        parsed = _parse_post_dict(
                            item, subreddit=sub, source_mode="arctic_shift", query=None
                        )
                        if not parsed:
                            continue
                        if stats is not None:
                            stats.fetched_raw += 1
                        if parsed.external_post_id not in collected:
                            ok, _ = is_relevant_haircare_post(parsed)
                            if ok:
                                collected[parsed.external_post_id] = parsed
                                sub_kept += 1
                            elif stats is not None:
                                stats.discarded_noise += 1

                    if oldest_ts is None or oldest_ts <= cutoff_epoch:
                        break
                    if before_ts is not None and oldest_ts >= before_ts:
                        break
                    before_ts = oldest_ts
                    self._sleep(self.request_delay_seconds)

                logger.info(
                    "Arctic Shift r/%s complete: sub_kept=%d total_collected=%d",
                    sub,
                    sub_kept,
                    len(collected),
                )
        finally:
            if owns_client:
                client.close()

        return list(collected.values()), errors

    def _fetch_via_praw(
        self,
        subreddits: Sequence[str],
        queries: Sequence[str],
        target_count: int,
        per_page_limit: int = 50,
        stats: Optional[IngestionResult] = None,
    ) -> Tuple[List[RawRedditPost], List[str]]:
        import praw

        reddit = praw.Reddit(
            client_id=self.client_id,
            client_secret=self.client_secret,
            user_agent=self.user_agent,
            read_only=True,
        )
        collected: Dict[str, RawRedditPost] = {}
        errors: List[str] = []

        for sub_name in subreddits:
            if len(collected) >= target_count:
                break
            try:
                subreddit = reddit.subreddit(sub_name)
                for submission in subreddit.new(limit=per_page_limit):
                    parsed = self._submission_to_raw(submission, sub_name, query=None)
                    if stats is not None:
                        stats.fetched_raw += 1
                    if parsed.external_post_id not in collected:
                        ok, _ = is_relevant_haircare_post(parsed)
                        if ok:
                            collected[parsed.external_post_id] = parsed
                        elif stats is not None:
                            stats.discarded_noise += 1
                for q in queries:
                    if len(collected) >= target_count:
                        break
                    for submission in subreddit.search(q, sort="relevance", time_filter="year", limit=per_page_limit):
                        parsed = self._submission_to_raw(submission, sub_name, query=q)
                        if stats is not None:
                            stats.fetched_raw += 1
                        if parsed.external_post_id not in collected:
                            ok, _ = is_relevant_haircare_post(parsed)
                            if ok:
                                collected[parsed.external_post_id] = parsed
                            elif stats is not None:
                                stats.discarded_noise += 1
            except Exception as exc:
                errors.append(f"praw r/{sub_name}: {exc}")

        return list(collected.values()), errors

    @staticmethod
    def _submission_to_raw(submission: Any, sub_name: str, query: Optional[str]) -> RawRedditPost:
        posted_at = datetime.fromtimestamp(float(submission.created_utc), tz=timezone.utc)
        url = normalize_reddit_permalink(
            getattr(submission, "permalink", None),
            str(submission.id),
            str(getattr(submission, "subreddit", sub_name)),
        )
        return RawRedditPost(
            external_post_id=str(submission.id),
            title=str(getattr(submission, "title", "") or "").strip(),
            content=str(getattr(submission, "selftext", "") or "").strip(),
            author=str(submission.author) if getattr(submission, "author", None) else None,
            subreddit=str(getattr(submission, "subreddit", sub_name)),
            url=url,
            posted_at=posted_at,
            flair=getattr(submission, "link_flair_text", None),
            score=int(getattr(submission, "score", 0) or 0),
            num_comments=int(getattr(submission, "num_comments", 0) or 0),
            is_self=bool(getattr(submission, "is_self", True)),
            link_url=getattr(submission, "url", None),
            over_18=bool(getattr(submission, "over_18", False)),
            stickied=bool(getattr(submission, "stickied", False)),
            removed_by_category=getattr(submission, "removed_by_category", None),
            source_mode="praw_oauth",
            query=query,
        )

    def upsert_posts(self, db: Session, posts: Iterable[RawRedditPost]) -> Tuple[int, int]:
        """Idempotently upsert posts keyed on (source='reddit', external_post_id) in bulk."""
        post_list = list(posts)
        if not post_list:
            return 0, 0
        ext_ids = [p.external_post_id for p in post_list]
        existing_rows = (
            db.query(SourcePost)
            .filter(SourcePost.source == "reddit", SourcePost.external_post_id.in_(ext_ids))
            .all()
        )
        existing_map = {row.external_post_id: row for row in existing_rows}

        inserted = 0
        updated = 0
        for post in post_list:
            meta_json = json.dumps(
                {
                    "flair": post.flair,
                    "score": post.score,
                    "num_comments": post.num_comments,
                    "source_mode": post.source_mode,
                    "query": post.query,
                },
                ensure_ascii=False,
            )
            existing = existing_map.get(post.external_post_id)
            if existing is None:
                db.add(
                    SourcePost(
                        source="reddit",
                        external_post_id=post.external_post_id,
                        title=post.title,
                        content=post.content,
                        author=post.author,
                        subreddit=post.subreddit,
                        url=post.url,
                        posted_at=post.posted_at,
                        meta_data=meta_json,
                    )
                )
                inserted += 1
            else:
                changed = False
                if existing.title != post.title:
                    existing.title = post.title
                    changed = True
                if existing.content != post.content:
                    existing.content = post.content
                    changed = True
                if existing.meta_data != meta_json:
                    existing.meta_data = meta_json
                    changed = True
                if changed:
                    updated += 1
        db.commit()
        return inserted, updated

    def _run_fetch(
        self,
        mode: str,
        subreddits: Sequence[str],
        queries: Sequence[str],
        target_count: int,
        per_page_limit: int,
        stats: IngestionResult,
    ) -> Tuple[List[RawRedditPost], List[str]]:
        if mode == "praw_oauth":
            return self._fetch_via_praw(subreddits, queries, target_count, per_page_limit, stats=stats)
        if mode == "arctic_shift":
            return self._fetch_via_arctic_shift(subreddits, queries, target_count, per_page_limit, stats=stats)
        return self._fetch_via_public_json(subreddits, queries, target_count, per_page_limit, stats=stats)

    def ingest(
        self,
        db: Session,
        subreddits: Sequence[str] = DEFAULT_SUBREDDITS,
        supplemental_subreddits: Sequence[str] = SUPPLEMENTAL_SUBREDDITS,
        queries: Sequence[str] = DEFAULT_SEARCH_QUERIES,
        target_min: int = 150,
        target_max: int = 300,
        per_page_limit: int = 100,
    ) -> IngestionResult:
        mode = self._select_mode()
        result = IngestionResult(mode=mode)
        all_posts: Dict[str, RawRedditPost] = {}
        result.subreddits_queried.extend(subreddits)

        try:
            primary_posts, primary_errors = self._run_fetch(
                mode, subreddits, queries, target_max, per_page_limit, result
            )
            result.errors.extend(primary_errors)
            for p in primary_posts:
                all_posts[p.external_post_id] = p
        except RedditAccessBlockedError as exc:
            if not self.enable_arctic_shift_fallback:
                raise
            logger.warning("Reddit `.json` returned 403; falling back to Arctic Shift public API.")
            result.errors.append(f"public_json_blocked: {exc}")
            mode = "arctic_shift"
            result.mode = mode
            primary_posts, primary_errors = self._fetch_via_arctic_shift(
                subreddits, queries, target_max, per_page_limit, stats=result
            )
            result.errors.extend(primary_errors)
            for p in primary_posts:
                all_posts[p.external_post_id] = p

        # If public_json returned 0 posts (or no OAuth and blocked silently), fallback to Arctic Shift
        if mode == "public_json" and len(all_posts) == 0 and self.enable_arctic_shift_fallback:
            logger.warning("Reddit `.json` returned 0 posts; falling back to Arctic Shift public API.")
            mode = "arctic_shift"
            result.mode = mode
            primary_posts, primary_errors = self._fetch_via_arctic_shift(
                subreddits, queries, target_max, per_page_limit, stats=result
            )
            result.errors.extend(primary_errors)
            for p in primary_posts:
                all_posts[p.external_post_id] = p

        # Supplement only if below target_min
        if len(all_posts) < target_min and supplemental_subreddits:
            result.subreddits_queried.extend(supplemental_subreddits)
            supp_posts, supp_errors = self._run_fetch(
                mode, supplemental_subreddits, queries, target_max - len(all_posts), per_page_limit, result
            )
            result.errors.extend(supp_errors)
            for p in supp_posts:
                if len(all_posts) >= target_max:
                    break
                all_posts.setdefault(p.external_post_id, p)

        result.kept_relevant = len(all_posts)
        inserted, updated = self.upsert_posts(db, all_posts.values())
        result.inserted = inserted
        result.updated = updated
        return result


def ingest_reddit_signals(
    db: Session,
    target_min: int = 150,
    target_max: int = 300,
) -> IngestionResult:
    ingestor = RedditIngestor()
    return ingestor.ingest(db=db, target_min=target_min, target_max=target_max)
