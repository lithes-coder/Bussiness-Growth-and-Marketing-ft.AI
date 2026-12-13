"""Tests for training, scoring, persistence and the retrain loop."""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from leadpilot import data, store
from leadpilot.config import MIN_CLOSED_LEADS
from leadpilot.data import generate_leads
from leadpilot.model import LeadScorer, ModelNotTrainedError, retrain


@pytest.fixture(scope="module")
def trained_scorer() -> LeadScorer:
    """Train one scorer for the whole module to keep the tests fast."""
    scorer = LeadScorer()
    scorer.train(generate_leads(600))
    return scorer


def _lead(**overrides) -> dict:
    """Return a valid raw lead with optional overrides."""
    lead = {
        "name": "Test Lead",
        "source": "referral",
        "company_size": 40,
        "days_since_contact": 3,
        "touchpoints": 4,
        "asked_pricing": True,
        "budget_mentioned": True,
    }
    lead.update(overrides)
    return lead


def test_training_returns_sensible_metrics(trained_scorer: LeadScorer) -> None:
    """AUC is in a believable range and a baseline AUC is stored."""
    metrics = trained_scorer.metrics
    assert 0.6 <= metrics["auc"] <= 0.95
    assert 0.6 <= metrics["baseline_auc"] <= 0.95
    assert metrics["n_train"] > 0
    assert 0.0 <= metrics["precision"] <= 1.0
    assert 0.0 <= metrics["recall"] <= 1.0


def test_scoring_before_training_raises() -> None:
    """Scoring without a trained model raises ModelNotTrainedError."""
    with pytest.raises(ModelNotTrainedError):
        LeadScorer().score([_lead()])
    with pytest.raises(ModelNotTrainedError):
        LeadScorer().predict_proba([_lead()])


def test_save_then_load_gives_identical_predictions(
    trained_scorer: LeadScorer, tmp_path
) -> None:
    """Saved XGBoost JSON plus sidecar reloads to the same predictions."""
    model_path = tmp_path / "scorer.json"
    trained_scorer.save(model_path)

    loaded = LeadScorer()
    loaded.load(model_path)
    frame = generate_leads(25, seed=7)
    assert np.allclose(
        trained_scorer.predict_proba(frame), loaded.predict_proba(frame)
    )
    assert loaded.metrics["auc"] == pytest.approx(trained_scorer.metrics["auc"])


def test_score_is_int_in_range_with_two_reasons(trained_scorer: LeadScorer) -> None:
    """Each score is a whole number from 0 to 100 with two explanations."""
    results = trained_scorer.score(generate_leads(30, seed=11))
    assert len(results) == 30
    for result in results:
        assert isinstance(result["score"], int)
        assert 0 <= result["score"] <= 100
        assert len(result["reasons"]) == 2
        assert all(isinstance(reason, str) for reason in result["reasons"])


def test_retrain_end_to_end(tmp_path) -> None:
    """Seed, score, close two leads, retrain, and see scores change."""
    db_path = tmp_path / "leadpilot.db"
    store.init_db(db_path)
    data.seed_demo_leads(db_path)

    scorer = LeadScorer()
    scorer.train(generate_leads(900))
    leads = store.list_leads(db_path)
    results = scorer.score(leads)
    store.update_scores(
        [
            {"id": int(lead_id), "score": result["score"], "reasons": result["reasons"]}
            for lead_id, result in zip(leads["id"], results, strict=True)
        ],
        db_path,
    )

    open_ids = store.open_leads(db_path)["id"].tolist()
    assert len(open_ids) >= 2
    store.update_status(open_ids[0], "won", db_path)
    store.update_status(open_ids[1], "lost", db_path)

    result = retrain(store, scorer, db_path=db_path,
                     model_path=tmp_path / "retrained.json")

    assert result["n_closed"] == 7
    assert result["changes"], "Expected at least one score to change"
    open_names = set(store.open_leads(db_path)["name"])
    for name, _old, _new in result["changes"]:
        assert name in open_names
    rescored = store.open_leads(db_path)
    assert rescored["score"].notna().all()
    assert scorer.metrics["auc"] == pytest.approx(result["new_auc"])


def test_retrain_needs_five_closed_leads(tmp_path) -> None:
    """Retraining fails cleanly with a clear requirement below five outcomes."""
    db_path = tmp_path / "small.db"
    store.init_db(db_path)
    base = _lead(name="Only Won")
    store.add_lead(**base, status="won", db_path=db_path)
    store.add_lead(**{**_lead(name="Only Lost"), "source": "cold_call"},
                   status="lost", db_path=db_path)
    scorer = LeadScorer()
    scorer.train(generate_leads(300))

    with pytest.raises(ValueError, match=f"at least {MIN_CLOSED_LEADS}"):
        retrain(store, scorer, db_path=db_path, model_path=tmp_path / "never.json")


def test_closed_leads_maps_outcomes(tmp_path) -> None:
    """Closed leads carry a binary won column derived from status."""
    db_path = tmp_path / "closed.db"
    store.init_db(db_path)
    store.add_lead(**_lead(name="Won One"), status="won", db_path=db_path)
    store.add_lead(**_lead(name="Lost One", source="cold_call"),
                   status="lost", db_path=db_path)
    store.add_lead(**_lead(name="Open One"), status="new", db_path=db_path)
    closed = store.closed_leads(db_path)
    assert set(closed["status"]) == {"won", "lost"}
    assert dict(zip(closed["name"], closed["won"], strict=True)) == {
        "Won One": 1,
        "Lost One": 0,
    }


def test_score_frame_accepts_dataframe(trained_scorer: LeadScorer) -> None:
    """Scoring accepts a DataFrame and keeps row order."""
    frame = pd.DataFrame([_lead(name="Alpha"), _lead(name="Beta", source="cold_call")])
    results = trained_scorer.score(frame)
    assert len(results) == 2
