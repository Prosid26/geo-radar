from __future__ import annotations

import uuid
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.main import app
from app.models.benchmark_question import BenchmarkQuestion
from app.models.brand import Brand
from app.models.cluster_member import ClusterMember
from app.models.question_cluster import QuestionCluster
from app.models.source_post import SourcePost
from scripts.seed import run_seed


@pytest.fixture()
def test_db():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = TestingSession()
    try:
        yield db
    finally:
        db.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


@pytest.fixture()
def client(test_db):
    def override_get_db():
        try:
            yield test_db
        finally:
            pass

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def test_health_endpoint(client):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "healthy"
    assert body["database"] == "connected"


def test_pipeline_runs_crud_and_enum_serialization(client):
    create_resp = client.post("/api/pipeline-runs", json={"metadata": '{"trigger": "manual"}'})
    assert create_resp.status_code == 201
    created = create_resp.json()
    assert created["status"] == "pending"
    assert created["metadata"] == '{"trigger": "manual"}'

    run_id = created["id"]
    list_resp = client.get("/api/pipeline-runs?status=pending")
    assert list_resp.status_code == 200
    assert any(r["id"] == run_id for r in list_resp.json())

    detail_resp = client.get(f"/api/pipeline-runs/{run_id}")
    assert detail_resp.status_code == 200
    assert detail_resp.json()["id"] == run_id

    bad_status = client.get("/api/pipeline-runs?status=bogus")
    assert bad_status.status_code == 400


def test_brands_crud_and_duplicate_conflict(client):
    payload = {
        "name": "Pilgrim",
        "display_name": "Pilgrim",
        "domain": "discoverpilgrim.com",
        "is_target": True,
        "is_competitor": False,
        "metadata": '{"aliases": ["Discover Pilgrim"]}',
    }
    resp = client.post("/api/brands", json=payload)
    assert resp.status_code == 201
    data = resp.json()
    assert data["is_target"] is True
    assert data["is_competitor"] is False
    assert data["metadata"] == '{"aliases": ["Discover Pilgrim"]}'

    dup = client.post("/api/brands", json=payload)
    assert dup.status_code == 409

    listed = client.get("/api/brands?is_target=true")
    assert listed.status_code == 200
    assert len(listed.json()) == 1


def test_benchmark_questions_crud_and_duplicate_conflict(client):
    payload = {
        "question": "What is the best shampoo for hair fall in India?",
        "category": "discovery",
        "priority": 100,
        "is_active": True,
        "metadata": '{"region": "IN"}',
    }
    resp = client.post("/api/benchmark-questions", json=payload)
    assert resp.status_code == 201
    assert resp.json()["is_active"] is True

    dup = client.post("/api/benchmark-questions", json=payload)
    assert dup.status_code == 409


def test_no_double_prefix_routes():
    paths = {r.path for r in app.routes}
    assert "/api/brands/brands" not in paths
    assert "/api/pipeline-runs/pipeline-runs" not in paths
    assert "/api/benchmark-questions/benchmark-questions" not in paths


def test_seed_is_idempotent(test_db):
    first = run_seed(test_db)
    assert first["brands"]["created"] == 6
    assert first["benchmark_questions"]["created"] == 25

    second = run_seed(test_db)
    assert second["brands"]["created"] == 0
    assert second["brands"]["updated"] == 0
    assert second["benchmark_questions"]["created"] == 0
    assert second["benchmark_questions"]["updated"] == 0

    assert test_db.query(Brand).count() == 6
    assert test_db.query(Brand).filter(Brand.is_target == "true").count() == 1
    assert test_db.query(Brand).filter(Brand.is_competitor == "true").count() == 5
    assert test_db.query(BenchmarkQuestion).count() == 25


def test_db_unique_constraints(test_db):
    now = datetime.now(timezone.utc)
    p1 = SourcePost(
        source="reddit",
        external_post_id="abc123",
        title="Hair fall help",
        url="https://www.reddit.com/r/IndianSkincareAddicts/comments/abc123/",
        posted_at=now,
    )
    p2 = SourcePost(
        source="reddit",
        external_post_id="abc123",
        title="Duplicate",
        url="https://www.reddit.com/r/IndianSkincareAddicts/comments/abc123/",
        posted_at=now,
    )
    test_db.add(p1)
    test_db.commit()
    test_db.add(p2)
    with pytest.raises(IntegrityError):
        test_db.commit()
    test_db.rollback()

    cluster = QuestionCluster(canonical_question="Best hair serum?")
    test_db.add(cluster)
    test_db.commit()

    cm1 = ClusterMember(
        id=uuid.uuid4(),
        cluster_id=cluster.id,
        source_post_id=p1.id,
        question_text="Hair fall help",
        similarity_score=90,
    )
    cm2 = ClusterMember(
        id=uuid.uuid4(),
        cluster_id=cluster.id,
        source_post_id=p1.id,
        question_text="Hair fall help duplicate",
        similarity_score=90,
    )
    test_db.add(cm1)
    test_db.commit()
    test_db.add(cm2)
    with pytest.raises(IntegrityError):
        test_db.commit()
    test_db.rollback()

