"""Tests for the single feature engineering function."""

from __future__ import annotations

from leadpilot.config import FEATURE_NAMES
from leadpilot.data import generate_leads
from leadpilot.features import to_features


def test_output_columns_match_spec_order() -> None:
    """Feature columns are exactly the config list, in order."""
    features = to_features(generate_leads(40))
    assert list(features.columns) == list(FEATURE_NAMES)
    assert len(features) == 40


def test_single_source_batch_keeps_all_source_columns() -> None:
    """A batch with one source still has all five one-hot columns."""
    lead = {
        "source": "instagram",
        "company_size": 10,
        "days_since_contact": 2,
        "touchpoints": 1,
        "asked_pricing": False,
        "budget_mentioned": False,
    }
    features = to_features([lead])
    assert list(features.columns) == list(FEATURE_NAMES)
    assert features.loc[0, "source_instagram"] == 1
    assert features.loc[0, "source_referral"] == 0
    assert features.loc[0, "source_whatsapp"] == 0
    assert features.loc[0, "source_indiamart"] == 0
    assert features.loc[0, "source_cold_call"] == 0
    assert features.shape[1] == 10


def test_booleans_become_zero_and_one() -> None:
    """Boolean raw fields become integer 0 and 1 columns."""
    lead = {
        "source": "referral",
        "company_size": 4,
        "days_since_contact": 0,
        "touchpoints": 0,
        "asked_pricing": True,
        "budget_mentioned": False,
    }
    row = to_features(lead).iloc[0]
    assert row["asked_pricing"] == 1
    assert row["budget_mentioned"] == 0
    assert str(row["asked_pricing"].dtype).startswith("int")


def test_missing_field_raises_clear_error() -> None:
    """A missing raw field is reported by name."""
    try:
        to_features({"source": "referral"})
    except ValueError as exc:
        assert "company_size" in str(exc)
    else:
        raise AssertionError("Expected ValueError for missing fields")
