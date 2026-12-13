"""Score and classification metrics helpers used by the UI and scripts.

These are thin wrappers over scikit-learn plus simple score distribution
helpers, so the UI contains no machine-learning code.
"""

from __future__ import annotations

from collections.abc import Sequence

import numpy as np
import pandas as pd
from sklearn.metrics import (
    precision_score,
    recall_score,
    roc_auc_score,
)

from leadpilot.config import HOT_THRESHOLD, WARM_THRESHOLD


def classification_metrics(
    y_true: Sequence[int] | np.ndarray,
    y_prob: Sequence[float] | np.ndarray,
    threshold: float = 0.5,
) -> dict[str, float]:
    """Return AUC, precision and recall for probabilities against labels.

    Args:
        y_true: Binary win labels.
        y_prob: Predicted win probabilities.
        threshold: Probability above which a lead is predicted as won.

    Returns:
        Dict with ``auc``, ``precision`` and ``recall`` keys.

    Raises:
        ValueError: If the labels contain only one class.
    """
    truth = np.asarray(y_true).astype(int)
    probabilities = np.asarray(y_prob, dtype=float)
    if len(np.unique(truth)) < 2:
        raise ValueError("AUC needs both won and lost examples")
    predicted = (probabilities >= threshold).astype(int)
    return {
        "auc": float(roc_auc_score(truth, probabilities)),
        "precision": float(precision_score(truth, predicted, zero_division=0)),
        "recall": float(recall_score(truth, predicted, zero_division=0)),
    }


def score_band(score: int) -> str:
    """Return ``hot``, ``warm`` or ``cold`` for a 0 to 100 score."""
    if score >= HOT_THRESHOLD:
        return "hot"
    if score >= WARM_THRESHOLD:
        return "warm"
    return "cold"


def score_distribution(scores: Sequence[int] | pd.Series) -> pd.DataFrame:
    """Return lead counts per score band, in hot, warm, cold order."""
    series = pd.Series(list(scores), dtype="float")
    bands = series.map(lambda value: score_band(int(value)) if pd.notna(value) else "unscored")
    counts = bands.value_counts().reindex(["hot", "warm", "cold", "unscored"], fill_value=0)
    return counts.rename_axis("band").reset_index(name="count")


def win_rate(frame: pd.DataFrame) -> float:
    """Return the win rate among closed leads, or 0.0 when none are closed."""
    if frame.empty or "status" not in frame.columns:
        return 0.0
    closed = frame[frame["status"].isin(["won", "lost"])]
    if closed.empty:
        return 0.0
    return float((closed["status"] == "won").mean())
