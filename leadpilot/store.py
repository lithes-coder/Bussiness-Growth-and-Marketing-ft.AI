"""SQLite persistence for leads and model runs.

No ORM: plain ``sqlite3`` with a connection per call, so Streamlit reruns and
CLI scripts never share a handle.
"""

from __future__ import annotations

import json
import logging
import sqlite3
from collections.abc import Iterable, Mapping, Sequence
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd

from leadpilot.config import (
    CLOSED_STATUSES,
    DB_PATH,
    MAX_COMPANY_SIZE,
    MAX_DAYS_SINCE_CONTACT,
    MAX_NAME_LENGTH,
    MAX_TOUCHPOINTS,
    MIN_COMPANY_SIZE,
    OPEN_STATUSES,
    SOURCES,
    STATUSES,
)

logger = logging.getLogger(__name__)

_PATH = Path | str | None

LEAD_COLUMNS: tuple[str, ...] = (
    "id",
    "name",
    "source",
    "company_size",
    "days_since_contact",
    "touchpoints",
    "asked_pricing",
    "budget_mentioned",
    "status",
    "score",
    "reasons",
    "created_at",
)

_SCHEMA = """
CREATE TABLE IF NOT EXISTS leads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    source TEXT NOT NULL,
    company_size INTEGER NOT NULL,
    days_since_contact INTEGER NOT NULL,
    touchpoints INTEGER NOT NULL,
    asked_pricing INTEGER NOT NULL,
    budget_mentioned INTEGER NOT NULL,
    status TEXT NOT NULL,
    score INTEGER,
    reasons TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS model_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at TEXT NOT NULL,
    n_train INTEGER NOT NULL,
    auc REAL NOT NULL,
    baseline_auc REAL NOT NULL
);
"""


def _resolve(db_path: _PATH) -> Path:
    """Return the database path, defaulting to the project database."""
    return Path(db_path) if db_path is not None else DB_PATH


def _connect(db_path: _PATH = None) -> sqlite3.Connection:
    """Open a connection to the database, creating its folder first."""
    path = _resolve(db_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(path)
    connection.row_factory = sqlite3.Row
    return connection


def init_db(db_path: _PATH = None) -> None:
    """Create the tables if they do not exist."""
    with closing(_connect(db_path)) as connection:
        connection.executescript(_SCHEMA)
        connection.commit()
    logger.info("Initialised database at %s", _resolve(db_path))


def add_lead(
    name: str,
    source: str,
    company_size: int,
    days_since_contact: int,
    touchpoints: int,
    asked_pricing: bool,
    budget_mentioned: bool,
    status: str = "new",
    score: int | None = None,
    reasons: Sequence[str] | None = None,
    db_path: _PATH = None,
) -> int:
    """Validate and insert one lead.

    Args:
        name: Lead name, 1 to 100 characters.
        source: One of the five allowed sources.
        company_size: Employees, 1 to 1000.
        days_since_contact: Days since last contact, 0 to 365.
        touchpoints: Number of interactions, 0 to 50.
        asked_pricing: Whether the lead asked about pricing.
        budget_mentioned: Whether the lead mentioned a budget.
        status: One of new, contacted, interested, won, lost.
        score: Optional 0 to 100 score.
        reasons: Optional explanation strings.
        db_path: Optional database path, used by tests.

    Returns:
        The new lead id.

    Raises:
        ValueError: If any field is outside its allowed range or value set.
    """
    clean_name = _validate_name(name)
    if source not in SOURCES:
        raise ValueError(f"source must be one of {', '.join(SOURCES)}")
    company = _validate_int("company_size", company_size, MIN_COMPANY_SIZE, MAX_COMPANY_SIZE)
    days = _validate_int("days_since_contact", days_since_contact, 0, MAX_DAYS_SINCE_CONTACT)
    touches = _validate_int("touchpoints", touchpoints, 0, MAX_TOUCHPOINTS)
    if status not in STATUSES:
        raise ValueError(f"status must be one of {', '.join(STATUSES)}")
    if score is not None and not 0 <= int(score) <= 100:
        raise ValueError("score must be between 0 and 100")

    with closing(_connect(db_path)) as connection:
        cursor = connection.execute(
            """
            INSERT INTO leads (
                name, source, company_size, days_since_contact, touchpoints,
                asked_pricing, budget_mentioned, status, score, reasons, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                clean_name,
                source,
                company,
                days,
                touches,
                int(bool(asked_pricing)),
                int(bool(budget_mentioned)),
                status,
                None if score is None else int(score),
                json.dumps(list(reasons)) if reasons else None,
                _now(),
            ),
        )
        connection.commit()
        lead_id = int(cursor.lastrowid or 0)
    logger.info("Added lead %s (%s, %s)", lead_id, clean_name, source)
    return lead_id


def list_leads(db_path: _PATH = None) -> pd.DataFrame:
    """Return every lead, newest first, with reasons parsed into lists."""
    return _read_leads("SELECT * FROM leads ORDER BY created_at DESC, id DESC", db_path)


def closed_leads(db_path: _PATH = None) -> pd.DataFrame:
    """Return leads with status won or lost, plus a binary ``won`` column."""
    placeholders = ", ".join("?" for _ in CLOSED_STATUSES)
    frame = _read_leads(
        f"SELECT * FROM leads WHERE status IN ({placeholders}) ORDER BY id",
        db_path,
        tuple(CLOSED_STATUSES),
    )
    frame["won"] = (frame["status"] == "won").astype(int)
    return frame


def open_leads(db_path: _PATH = None) -> pd.DataFrame:
    """Return leads that are not yet won or lost."""
    placeholders = ", ".join("?" for _ in OPEN_STATUSES)
    return _read_leads(
        f"SELECT * FROM leads WHERE status IN ({placeholders}) ORDER BY id",
        db_path,
        tuple(OPEN_STATUSES),
    )


def update_status(lead_id: int, status: str, db_path: _PATH = None) -> None:
    """Change one lead's status.

    Raises:
        ValueError: If the status is not allowed or the lead does not exist.
    """
    if status not in STATUSES:
        raise ValueError(f"status must be one of {', '.join(STATUSES)}")
    with closing(_connect(db_path)) as connection:
        cursor = connection.execute(
            "UPDATE leads SET status = ? WHERE id = ?", (status, int(lead_id))
        )
        connection.commit()
        if cursor.rowcount == 0:
            raise ValueError(f"No lead with id {lead_id}")
    logger.info("Lead %s moved to %s", lead_id, status)


def update_scores(rows: Iterable[Mapping[str, object]], db_path: _PATH = None) -> None:
    """Store scores and reasons for many leads in one transaction.

    Each row needs ``id`` (or ``lead_id``), ``score`` and ``reasons``.
    """
    payload = []
    for row in rows:
        lead_id = row.get("id", row.get("lead_id"))
        if lead_id is None:
            raise ValueError("Each score row needs an id")
        score = int(row["score"])  # type: ignore[arg-type]
        reasons = row.get("reasons") or []
        payload.append(
            (score, json.dumps(list(reasons)), int(lead_id))  # type: ignore[arg-type]
        )
    if not payload:
        return
    with closing(_connect(db_path)) as connection:
        connection.executemany(
            "UPDATE leads SET score = ?, reasons = ? WHERE id = ?", payload
        )
        connection.commit()
    logger.info("Updated scores for %s leads", len(payload))


def log_model_run(metrics: Mapping[str, object], db_path: _PATH = None) -> int:
    """Record one model run in ``model_runs``.

    Args:
        metrics: Dict with ``n_train``, ``auc`` and ``baseline_auc``.
        db_path: Optional database path, used by tests.

    Returns:
        The new run id.
    """
    with closing(_connect(db_path)) as connection:
        cursor = connection.execute(
            """
            INSERT INTO model_runs (created_at, n_train, auc, baseline_auc)
            VALUES (?, ?, ?, ?)
            """,
            (
                _now(),
                int(metrics.get("n_train", 0)),  # type: ignore[arg-type]
                float(metrics.get("auc", 0.0)),  # type: ignore[arg-type]
                float(metrics.get("baseline_auc", 0.0)),  # type: ignore[arg-type]
            ),
        )
        connection.commit()
        run_id = int(cursor.lastrowid or 0)
    logger.info("Logged model run %s", run_id)
    return run_id


def latest_model_run(db_path: _PATH = None) -> dict | None:
    """Return the newest model run row as a dict, or None."""
    with closing(_connect(db_path)) as connection:
        row = connection.execute(
            "SELECT * FROM model_runs ORDER BY id DESC LIMIT 1"
        ).fetchone()
    return dict(row) if row else None


def _read_leads(sql: str, db_path: _PATH, params: tuple = ()) -> pd.DataFrame:
    """Run a lead query and return a typed DataFrame with reason lists."""
    with closing(_connect(db_path)) as connection:
        frame = pd.read_sql_query(sql, connection, params=params)
    if frame.empty:
        frame = pd.DataFrame(columns=list(LEAD_COLUMNS))
    frame["reasons"] = frame["reasons"].apply(_parse_reasons)
    return frame


def _parse_reasons(value: object) -> list[str]:
    """Turn a stored JSON reason list into a Python list."""
    if isinstance(value, list):
        return value
    if not value:
        return []
    try:
        parsed = json.loads(str(value))
    except json.JSONDecodeError:
        return [str(value)]
    return [str(item) for item in parsed] if isinstance(parsed, list) else []


def _validate_name(name: str) -> str:
    """Check and trim the lead name."""
    clean = str(name or "").strip()
    if not clean:
        raise ValueError("name must not be empty")
    if len(clean) > MAX_NAME_LENGTH:
        raise ValueError(f"name must be at most {MAX_NAME_LENGTH} characters")
    return clean


def _validate_int(field: str, value: object, low: int, high: int) -> int:
    """Check that a value is a whole number inside a range."""
    if isinstance(value, bool) or not isinstance(value, (int, float)) or int(value) != value:
        raise ValueError(f"{field} must be a whole number between {low} and {high}")
    number = int(value)
    if not low <= number <= high:
        raise ValueError(f"{field} must be between {low} and {high}")
    return number


def _now() -> str:
    """Return an ISO timestamp in UTC."""
    return datetime.now(timezone.utc).isoformat(timespec="seconds")  # noqa: UP017
