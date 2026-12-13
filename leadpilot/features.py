"""The single place where raw lead fields become model inputs.

Both training and scoring call :func:`to_features`, so the two paths cannot
drift apart.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping

import pandas as pd

from leadpilot.config import FEATURE_NAMES, SOURCES

RawLead = Mapping[str, object]

_NUMERIC_FIELDS = ("company_size", "days_since_contact", "touchpoints")
_BOOLEAN_FIELDS = ("asked_pricing", "budget_mentioned")


def _as_frame(data: RawLead | Iterable[RawLead] | pd.DataFrame) -> pd.DataFrame:
    """Return the input as a DataFrame without changing its index."""
    if isinstance(data, pd.DataFrame):
        return data
    if isinstance(data, Mapping):
        return pd.DataFrame([data])
    return pd.DataFrame(list(data))


def to_features(data: RawLead | Iterable[RawLead] | pd.DataFrame) -> pd.DataFrame:
    """Turn raw lead fields into the model feature matrix.

    The result always has every column in :data:`leadpilot.config.FEATURE_NAMES`
    and in that exact order. Source is one-hot encoded with all five columns
    present, even when a batch contains only one source.

    Args:
        data: One lead dict, a list of lead dicts, or a DataFrame.

    Returns:
        A numeric DataFrame with one row per lead.

    Raises:
        ValueError: If a required raw field is missing or has a bad type.
    """
    frame = _as_frame(data)
    required = ("source", *_NUMERIC_FIELDS, *_BOOLEAN_FIELDS)
    missing = [column for column in required if column not in frame.columns]
    if missing:
        raise ValueError(f"Missing lead fields: {', '.join(missing)}")

    sources = frame["source"].astype(str).str.strip().str.lower()
    out = pd.DataFrame(index=frame.index)

    for source in SOURCES:
        out[f"source_{source}"] = (sources == source).astype(int)

    for field in _NUMERIC_FIELDS:
        values = pd.to_numeric(frame[field], errors="coerce")
        if values.isna().any():
            raise ValueError(f"Field '{field}' must be numeric for every lead")
        out[field] = values.astype(int)

    for field in _BOOLEAN_FIELDS:
        out[field] = frame[field].map(_as_int).astype(int)

    return out.loc[:, list(FEATURE_NAMES)]


def _as_int(value: object) -> int:
    """Convert one boolean-like value to 0 or 1."""
    if isinstance(value, str):
        return int(value.strip().lower() in {"1", "true", "yes", "y"})
    if pd.isna(value):
        return 0
    return int(bool(value))
