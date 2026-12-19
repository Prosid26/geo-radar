"""Idempotent database seed script for GEO Radar.

Seeds:
  - Target brand: Pilgrim (discoverpilgrim.com) with product catalog metadata and aliases
  - 5 Competitors: Minimalist, Mamaearth, The Derma Co, Plum, WOW Skin Science
  - 25 Fixed Benchmark Buyer Questions (Indian hair fall & hair growth context)

Safe to run repeatedly (UPSERT semantics — updates metadata/flags on existing records,
never creates duplicates).

Usage (from backend/ directory):
    python -m scripts.seed
"""

from __future__ import annotations

import json
import os
import sys
from typing import Any, Dict, List

# Allow running directly via `python scripts/seed.py` as well as `python -m scripts.seed`
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.models.benchmark_question import BenchmarkQuestion
from app.models.brand import Brand


BRANDS_SEED: List[Dict[str, Any]] = [
    {
        "name": "Pilgrim",
        "display_name": "Pilgrim",
        "domain": "discoverpilgrim.com",
        "is_target": True,
        "is_competitor": False,
        "meta": {
            "aliases": [
                "Pilgrim",
                "Discover Pilgrim",
                "discoverpilgrim",
                "Pilgrim Hair Growth Serum",
                "Pilgrim Redensyl",
                "Pilgrim Rosemary",
                "Pilgrim Patua",
            ],
            "products": [
                {
                    "name": "Redensyl & Anagain Hair Growth Serum",
                    "category": "serum",
                    "key_ingredients": ["Redensyl 3%", "AnaGain 4%"],
                    "site_url": "https://discoverpilgrim.com/search?q=Redensyl+Anagain+Hair+Growth+Serum",
                    "url_note": "Search link on official domain; direct PDP slug not HTTP-verified from build sandbox (WAF 403).",
                },
                {
                    "name": "Rosemary Hair Growth Oil",
                    "category": "oil",
                    "key_ingredients": ["Spanish Rosemary", "Biotin"],
                    "site_url": "https://discoverpilgrim.com/search?q=Rosemary+Hair+Growth+Oil",
                    "url_note": "Search link on official domain; direct PDP slug not HTTP-verified from build sandbox (WAF 403).",
                },
                {
                    "name": "Patuá & Keratin Hair Fall Control Shampoo",
                    "category": "shampoo",
                    "key_ingredients": ["Amazonian Patuá Oil", "Keratin"],
                    "site_url": "https://discoverpilgrim.com/search?q=Patua+Keratin+Shampoo",
                    "url_note": "Search link on official domain; direct PDP slug not HTTP-verified from build sandbox (WAF 403).",
                },
                {
                    "name": "Hair Growth Scalp Scrub",
                    "category": "scalp_care",
                    "key_ingredients": ["Exfoliating Scalp Care"],
                    "site_url": "https://discoverpilgrim.com/search?q=Scalp+Scrub",
                    "url_note": "Search link on official domain; direct PDP slug not HTTP-verified from build sandbox (WAF 403).",
                },
            ],
        },
    },
    {
        "name": "Minimalist",
        "display_name": "Minimalist",
        "domain": "beminimalist.co",
        "is_target": False,
        "is_competitor": True,
        "meta": {
            "aliases": [
                "Minimalist",
                "BeMinimalist",
                "Be Minimalist",
                "Minimalist Hair Growth Actives",
                "Minimalist 18% Hair Growth Actives",
            ]
        },
    },
    {
        "name": "Mamaearth",
        "display_name": "Mamaearth",
        "domain": "mamaearth.in",
        "is_target": False,
        "is_competitor": True,
        "meta": {
            "aliases": [
                "Mamaearth",
                "Mama Earth",
                "Mamaearth Onion",
                "Mamaearth Rosemary",
            ]
        },
    },
    {
        "name": "The Derma Co",
        "display_name": "The Derma Co",
        "domain": "thedermaco.com",
        "is_target": False,
        "is_competitor": True,
        "meta": {
            "aliases": [
                "The Derma Co",
                "Derma Co",
                "The DermaCo",
                "DermaCo",
                "TheDermaCo",
            ]
        },
    },
    {
        "name": "Plum",
        "display_name": "Plum",
        "domain": "plumgoodness.com",
        "is_target": False,
        "is_competitor": True,
        "meta": {
            "aliases": [
                "Plum",
                "Plum Goodness",
                "Plum Hair",
            ]
        },
    },
    {
        "name": "WOW Skin Science",
        "display_name": "WOW Skin Science",
        "domain": "buywow.in",
        "is_target": False,
        "is_competitor": True,
        "meta": {
            "aliases": [
                "WOW Skin Science",
                "WOW",
                "Wow Skin",
                "WOW Hair",
                "BuyWOW",
            ]
        },
    },
]


BENCHMARK_QUESTIONS_SEED: List[Dict[str, Any]] = [
    # Discovery (7)
    {
        "question": "What is the best shampoo for hair fall in India?",
        "category": "discovery",
        "priority": 100,
    },
    {
        "question": "What is the best hair growth serum in India?",
        "category": "discovery",
        "priority": 100,
    },
    {
        "question": "Which hair growth serum with Redensyl and Anagain is best in India?",
        "category": "discovery",
        "priority": 95,
    },
    {
        "question": "Which rosemary hair oil is best for hair fall control in India?",
        "category": "discovery",
        "priority": 95,
    },
    {
        "question": "What is the best sulfate-free shampoo for thinning hair in India?",
        "category": "discovery",
        "priority": 85,
    },
    {
        "question": "Which scalp scrub is good for buildup and flaky scalp in India?",
        "category": "discovery",
        "priority": 80,
    },
    {
        "question": "What is an affordable hair care routine for hair fall in India?",
        "category": "discovery",
        "priority": 85,
    },
    # Ingredients (7)
    {
        "question": "Is rosemary oil actually good for hair growth?",
        "category": "ingredients",
        "priority": 95,
    },
    {
        "question": "Redensyl vs Minoxidil for hair fall: what is the difference?",
        "category": "ingredients",
        "priority": 95,
    },
    {
        "question": "How long does Redensyl hair serum take to show visible results?",
        "category": "ingredients",
        "priority": 90,
    },
    {
        "question": "Does Anagain help support fuller-looking hair?",
        "category": "ingredients",
        "priority": 85,
    },
    {
        "question": "Is biotin oil helpful for reducing hair breakage?",
        "category": "ingredients",
        "priority": 80,
    },
    {
        "question": "Are keratin shampoos safe for thin and hair-fall-prone hair?",
        "category": "ingredients",
        "priority": 75,
    },
    {
        "question": "What is the difference between Redensyl, Procapil, and Capixyl?",
        "category": "ingredients",
        "priority": 90,
    },
    # Root cause (6)
    {
        "question": "What is the best hard water hair fall solution in India?",
        "category": "root_cause",
        "priority": 95,
    },
    {
        "question": "Which hair care products are commonly recommended for postpartum hair fall in India?",
        "category": "root_cause",
        "priority": 90,
    },
    {
        "question": "How do you manage hair fall caused by humidity and monsoon weather in India?",
        "category": "root_cause",
        "priority": 80,
    },
    {
        "question": "What should you use for oily scalp with heavy hair fall?",
        "category": "root_cause",
        "priority": 85,
    },
    {
        "question": "How can you reduce dandruff-related hair fall and scalp buildup?",
        "category": "root_cause",
        "priority": 85,
    },
    {
        "question": "What helps reduce hair breakage from heat styling and coloring?",
        "category": "root_cause",
        "priority": 75,
    },
    # Comparisons (5)
    {
        "question": "Pilgrim vs Minimalist hair growth serum: which one should I choose?",
        "category": "comparison",
        "priority": 95,
    },
    {
        "question": "Pilgrim vs Mamaearth rosemary hair oil: how do they compare?",
        "category": "comparison",
        "priority": 90,
    },
    {
        "question": "Pilgrim vs The Derma Co hair fall shampoo and serum: which is better?",
        "category": "comparison",
        "priority": 85,
    },
    {
        "question": "Rosemary oil vs hair growth serum: which is better for thinning hair?",
        "category": "comparison",
        "priority": 90,
    },
    {
        "question": "What are the best alternatives to WishCare and Minimalist hair growth serums in India?",
        "category": "comparison",
        "priority": 80,
    },
]


def seed_brands(db: Session) -> Dict[str, int]:
    created = 0
    updated = 0
    for item in BRANDS_SEED:
        existing = db.query(Brand).filter(Brand.name == item["name"]).first()
        meta_json = json.dumps(item["meta"], ensure_ascii=False)
        target_str = "true" if item["is_target"] else "false"
        comp_str = "true" if item["is_competitor"] else "false"
        if existing is None:
            db.add(
                Brand(
                    name=item["name"],
                    display_name=item["display_name"],
                    domain=item["domain"],
                    is_target=target_str,
                    is_competitor=comp_str,
                    meta_data=meta_json,
                )
            )
            created += 1
        else:
            changed = False
            if existing.display_name != item["display_name"]:
                existing.display_name = item["display_name"]
                changed = True
            if existing.domain != item["domain"]:
                existing.domain = item["domain"]
                changed = True
            if existing.is_target != target_str:
                existing.is_target = target_str
                changed = True
            if existing.is_competitor != comp_str:
                existing.is_competitor = comp_str
                changed = True
            if existing.meta_data != meta_json:
                existing.meta_data = meta_json
                changed = True
            if changed:
                updated += 1
    db.commit()
    return {"created": created, "updated": updated, "total": len(BRANDS_SEED)}


def seed_benchmark_questions(db: Session) -> Dict[str, int]:
    created = 0
    updated = 0
    for item in BENCHMARK_QUESTIONS_SEED:
        existing = (
            db.query(BenchmarkQuestion)
            .filter(BenchmarkQuestion.question == item["question"])
            .first()
        )
        if existing is None:
            db.add(
                BenchmarkQuestion(
                    question=item["question"],
                    category=item["category"],
                    priority=item["priority"],
                    is_active="true",
                )
            )
            created += 1
        else:
            changed = False
            if existing.category != item["category"]:
                existing.category = item["category"]
                changed = True
            if existing.priority != item["priority"]:
                existing.priority = item["priority"]
                changed = True
            if existing.is_active != "true":
                existing.is_active = "true"
                changed = True
            if changed:
                updated += 1
    db.commit()
    return {"created": created, "updated": updated, "total": len(BENCHMARK_QUESTIONS_SEED)}


def run_seed(db: Session | None = None) -> Dict[str, Dict[str, int]]:
    owns_session = db is None
    if db is None:
        db = SessionLocal()
    try:
        brand_stats = seed_brands(db)
        question_stats = seed_benchmark_questions(db)
        return {"brands": brand_stats, "benchmark_questions": question_stats}
    finally:
        if owns_session:
            db.close()


if __name__ == "__main__":
    results = run_seed()
    print(json.dumps(results, indent=2))

