from __future__ import annotations

import json
from datetime import datetime, timezone

from app.models.brand import Brand
from app.services.compliance import run_regex_lint
from app.services.sov import detect_brand_mentions, extract_inline_citations, normalize_url


def test_brand_mention_detection_aliases_rank_sentiment():
    brands = [
        Brand(
            name="Pilgrim",
            display_name="Pilgrim",
            is_target="true",
            is_competitor="false",
            meta_data=json.dumps({"aliases": ["Discover Pilgrim"]}),
        ),
        Brand(
            name="The Derma Co",
            display_name="The Derma Co",
            is_target="false",
            is_competitor="true",
            meta_data=json.dumps({"aliases": ["Derma Co", "The DermaCo"]}),
        ),
        Brand(
            name="WOW Skin Science",
            display_name="WOW Skin Science",
            is_target="false",
            is_competitor="true",
            meta_data=json.dumps({"aliases": ["WOW"]}),
        ),
    ]
    text = (
        "Derma Co makes a popular shampoo, and Pilgrim is a trusted brand with lightweight serums. "
        "Note: this sentence says wowzers which is just an exclamation."
    )
    mentions = detect_brand_mentions(text, brands)
    names = [m["brand"].name for m in mentions]
    assert names == ["The Derma Co", "Pilgrim"]
    assert mentions[0]["rank"] == 1
    assert mentions[1]["rank"] == 2
    assert mentions[1]["sentiment"] == "positive"


def test_url_normalization_and_inline_citation_extraction():
    norm, domain = normalize_url("https://www.discoverpilgrim.com/products/serum/?utm_source=test&foo=1")
    assert norm == "https://discoverpilgrim.com/products/serum?foo=1"
    assert domain == "discoverpilgrim.com"

    cites = extract_inline_citations(
        "Read https://www.reddit.com/r/IndianSkincareAddicts/comments/abc/ and https://pubmed.ncbi.nlm.nih.gov/12345/."
    )
    assert len(cites) == 2
    assert cites[0]["domain"] == "reddit.com"
    assert cites[1]["domain"] == "pubmed.ncbi.nlm.nih.gov"


def test_compliance_regex_blocklist():
    bad = "This serum cures hair fall and regrows hair permanently, and treats alopecia."
    res_bad = run_regex_lint(bad)
    assert res_bad.passed is False
    rules = {v["rule"] for v in res_bad.violations}
    assert "cures_hair_loss" in rules
    assert "regrows_hair" in rules
    assert "treats_alopecia" in rules

    good = (
        "Pilgrim Redensyl serum supports fuller-looking hair and helps reduce breakage. "
        "Note: cosmetic products do not cure hair fall or treat alopecia."
    )
    res_good = run_regex_lint(good)
    assert res_good.passed is True

