"""CLI runner for the GEO Radar data pipeline.

Usage (from backend/ directory):
    python -m scripts.run_pipeline --step all
    python -m scripts.run_pipeline --step ingest
    python -m scripts.run_pipeline --step cluster
    python -m scripts.run_pipeline --step sov
    python -m scripts.run_pipeline --step content
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.core.database import SessionLocal
from app.core.logging import setup_logging
from app.models.pipeline_run import PipelineRun, PipelineStatus
from app.services.clustering import cluster_and_export
from app.services.content import generate_top_content_drafts
from app.services.ingestion.reddit import ingest_reddit_signals
from app.services.sov import run_sov_benchmark


def main() -> int:
    setup_logging()
    parser = argparse.ArgumentParser(description="Run GEO Radar pipeline steps")
    parser.add_argument(
        "--step",
        choices=["all", "ingest", "cluster", "sov", "content"],
        default="all",
        help="Pipeline step to run",
    )
    parser.add_argument("--target-min", type=int, default=150, help="Min target Reddit posts")
    parser.add_argument("--target-max", type=int, default=300, help="Max target Reddit posts")
    parser.add_argument("--question-limit", type=int, default=None, help="Optional limit for SoV questions")
    parser.add_argument("--replicate", type=int, default=1, help="SoV replicate number")
    parser.add_argument("--no-csv", action="store_true", help="Skip appending share_of_voice.csv")
    args = parser.parse_args()

    db = SessionLocal()
    run = PipelineRun(
        status=PipelineStatus.RUNNING,
        meta_data=json.dumps({"step": args.step, "trigger": "cli"}),
    )
    db.add(run)
    db.commit()
    db.refresh(run)

    summary = {}
    try:
        if args.step in ("all", "ingest"):
            summary["ingest"] = ingest_reddit_signals(
                db, target_min=args.target_min, target_max=args.target_max
            ).to_dict()
        if args.step in ("all", "cluster"):
            summary["cluster"] = cluster_and_export(db)
        if args.step in ("all", "sov"):
            summary["sov"] = run_sov_benchmark(
                db,
                run_id=run.id,
                replicate=args.replicate,
                question_limit=args.question_limit,
                append_csv=not args.no_csv,
            )
        if args.step in ("all", "content"):
            summary["content"] = generate_top_content_drafts(db)

        has_sov_errors = bool(summary.get("sov", {}).get("errors"))
        run.status = PipelineStatus.PARTIAL if has_sov_errors else PipelineStatus.COMPLETED
        run.completed_at = datetime.now(timezone.utc)
        run.meta_data = json.dumps({"step": args.step, "summary": summary}, ensure_ascii=False)
        db.commit()
        print(json.dumps({"run_id": str(run.id), "status": run.status.value, "summary": summary}, indent=2))
        return 0
    except Exception as exc:
        run.status = PipelineStatus.FAILED
        run.completed_at = datetime.now(timezone.utc)
        run.error_message = str(exc)
        run.meta_data = json.dumps({"step": args.step, "partial_summary": summary}, ensure_ascii=False)
        db.commit()
        print(json.dumps({"run_id": str(run.id), "status": "failed", "error": str(exc)}, indent=2), file=sys.stderr)
        return 1
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())

