"""Synthetic lead generation and the demo seed used by the app.

The generator follows the rules in the project spec: fixed probabilities per
source, a latent logit with source effects, and Bernoulli labels. Keeping the
noise term keeps the achievable AUC in a realistic range.
"""

from __future__ import annotations

import logging
from pathlib import Path

import numpy as np
import pandas as pd

from leadpilot import store
from leadpilot.config import (
    DEFAULT_N_LEADS,
    RANDOM_SEED,
    SOURCE_EFFECTS,
    SOURCE_PROBABILITIES,
    SOURCES,
    SYNTHETIC_ASKED_PRICING_RATE,
    SYNTHETIC_BASE_LOGIT,
    SYNTHETIC_BUDGET_RATE,
    SYNTHETIC_COMPANY_SIZE_MAX,
    SYNTHETIC_CSV_PATH,
    SYNTHETIC_DAYS_MAX,
    SYNTHETIC_NOISE_SD,
    SYNTHETIC_SIGNAL_SCALE,
    SYNTHETIC_TOUCHPOINT_LAMBDA,
)

logger = logging.getLogger(__name__)

_FIRST_NAMES = (
    "Aarav", "Ananya", "Rohan", "Priya", "Vikram", "Neha", "Karan", "Sneha",
    "Arjun", "Meera", "Rahul", "Ishita", "Siddharth", "Kavya", "Aditya",
    "Pooja", "Nikhil", "Riya", "Manish", "Divya", "Sanjay", "Tara",
    "Farhan", "Zoya", "Amit",
)
_LAST_NAMES = (
    "Sharma", "Patel", "Reddy", "Iyer", "Mehta", "Nair", "Singh", "Gupta",
    "Rao", "Verma", "Joshi", "Kulkarni", "Bose", "Chawla", "Desai",
)


def generate_leads(n: int = DEFAULT_N_LEADS, seed: int = RANDOM_SEED) -> pd.DataFrame:
    """Generate ``n`` synthetic leads with a Bernoulli win label.

    Args:
        n: Number of leads to generate.
        seed: Random seed for reproducible output.

    Returns:
        A DataFrame with raw lead fields plus the binary ``won`` column.

    Raises:
        ValueError: If ``n`` is smaller than 1.
    """
    if n < 1:
        raise ValueError("n must be at least 1")

    rng = np.random.default_rng(seed)
    sources = rng.choice(
        list(SOURCES),
        size=n,
        p=[SOURCE_PROBABILITIES[source] for source in SOURCES],
    )
    company_size = rng.integers(1, SYNTHETIC_COMPANY_SIZE_MAX + 1, size=n)
    days_since_contact = rng.integers(0, SYNTHETIC_DAYS_MAX + 1, size=n)
    touchpoints = rng.poisson(SYNTHETIC_TOUCHPOINT_LAMBDA, size=n)
    asked_pricing = rng.random(n) < SYNTHETIC_ASKED_PRICING_RATE
    budget_mentioned = rng.random(n) < SYNTHETIC_BUDGET_RATE

    source_effect = np.array([SOURCE_EFFECTS[source] for source in sources])
    signal = (
        source_effect
        + 0.004 * np.minimum(company_size, 200)
        - 0.08 * days_since_contact
        + 0.25 * touchpoints
        + 0.9 * asked_pricing.astype(float)
        + 0.6 * budget_mentioned.astype(float)
    )
    logit = (
        SYNTHETIC_BASE_LOGIT
        + SYNTHETIC_SIGNAL_SCALE * signal
        + rng.normal(0.0, SYNTHETIC_NOISE_SD, size=n)
    )
    won = rng.random(n) < _sigmoid(logit)

    names = [
        f"{_FIRST_NAMES[rng.integers(len(_FIRST_NAMES))]} "
        f"{_LAST_NAMES[rng.integers(len(_LAST_NAMES))]}"
        for _ in range(n)
    ]
    frame = pd.DataFrame(
        {
            "name": names,
            "source": sources,
            "company_size": company_size.astype(int),
            "days_since_contact": days_since_contact.astype(int),
            "touchpoints": touchpoints.astype(int),
            "asked_pricing": asked_pricing.astype(int),
            "budget_mentioned": budget_mentioned.astype(int),
            "won": won.astype(int),
        }
    )
    logger.info("Generated %s synthetic leads (win rate %.3f)", n, frame["won"].mean())
    return frame


def write_synthetic_csv(
    frame: pd.DataFrame, path: Path = SYNTHETIC_CSV_PATH
) -> None:
    """Write the generated leads to ``data/synthetic_leads.csv``."""
    path.parent.mkdir(parents=True, exist_ok=True)
    frame.to_csv(path, index=False)
    logger.info("Wrote %s rows to %s", len(frame), path)


def demo_leads() -> list[dict]:
    """Return 25 varied demo leads, including won and lost outcomes."""
    rows: list[dict] = [
        {"name": "Aarav Sharma", "source": "referral", "company_size": 180,
         "days_since_contact": 1, "touchpoints": 6, "asked_pricing": True,
         "budget_mentioned": True, "status": "interested"},
        {"name": "Ananya Patel", "source": "whatsapp", "company_size": 45,
         "days_since_contact": 2, "touchpoints": 4, "asked_pricing": True,
         "budget_mentioned": False, "status": "new"},
        {"name": "Rohan Reddy", "source": "indiamart", "company_size": 120,
         "days_since_contact": 4, "touchpoints": 3, "asked_pricing": False,
         "budget_mentioned": True, "status": "contacted"},
        {"name": "Priya Iyer", "source": "instagram", "company_size": 20,
         "days_since_contact": 9, "touchpoints": 2, "asked_pricing": False,
         "budget_mentioned": False, "status": "new"},
        {"name": "Vikram Mehta", "source": "cold_call", "company_size": 250,
         "days_since_contact": 18, "touchpoints": 1, "asked_pricing": False,
         "budget_mentioned": False, "status": "new"},
        {"name": "Neha Nair", "source": "referral", "company_size": 90,
         "days_since_contact": 0, "touchpoints": 8, "asked_pricing": True,
         "budget_mentioned": True, "status": "interested"},
        {"name": "Karan Singh", "source": "whatsapp", "company_size": 15,
         "days_since_contact": 6, "touchpoints": 3, "asked_pricing": False,
         "budget_mentioned": True, "status": "contacted"},
        {"name": "Sneha Gupta", "source": "instagram", "company_size": 7,
         "days_since_contact": 21, "touchpoints": 0, "asked_pricing": False,
         "budget_mentioned": False, "status": "new"},
        {"name": "Arjun Rao", "source": "indiamart", "company_size": 300,
         "days_since_contact": 3, "touchpoints": 5, "asked_pricing": True,
         "budget_mentioned": True, "status": "interested"},
        {"name": "Meera Verma", "source": "referral", "company_size": 60,
         "days_since_contact": 12, "touchpoints": 2, "asked_pricing": False,
         "budget_mentioned": False, "status": "contacted"},
        {"name": "Rahul Joshi", "source": "cold_call", "company_size": 40,
         "days_since_contact": 25, "touchpoints": 1, "asked_pricing": False,
         "budget_mentioned": False, "status": "new"},
        {"name": "Ishita Kulkarni", "source": "whatsapp", "company_size": 110,
         "days_since_contact": 5, "touchpoints": 7, "asked_pricing": True,
         "budget_mentioned": False, "status": "interested"},
        {"name": "Siddharth Bose", "source": "instagram", "company_size": 35,
         "days_since_contact": 14, "touchpoints": 3, "asked_pricing": False,
         "budget_mentioned": True, "status": "contacted"},
        {"name": "Kavya Chawla", "source": "whatsapp", "company_size": 220,
         "days_since_contact": 2, "touchpoints": 5, "asked_pricing": True,
         "budget_mentioned": True, "status": "new"},
        {"name": "Aditya Desai", "source": "indiamart", "company_size": 75,
         "days_since_contact": 30, "touchpoints": 2, "asked_pricing": False,
         "budget_mentioned": False, "status": "contacted"},
        {"name": "Pooja Sharma", "source": "referral", "company_size": 150,
         "days_since_contact": 8, "touchpoints": 4, "asked_pricing": True,
         "budget_mentioned": False, "status": "new"},
        {"name": "Nikhil Patel", "source": "cold_call", "company_size": 12,
         "days_since_contact": 40, "touchpoints": 0, "asked_pricing": False,
         "budget_mentioned": False, "status": "new"},
        {"name": "Riya Reddy", "source": "instagram", "company_size": 28,
         "days_since_contact": 7, "touchpoints": 6, "asked_pricing": True,
         "budget_mentioned": True, "status": "interested"},
        {"name": "Manish Iyer", "source": "whatsapp", "company_size": 95,
         "days_since_contact": 10, "touchpoints": 1, "asked_pricing": False,
         "budget_mentioned": False, "status": "contacted"},
        {"name": "Divya Mehta", "source": "referral", "company_size": 500,
         "days_since_contact": 1, "touchpoints": 9, "asked_pricing": True,
         "budget_mentioned": True, "status": "new"},
        {"name": "Sanjay Nair", "source": "cold_call", "company_size": 65,
         "days_since_contact": 55, "touchpoints": 1, "asked_pricing": False,
         "budget_mentioned": False, "status": "lost"},
        {"name": "Tara Singh", "source": "instagram", "company_size": 9,
         "days_since_contact": 33, "touchpoints": 0, "asked_pricing": False,
         "budget_mentioned": False, "status": "lost"},
        {"name": "Farhan Gupta", "source": "whatsapp", "company_size": 140,
         "days_since_contact": 3, "touchpoints": 6, "asked_pricing": True,
         "budget_mentioned": True, "status": "won"},
        {"name": "Zoya Rao", "source": "indiamart", "company_size": 80,
         "days_since_contact": 2, "touchpoints": 4, "asked_pricing": True,
         "budget_mentioned": False, "status": "won"},
        {"name": "Amit Verma", "source": "referral", "company_size": 210,
         "days_since_contact": 0, "touchpoints": 7, "asked_pricing": True,
         "budget_mentioned": True, "status": "won"},
    ]
    for row in rows:
        row["won"] = 1 if row["status"] == "won" else 0
    return rows


def seed_demo_leads(db_path: Path | str | None = None) -> int:
    """Insert the demo leads into the store, skipping names that already exist.

    Args:
        db_path: Optional database path, used by tests.

    Returns:
        The number of leads actually inserted.
    """
    store.init_db(db_path)
    existing = set(store.list_leads(db_path)["name"].tolist())
    inserted = 0
    for row in demo_leads():
        if row["name"] in existing:
            continue
        store.add_lead(
            name=row["name"],
            source=row["source"],
            company_size=row["company_size"],
            days_since_contact=row["days_since_contact"],
            touchpoints=row["touchpoints"],
            asked_pricing=row["asked_pricing"],
            budget_mentioned=row["budget_mentioned"],
            status=row["status"],
            db_path=db_path,
        )
        inserted += 1
    logger.info("Seeded %s demo leads (%s skipped)", inserted, 25 - inserted)
    return inserted


def _sigmoid(value: np.ndarray) -> np.ndarray:
    """Numerically stable logistic function."""
    return 1.0 / (1.0 + np.exp(-value))
