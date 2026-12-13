"""The lead scoring model: training, scoring, SHAP explanations, retraining.

All model logic lives here. The UI never imports xgboost or shap directly.
"""

from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from pathlib import Path
from types import ModuleType

import numpy as np
import pandas as pd
import shap
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBClassifier

from leadpilot import data, explain, metrics
from leadpilot.config import (
    FEATURE_NAMES,
    MIN_CLOSED_LEADS,
    MODEL_PATH,
    RANDOM_SEED,
    RETRAIN_REPEAT,
    SYNTHETIC_CSV_PATH,
    TEST_SIZE,
)
from leadpilot.features import to_features

logger = logging.getLogger(__name__)


class ModelNotTrainedError(RuntimeError):
    """Raised when scoring is attempted before training or loading a model."""


class LeadScorer:
    """XGBoost lead scorer with SHAP explanations and JSON persistence."""

    def __init__(self) -> None:
        """Create an empty scorer that must be trained or loaded first."""
        self.model: XGBClassifier | None = None
        self.explainer: shap.TreeExplainer | None = None
        self.feature_names: list[str] = list(FEATURE_NAMES)
        self.metrics: dict = {}

    @property
    def is_trained(self) -> bool:
        """True when a model is ready to score leads."""
        return self.model is not None and self.explainer is not None

    def train(self, frame: pd.DataFrame) -> dict:
        """Train on a labelled lead table and return held-out metrics.

        Args:
            frame: Raw leads with a binary ``won`` column.

        Returns:
            Metrics dict with ``auc``, ``precision``, ``recall``,
            ``baseline_auc``, ``n_train`` and ``n_test``.

        Raises:
            ValueError: If ``won`` is missing or has only one class.
        """
        if "won" not in frame.columns:
            raise ValueError("Training data needs a 'won' column")
        labels = pd.to_numeric(frame["won"], errors="coerce")
        if labels.isna().any() or labels.nunique() < 2:
            raise ValueError("Training data needs both won and lost leads")

        features = to_features(frame).reset_index(drop=True)
        target = labels.astype(int).reset_index(drop=True)
        x_train, x_test, y_train, y_test = train_test_split(
            features,
            target,
            test_size=TEST_SIZE,
            random_state=RANDOM_SEED,
            stratify=target,
        )

        model = XGBClassifier(
            n_estimators=200,
            max_depth=4,
            learning_rate=0.05,
            eval_metric="logloss",
            # Mild leaf and L2 constraints: 1200 training rows overfit easily
            # with the tree defaults, and held-out AUC improves with them.
            min_child_weight=20,
            reg_lambda=10,
            random_state=RANDOM_SEED,
        )
        model.fit(x_train, y_train)
        probabilities = model.predict_proba(x_test)[:, 1]
        result = metrics.classification_metrics(y_test, probabilities)

        baseline = make_pipeline(
            StandardScaler(),
            LogisticRegression(max_iter=1000, random_state=RANDOM_SEED),
        )
        baseline.fit(x_train, y_train)
        baseline_probabilities = baseline.predict_proba(x_test)[:, 1]
        baseline_auc = metrics.classification_metrics(y_test, baseline_probabilities)["auc"]

        self.model = model
        self.explainer = shap.TreeExplainer(model)
        self.feature_names = list(FEATURE_NAMES)
        self.metrics = {
            **result,
            "baseline_auc": baseline_auc,
            "n_train": len(x_train),
            "n_test": len(x_test),
            "feature_names": list(FEATURE_NAMES),
            "trained_at": _now(),
        }
        logger.info(
            "Trained XGBoost on %s rows: AUC %.3f, baseline %.3f",
            len(x_train),
            result["auc"],
            baseline_auc,
        )
        return dict(self.metrics)

    def predict_proba(self, frame: pd.DataFrame) -> np.ndarray:
        """Return win probabilities for raw leads.

        Raises:
            ModelNotTrainedError: If no model is trained or loaded.
        """
        self._ensure_trained()
        features = to_features(frame).reset_index(drop=True)
        assert self.model is not None
        return np.asarray(self.model.predict_proba(features)[:, 1], dtype=float)

    def shap_values(self, frame: pd.DataFrame) -> np.ndarray:
        """Return SHAP contributions for raw leads, one row per lead."""
        self._ensure_trained()
        features = to_features(frame).reset_index(drop=True)
        assert self.explainer is not None
        return explain.shap_row_values(self.explainer.shap_values(features))

    def score(self, frame: pd.DataFrame) -> list[dict]:
        """Score raw leads and explain each one.

        Args:
            frame: One or more raw leads.

        Returns:
            One dict per lead with ``score`` (int 0 to 100) and ``reasons``
            (two plain-English strings).
        """
        self._ensure_trained()
        features = to_features(frame).reset_index(drop=True)
        assert self.model is not None and self.explainer is not None
        probabilities = np.asarray(self.model.predict_proba(features)[:, 1], dtype=float)
        raw = explain.shap_row_values(self.explainer.shap_values(features))
        contributions = explain.collapse_source_contributions(raw, features)
        reasons = explain.reasons_for_frame(contributions)
        return [
            {
                "score": round(float(probability) * 100),
                "reasons": reason_list,
            }
            for probability, reason_list in zip(probabilities, reasons, strict=True)
        ]

    def save(self, path: Path | str = MODEL_PATH) -> None:
        """Save the model as XGBoost JSON plus a small JSON sidecar.

        Args:
            path: Target model path ending in ``.json``.

        Raises:
            ModelNotTrainedError: If there is nothing to save.
        """
        self._ensure_trained()
        target = Path(path)
        target.parent.mkdir(parents=True, exist_ok=True)
        assert self.model is not None
        self.model.save_model(target)
        sidecar = _sidecar_path(target)
        sidecar.write_text(
            json.dumps(
                {
                    "metrics": self.metrics,
                    "feature_names": self.feature_names,
                    "saved_at": _now(),
                },
                indent=2,
            ),
            encoding="utf-8",
        )
        logger.info("Saved model to %s", target)

    def load(self, path: Path | str = MODEL_PATH) -> None:
        """Load a model and its sidecar metadata.

        Args:
            path: Model path written by :meth:`save`.

        Raises:
            FileNotFoundError: If the model file is missing.
            ModelNotTrainedError: If the sidecar is missing or unreadable.
        """
        target = Path(path)
        if not target.exists():
            raise FileNotFoundError(f"Model file not found: {target}")
        sidecar = _sidecar_path(target)
        if not sidecar.exists():
            raise ModelNotTrainedError(f"Model metadata not found: {sidecar}")

        model = XGBClassifier()
        model.load_model(target)
        metadata = json.loads(sidecar.read_text(encoding="utf-8"))
        self.model = model
        self.explainer = shap.TreeExplainer(model)
        self.feature_names = list(metadata.get("feature_names", FEATURE_NAMES))
        self.metrics = dict(metadata.get("metrics", {}))
        logger.info("Loaded model from %s", target)

    def _ensure_trained(self) -> None:
        """Raise a clear error when the scorer has no model."""
        if not self.is_trained:
            raise ModelNotTrainedError(
                "The lead scorer is not trained. Run scripts/train.py or call load()."
            )


def retrain(
    store: ModuleType,
    scorer: LeadScorer,
    db_path: Path | str | None = None,
    seed: int = RANDOM_SEED,
    model_path: Path | str = MODEL_PATH,
) -> dict:
    """Retrain on closed outcomes, refresh open-lead scores, and log the run.

    Closed leads are repeated :data:`leadpilot.config.RETRAIN_REPEAT` times so a
    handful of real outcomes can move a model trained on synthetic data.

    Args:
        store: The ``leadpilot.store`` module (or a compatible one).
        scorer: Scorer to update in place with the new model.
        db_path: Optional database path, used by tests.
        seed: Seed for the synthetic base data.
        model_path: Where to save the retrained model.

    Returns:
        Dict with ``old_auc``, ``new_auc``, ``n_closed``, ``changes`` (list of
        (name, old_score, new_score)) and ``metrics``.

    Raises:
        ValueError: If fewer than five leads are closed.
    """
    closed = store.closed_leads(db_path)
    if len(closed) < MIN_CLOSED_LEADS:
        raise ValueError(
            f"Need at least {MIN_CLOSED_LEADS} closed leads to retrain. "
            f"You have {len(closed)}."
        )

    raw_columns = [
        "name",
        "source",
        "company_size",
        "days_since_contact",
        "touchpoints",
        "asked_pricing",
        "budget_mentioned",
        "won",
    ]
    closed_rows = closed.loc[:, raw_columns].copy()
    base = data.generate_leads(seed=seed).loc[:, raw_columns]
    # Documented weighting: each real outcome counts RETRAIN_REPEAT times.
    combined = pd.concat([base] + [closed_rows] * RETRAIN_REPEAT, ignore_index=True)
    data.write_synthetic_csv(base, SYNTHETIC_CSV_PATH)

    new_scorer = LeadScorer()
    new_metrics = new_scorer.train(combined)

    before = store.list_leads(db_path)
    old_scores = {
        int(row["id"]): (None if pd.isna(row["score"]) else int(row["score"]))
        for _, row in before.iterrows()
    }

    open_rows = store.open_leads(db_path)
    changes: list[tuple[str, int | None, int]] = []
    if not open_rows.empty:
        results = new_scorer.score(open_rows)
        store.update_scores(
            [
                {"id": int(lead_id), "score": result["score"], "reasons": result["reasons"]}
                for lead_id, result in zip(open_rows["id"], results, strict=True)
            ],
            db_path,
        )
        for (_, row), result in zip(open_rows.iterrows(), results, strict=True):
            old_score = old_scores.get(int(row["id"]))
            if old_score != result["score"]:
                changes.append((str(row["name"]), old_score, result["score"]))

    new_scorer.save(model_path)
    store.log_model_run(new_metrics, db_path)

    old_auc = float(scorer.metrics.get("auc", 0.0))
    scorer.model = new_scorer.model
    scorer.explainer = new_scorer.explainer
    scorer.feature_names = new_scorer.feature_names
    scorer.metrics = new_scorer.metrics

    logger.info(
        "Retrained on %s closed leads: AUC %.3f -> %.3f, %s scores changed",
        len(closed),
        old_auc,
        new_metrics["auc"],
        len(changes),
    )
    return {
        "old_auc": old_auc,
        "new_auc": float(new_metrics["auc"]),
        "n_closed": len(closed),
        "changes": changes,
        "metrics": new_metrics,
    }


def _sidecar_path(path: Path) -> Path:
    """Return the metadata path for a model path."""
    return path.with_name(f"{path.stem}.meta.json")


def _now() -> str:
    """Return an ISO UTC timestamp."""
    return datetime.now(timezone.utc).isoformat(timespec="seconds")  # noqa: UP017
