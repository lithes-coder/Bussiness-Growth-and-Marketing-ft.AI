"""Tests for SQLite persistence and input validation."""

from __future__ import annotations

import pytest

from leadpilot import store


def _lead(**overrides) -> dict:
    """Return valid arguments for add_lead."""
    lead = {
        "name": "Meera Verma",
        "source": "referral",
        "company_size": 25,
        "days_since_contact": 2,
        "touchpoints": 3,
        "asked_pricing": True,
        "budget_mentioned": False,
    }
    lead.update(overrides)
    return lead


@pytest.fixture()
def db(tmp_path):
    """Return an initialised temporary database path."""
    path = tmp_path / "test.db"
    store.init_db(path)
    return path


def test_add_and_list_round_trip(db) -> None:
    """A lead added to the store comes back with the same values."""
    lead_id = store.add_lead(**_lead(), db_path=db)
    frame = store.list_leads(db)
    assert lead_id == int(frame.loc[0, "id"])
    row = frame.loc[0]
    assert row["name"] == "Meera Verma"
    assert row["source"] == "referral"
    assert row["company_size"] == 25
    assert row["status"] == "new"
    assert row["reasons"] == []


def test_invalid_source_raises_value_error(db) -> None:
    """An unknown source is rejected with a clear ValueError."""
    with pytest.raises(ValueError, match="source must be one of"):
        store.add_lead(**_lead(source="linkedin"), db_path=db)


def test_invalid_ranges_raise(db) -> None:
    """Out-of-range numbers and empty names are rejected."""
    with pytest.raises(ValueError):
        store.add_lead(**_lead(company_size=0), db_path=db)
    with pytest.raises(ValueError):
        store.add_lead(**_lead(days_since_contact=400), db_path=db)
    with pytest.raises(ValueError):
        store.add_lead(**_lead(touchpoints=-1), db_path=db)
    with pytest.raises(ValueError):
        store.add_lead(**_lead(name="   "), db_path=db)
    with pytest.raises(ValueError):
        store.add_lead(**_lead(status="maybe"), db_path=db)


def test_update_status_changes_row(db) -> None:
    """update_status writes the new status and rejects unknown ids."""
    lead_id = store.add_lead(**_lead(), db_path=db)
    store.update_status(lead_id, "interested", db_path=db)
    assert store.list_leads(db).loc[0, "status"] == "interested"
    with pytest.raises(ValueError):
        store.update_status(9999, "won", db_path=db)
    with pytest.raises(ValueError):
        store.update_status(lead_id, "archived", db_path=db)


def test_closed_leads_returns_only_won_and_lost(db) -> None:
    """closed_leads excludes open statuses."""
    store.add_lead(**_lead(name="Won Lead"), status="won", db_path=db)
    store.add_lead(**_lead(name="Lost Lead"), status="lost", db_path=db)
    store.add_lead(**_lead(name="Open Lead"), status="contacted", db_path=db)
    closed = store.closed_leads(db)
    assert set(closed["name"]) == {"Won Lead", "Lost Lead"}
    assert set(closed["status"]) == {"won", "lost"}


def test_update_scores_and_log_run(db) -> None:
    """Scores, reasons and model runs persist."""
    first = store.add_lead(**_lead(name="First"), db_path=db)
    second = store.add_lead(**_lead(name="Second"), db_path=db)
    store.update_scores(
        [
            {"id": first, "score": 81, "reasons": ["Raises odds: asked about pricing"]},
            {"id": second, "score": 22, "reasons": ["Lowers odds: was a cold call"]},
        ],
        db_path=db,
    )
    frame = store.list_leads(db).set_index("id")
    assert frame.loc[first, "score"] == 81
    assert frame.loc[first, "reasons"] == ["Raises odds: asked about pricing"]

    store.log_model_run({"n_train": 1200, "auc": 0.83, "baseline_auc": 0.8}, db_path=db)
    run = store.latest_model_run(db)
    assert run is not None
    assert run["n_train"] == 1200
    assert run["auc"] == pytest.approx(0.83)


def test_seed_demo_is_idempotent(db) -> None:
    """Seeding twice does not duplicate leads."""
    from leadpilot.data import seed_demo_leads

    first = seed_demo_leads(db)
    second = seed_demo_leads(db)
    assert first == 25
    assert second == 0
    assert len(store.list_leads(db)) == 25
