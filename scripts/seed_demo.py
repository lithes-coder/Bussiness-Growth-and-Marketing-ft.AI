"""CLI: insert 25 demo leads so the app starts populated.

Idempotent: leads whose name already exists are skipped.
"""

from __future__ import annotations

import logging
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from leadpilot import data, store
from leadpilot.config import DB_PATH


def main() -> int:
    """Seed demo leads and print a short summary."""
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    store.init_db()
    inserted = data.seed_demo_leads()
    total = len(store.list_leads())
    print(f"Inserted {inserted} new demo leads. Total leads: {total}. Database: {DB_PATH}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
