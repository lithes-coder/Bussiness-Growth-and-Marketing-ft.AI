"""Tests for SHAP to plain-English reasons, including direction handling."""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from leadpilot import explain
from leadpilot.data import generate_leads
from leadpilot.explain import contribution_map, reason_for, top_reasons
from leadpilot.features import to_features
from leadpilot.model import LeadScorer


@pytest.fixture(scope="module")
def scorer() -> LeadScorer:
    """Train a scorer used for real SHAP contributions."""
    model = LeadScorer()
    model.train(generate_leads(1000, seed=42))
    return model


def _lead(**overrides) -> dict:
    """Return a raw lead for scoring."""
    lead = {
        "name": "Test Lead",
        "source": "referral",
        "company_size": 60,
        "days_since_contact": 2,
        "touchpoints": 4,
        "asked_pricing": 1,
        "budget_mentioned": 1,
    }
    lead.update(overrides)
    return lead


def _collapsed_contributions(scorer: LeadScorer, lead: dict) -> dict[str, float]:
    """Return per-feature contributions with the source block folded."""
    frame = pd.DataFrame([lead])
    features = to_features(frame)
    raw = scorer.shap_values(frame)
    return contribution_map(explain.collapse_source_contributions(raw, features)[0])


def test_referral_with_pricing_has_positive_contributions(scorer: LeadScorer) -> None:
    """Referral and asked_pricing push a strong lead up."""
    contributions = _collapsed_contributions(scorer, _lead())
    assert contributions["asked_pricing"] > 0
    assert contributions["source_referral"] > 0


def test_cold_call_with_long_gap_is_negative(scorer: LeadScorer) -> None:
    """Cold call and stale contact push the score down."""
    lead = _lead(source="cold_call", days_since_contact=25, touchpoints=1,
                 asked_pricing=0, budget_mentioned=0)
    contributions = _collapsed_contributions(scorer, lead)
    assert contributions["source_cold_call"] < 0
    assert contributions["days_since_contact"] < 0


def test_top_reasons_format_and_count() -> None:
    """Two reasons come back, each with a direction prefix."""
    reasons = top_reasons([0.9, -0.7, 0.2] + [0.0] * 7)
    assert len(reasons) == 2
    assert reasons[0] == "Raises odds: referred by an existing client"
    assert reasons[1] == "Lowers odds: did not come in through WhatsApp"


def test_source_block_total_is_preserved() -> None:
    """Collapsing moves the source total onto the active column without loss."""
    features = to_features(pd.DataFrame([_lead(source="instagram")]))
    raw = np.array([[0.2, -0.1, -0.5, 0.4, -0.3, 0.0, 0.0, 0.0, 0.0, 0.0]])
    collapsed = explain.collapse_source_contributions(raw, features)
    assert collapsed[0, :5].sum() == pytest.approx(raw[0, :5].sum())
    assert collapsed[0, 3] == pytest.approx(raw[0, :5].sum())
    assert collapsed[0, 0] == 0.0


def test_long_gap_reads_correctly_in_both_directions() -> None:
    """The days feature never produces 'raises odds: has not been contacted'."""
    up = reason_for("days_since_contact", 0.5)
    down = reason_for("days_since_contact", -0.5)
    assert up == "Raises odds: has been contacted recently"
    assert down == "Lowers odds: has not been contacted recently"
    assert "Raises odds: has not" not in down


def test_never_empty_for_scored_lead(scorer: LeadScorer) -> None:
    """Scoring always returns a full reasons list."""
    results = scorer.score(generate_leads(5, seed=3))
    for result in results:
        assert result["reasons"]
        assert all(reason.startswith(("Raises odds", "Lowers odds"))
                   for reason in result["reasons"])


def test_unknown_feature_raises() -> None:
    """An unknown feature name is a clear error, not silent text."""
    with pytest.raises(ValueError):
        reason_for("not_a_feature", 1.0)
    assert explain.top_reasons([]) == []
