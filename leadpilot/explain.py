"""Turn SHAP contributions into short, plain-English reasons.

Each feature has an "up" phrase and a "down" phrase so a negative contribution
never reads like a positive one.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence

import numpy as np
import pandas as pd

from leadpilot.config import (
    FEATURE_NAMES,
    FEATURE_PHRASES_DOWN,
    FEATURE_PHRASES_UP,
    SOURCES,
)

_FEATURE_TO_INDEX = {name: index for index, name in enumerate(FEATURE_NAMES)}
_SOURCE_COLUMNS = tuple(f"source_{source}" for source in SOURCES)


def reason_for(feature_name: str, contribution: float) -> str:
    """Return one sentence for a feature and its SHAP value.

    Args:
        feature_name: One of the model feature names.
        contribution: SHAP value; positive raises the win odds.

    Returns:
        A sentence such as ``"Raises odds: asked about pricing"``.

    Raises:
        ValueError: If the feature name is unknown.
    """
    if feature_name not in FEATURE_PHRASES_UP:
        raise ValueError(f"Unknown feature for explanation: {feature_name}")
    if contribution >= 0:
        return f"Raises odds: {FEATURE_PHRASES_UP[feature_name]}"
    return f"Lowers odds: {FEATURE_PHRASES_DOWN[feature_name]}"


def top_reasons(
    contributions: Sequence[float] | np.ndarray,
    feature_names: Sequence[str] = FEATURE_NAMES,
    k: int = 2,
) -> list[str]:
    """Return the ``k`` strongest reasons for one lead.

    Args:
        contributions: SHAP values for one lead, in feature order.
        feature_names: Feature names that match the contributions.
        k: How many reasons to return.

    Returns:
        Up to ``k`` reason strings, strongest absolute contribution first.
        Never empty when at least one feature is available.
    """
    values = np.asarray(contributions, dtype=float).ravel()
    if values.size == 0:
        return []
    names = list(feature_names)
    order = np.argsort(-np.abs(values))[: max(k, 1)]
    return [reason_for(names[index], float(values[index])) for index in order]


def collapse_source_contributions(
    shap_matrix: np.ndarray, feature_frame: pd.DataFrame | np.ndarray
) -> np.ndarray:
    """Fold the one-hot source block into the lead's actual source column.

    XGBoost often splits only on ``source_referral``, so the other source
    dummies get zero SHAP value even when the lead did come from that source.
    The five source columns form one categorical feature, so their combined
    SHAP value is the source effect. This function moves that total onto the
    active source column, which keeps the reason direction correct.

    Args:
        shap_matrix: Raw SHAP values, one row per lead, in feature order.
        feature_frame: The feature rows used for the SHAP values.

    Returns:
        A copy of the SHAP matrix with the source block collapsed.
    """
    matrix = np.array(shap_matrix, dtype=float, copy=True)
    if matrix.ndim == 1:
        matrix = matrix.reshape(1, -1)
    values = feature_frame.to_numpy() if hasattr(feature_frame, "to_numpy") else (
        np.asarray(feature_frame, dtype=float)
    )
    if values.ndim == 1:
        values = values.reshape(1, -1)

    positions = [_FEATURE_TO_INDEX[name] for name in _SOURCE_COLUMNS]
    source_rows = values[:, positions]
    totals = matrix[:, positions].sum(axis=1)
    matrix[:, positions] = 0.0
    active = source_rows.argmax(axis=1)
    for row, column in enumerate(active):
        matrix[row, positions[column]] = totals[row]
    return matrix


def reasons_for_frame(
    shap_matrix: np.ndarray,
    feature_names: Sequence[str] = FEATURE_NAMES,
    k: int = 2,
) -> list[list[str]]:
    """Return reasons for every row of a SHAP matrix.

    Args:
        shap_matrix: Two-dimensional SHAP values, one row per lead.
        feature_names: Feature names that match the columns.
        k: How many reasons per lead.

    Returns:
        A list with one list of reason strings per lead.
    """
    matrix = np.asarray(shap_matrix, dtype=float)
    if matrix.ndim == 1:
        matrix = matrix.reshape(1, -1)
    return [top_reasons(row, feature_names, k) for row in matrix]


def shap_row_values(shap_values: object) -> np.ndarray:
    """Normalise the many SHAP return shapes to a ``(rows, features)`` array.

    Older SHAP versions return a list of arrays, one per class. Newer versions
    return an ``Explanation`` object. This helper always returns the positive
    class contributions.

    Args:
        shap_values: Raw return value from a TreeExplainer call.

    Returns:
        Two-dimensional array of SHAP values.
    """
    values = getattr(shap_values, "values", shap_values)
    if isinstance(values, list):
        values = values[-1]
    matrix = np.asarray(values, dtype=float)
    if matrix.ndim == 3:
        matrix = matrix[..., -1]
    if matrix.ndim == 1:
        matrix = matrix.reshape(1, -1)
    return matrix


def feature_index(feature_name: str) -> int:
    """Return the column position of a feature name."""
    return _FEATURE_TO_INDEX[feature_name]


def contribution_map(
    contributions: Sequence[float] | np.ndarray,
    feature_names: Sequence[str] = FEATURE_NAMES,
) -> Mapping[str, float]:
    """Return ``{feature_name: contribution}`` for one lead."""
    values = np.asarray(contributions, dtype=float).ravel()
    return {name: float(values[index]) for index, name in enumerate(feature_names)}
