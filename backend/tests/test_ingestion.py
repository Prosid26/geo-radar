from __future__ import annotations

from datetime import datetime, timezone

import httpx
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models.source_post import SourcePost
from app.services.ingestion.reddit import (
    RawRedditPost,
    RedditAccessBlockedError,
    RedditIngestor,
    is_relevant_haircare_post,
)


@pytest.fixture()
def test_db():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = Session()
    try:
        yield db
    finally:
        db.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


def _make_post(**overrides) -> RawRedditPost:
    defaults = dict(
        external_post_id="p1",
        title="Best Redensyl hair growth serum for hard water hair fall in India?",
        content="I have been noticing heavy shedding after moving to Bengaluru and looking for serum reviews.",
        author="test_user",
        subreddit="IndianSkincareAddicts",
        url="https://www.reddit.com/r/IndianSkincareAddicts/comments/p1/",
        posted_at=datetime(2026, 11, 1, tzinfo=timezone.utc),
    )
    defaults.update(overrides)
    return RawRedditPost(**defaults)


def test_relevance_filter_accepts_haircare_questions():
    ok, reason = is_relevant_haircare_post(_make_post())
    assert ok is True
    assert reason == "ok"


@pytest.mark.parametrize(
    "overrides,expected_reason",
    [
        (dict(flair="Meme"), "noise_flair"),
        (dict(flair="Haul"), "noise_flair"),
        (
            dict(
                is_self=False,
                link_url="https://i.redd.it/abc.jpg",
                content="",
                title="My hair care haul from Nykaa sale today!",
            ),
            "image_only",
        ),
        (dict(title="Hair?", content="Help"), "low_text"),
        (
            dict(
                title="Minimalist niacinamide serum review for acne marks",
                content="Loving this serum for my oily skin and pigmentation issues after 6 weeks.",
            ),
            "no_hair_context",
        ),
        (dict(over_18=True), "nsfw"),
        (dict(content="[removed]"), "deleted_body"),
    ],
)
def test_relevance_filter_discards_noise(overrides, expected_reason):
    ok, reason = is_relevant_haircare_post(_make_post(**overrides))
    assert ok is False
    assert reason == expected_reason


def test_backoff_retries_on_429_and_succeeds():
    attempts = {"count": 0}
    sleeps = []

    def handler(request: httpx.Request) -> httpx.Response:
        attempts["count"] += 1
        if attempts["count"] == 1:
            return httpx.Response(429, headers={"Retry-After": "3"})
        return httpx.Response(
            200,
            json={
                "data": {
                    "children": [
                        {
                            "data": {
                                "id": "live1",
                                "title": "Rosemary oil for hair fall in India?",
                                "selftext": "Has anyone used Spanish rosemary oil consistently for 3 months for thinning hair?",
                                "author": "reader1",
                                "subreddit": "IndianSkincareAddicts",
                                "permalink": "/r/IndianSkincareAddicts/comments/live1/rosemary_oil/",
                                "created_utc": 1730000000,
                                "is_self": True,
                                "score": 12,
                                "num_comments": 5,
                            }
                        }
                    ]
                }
            },
        )

    client = httpx.Client(transport=httpx.MockTransport(handler))
    ingestor = RedditIngestor(
        client_id="",
        client_secret="",
        http_client=client,
        request_delay_seconds=0.0,
        backoff_base_seconds=1.0,
        sleep_fn=sleeps.append,
    )
    payload = ingestor._get_json_with_backoff(
        client,
        "https://www.reddit.com/r/IndianSkincareAddicts/new.json",
        {"limit": 10},
    )
    assert attempts["count"] == 2
    assert sleeps == [3.0]
    assert len(payload["data"]["children"]) == 1
    client.close()


def test_403_raises_clear_blocked_error_without_bypass():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(403, text="Forbidden")

    client = httpx.Client(transport=httpx.MockTransport(handler))
    ingestor = RedditIngestor(client_id="", client_secret="", http_client=client, sleep_fn=lambda _: None)
    with pytest.raises(RedditAccessBlockedError, match="REDDIT_CLIENT_ID"):
        ingestor._get_json_with_backoff(
            client,
            "https://www.reddit.com/r/IndianSkincareAddicts/new.json",
            {"limit": 10},
        )
    client.close()


def test_upsert_posts_is_idempotent(test_db):
    ingestor = RedditIngestor(client_id="", client_secret="")
    p1 = _make_post(external_post_id="dup1", score=5)
    ins, upd = ingestor.upsert_posts(test_db, [p1])
    assert (ins, upd) == (1, 0)

    # Re-ingest identical post
    ins2, upd2 = ingestor.upsert_posts(test_db, [p1])
    assert (ins2, upd2) == (0, 0)

    # Re-ingest with updated score metadata -> updates existing row, no duplicate
    p1_updated = _make_post(external_post_id="dup1", score=42)
    ins3, upd3 = ingestor.upsert_posts(test_db, [p1_updated])
    assert (ins3, upd3) == (0, 1)
    assert test_db.query(SourcePost).count() == 1

