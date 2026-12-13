"""CLI: generate synthetic leads, train the scorer, save it, print metrics."""

from __future__ import annotations

import logging
import sys
from pathlib import Path

import pandas as pd

# Allow ``python scripts/train.py`` from the project root.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from leadpilot import data
from leadpilot.config import MODEL_PATH, RANDOM_SEED, SYNTHETIC_CSV_PATH
from leadpilot.model import LeadScorer


def main() -> int:
    """Train and save the model, then print a metrics table."""
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    frame = data.generate_leads(seed=RANDOM_SEED)
    data.write_synthetic_csv(frame, SYNTHETIC_CSV_PATH)

    scorer = LeadScorer()
    metrics = scorer.train(frame)
    scorer.save(MODEL_PATH)

    table = pd.DataFrame(
        {
            "metric": ["rows", "train rows", "test rows", "AUC", "baseline AUC",
                       "precision", "recall"],
            "value": [
                len(frame),
                metrics["n_train"],
                metrics["n_test"],
                round(metrics["auc"], 4),
                round(metrics["baseline_auc"], 4),
                round(metrics["precision"], 4),
                round(metrics["recall"], 4),
            ],
        }
    )
    print(table.to_string(index=False))
    print(f"\nModel saved to {MODEL_PATH}")
    print(f"Data saved to {SYNTHETIC_CSV_PATH}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
