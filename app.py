"""Streamlit UI for LeadPilot. All scoring logic lives in the leadpilot package."""

from __future__ import annotations

import logging

import pandas as pd
import streamlit as st

from leadpilot import data, store
from leadpilot.config import (
    HOT_THRESHOLD,
    MODEL_PATH,
    SOURCES,
    WARM_COLOR,
    WARM_THRESHOLD,
)
from leadpilot.messages import draft_message
from leadpilot.metrics import win_rate
from leadpilot.model import LeadScorer, retrain

logger = logging.getLogger(__name__)

_CSS = """
<style>
html, body, [class*="css"] {
    font-family: -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
}
.block-container { padding-top: 2rem; padding-bottom: 3rem; max-width: 1200px; }
h1, h2, h3 { color: #14213D; letter-spacing: -0.01em; }
div[data-testid="stMetric"] {
    background: #F7F9FC; border: 1px solid #E3E8EF;
    border-radius: 12px; padding: 14px 16px;
}
div[data-testid="stMetricLabel"] p { font-size: 0.82rem; color: #4B5563; }
div[data-testid="stMetricValue"] { font-size: 1.7rem; color: #1F4E79; }
div[data-testid="stForm"] {
    border: 1px solid #E3E8EF; border-radius: 12px;
    padding: 18px 20px; background: #FFFFFF;
}
.stButton > button {
    border-radius: 8px; border: 1px solid #1F4E79; color: #1F4E79;
    background: #FFFFFF; font-weight: 600;
}
.stButton > button[kind="primary"] {
    background: #1F4E79; color: #FFFFFF; border-color: #1F4E79;
}
.stButton > button:hover { border-color: #163A5A; color: #163A5A; }
.stButton > button[kind="primary"]:hover { background: #163A5A; color: #FFFFFF; }
.lp-score { display: flex; align-items: baseline; gap: 12px; margin: 4px 0 8px 0; }
.lp-score-value { font-size: 3rem; font-weight: 700; color: #1F4E79; line-height: 1; }
.lp-score-caption { font-size: 1rem; color: #4B5563; }
.lp-section { margin-top: 1rem; }
</style>
"""


@st.cache_resource(show_spinner="Preparing the lead scoring model...")
def _get_scorer() -> LeadScorer:
    """Load the saved model, or train one from synthetic data if it is missing."""
    scorer = LeadScorer()
    if MODEL_PATH.exists():
        try:
            scorer.load(MODEL_PATH)
            return scorer
        except (OSError, ValueError, RuntimeError) as exc:
            logger.warning("Could not load model (%s); retraining", exc)
    scorer.train(data.generate_leads())
    scorer.save(MODEL_PATH)
    return scorer


def _score_missing(scorer: LeadScorer) -> pd.DataFrame:
    """Score any lead that has no score yet, then return all leads."""
    leads = store.list_leads()
    if not leads.empty:
        missing = leads[leads["score"].isna()]
        if not missing.empty:
            results = scorer.score(missing)
            store.update_scores(
                [
                    {"id": int(lead_id), "score": result["score"],
                     "reasons": result["reasons"]}
                    for lead_id, result in zip(missing["id"], results, strict=True)
                ]
            )
            leads = store.list_leads()
    return leads


def _inject_css() -> None:
    """Add the small styling block."""
    st.markdown(_CSS, unsafe_allow_html=True)


def _flash(message: str) -> None:
    """Remember a message for the next rerun."""
    st.session_state["flash"] = message


def _render_flash() -> None:
    """Show and clear a pending flash message."""
    message = st.session_state.pop("flash", None)
    if message:
        st.success(message)


def _render_header(scorer: LeadScorer) -> None:
    """Render the title and model summary subtitle."""
    metrics = scorer.metrics
    st.title("LeadPilot: know who to call next, and why")
    st.caption(
        f"Model AUC {float(metrics.get('auc', 0)):.3f} vs baseline "
        f"{float(metrics.get('baseline_auc', 0)):.3f} "
        f"on {int(metrics.get('n_train', 0)):,} training leads."
    )


def _render_kpis(leads: pd.DataFrame, scorer: LeadScorer) -> None:
    """Render the four KPI cards."""
    total = len(leads)
    hot = int((leads["score"].fillna(0) >= HOT_THRESHOLD).sum()) if total else 0
    closed = leads[leads["status"].isin(["won", "lost"])] if total else leads
    auc = float(scorer.metrics.get("auc", 0.0))
    baseline = float(scorer.metrics.get("baseline_auc", 0.0))

    columns = st.columns(4)
    columns[0].metric("Total leads", total)
    columns[1].metric("Hot leads", hot, help=f"Score {HOT_THRESHOLD} or higher")
    columns[2].metric(
        "Closed / win rate",
        f"{len(closed)} / {win_rate(leads) * 100:.0f}%",
        help="Win rate is computed among closed leads only",
    )
    columns[3].metric("Model AUC", f"{auc:.3f}", delta=f"{auc - baseline:+.3f} vs baseline")


def _render_add_form(scorer: LeadScorer) -> None:
    """Render the add-lead form and score the new lead on submit."""
    error = st.session_state.pop("form_error", None)
    if error:
        st.error(error)

    with st.form("add_lead_form", clear_on_submit=True):
        st.subheader("Add a lead")
        left, middle, right = st.columns(3)
        name = left.text_input("Name", max_chars=100, placeholder="e.g. Ananya Patel")
        source = middle.selectbox("Source", list(SOURCES))
        company_size = right.number_input("Company size", 1, 1000, 50)
        days = left.number_input("Days since contact", 0, 365, 3)
        touchpoints = middle.number_input("Touchpoints", 0, 50, 2)
        asked_pricing = right.checkbox("Asked about pricing")
        budget_mentioned = left.checkbox("Mentioned a budget")
        submitted = st.form_submit_button("Add and score", type="primary")

    if not submitted:
        return

    lead = {
        "name": name,
        "source": source,
        "company_size": int(company_size),
        "days_since_contact": int(days),
        "touchpoints": int(touchpoints),
        "asked_pricing": bool(asked_pricing),
        "budget_mentioned": bool(budget_mentioned),
    }
    try:
        lead_id = store.add_lead(**lead)
    except ValueError as exc:
        st.session_state["form_error"] = str(exc)
        st.rerun()
    result = scorer.score([lead])[0]
    store.update_scores([{"id": lead_id, "score": result["score"],
                          "reasons": result["reasons"]}])
    _flash(f"Added {lead['name']} with score {result['score']} out of 100.")
    st.rerun()


def _empty_state() -> None:
    """Show the helpful empty state with a demo loader."""
    st.info(
        "No leads yet. Add your first lead with the form above, or load 25 demo "
        "leads to explore scoring, follow-up drafts and retraining."
    )
    if st.button("Load demo leads", type="primary"):
        inserted = data.seed_demo_leads()
        _flash(f"Loaded {inserted} demo leads.")
        st.rerun()


def _render_table(leads: pd.DataFrame) -> None:
    """Render the call-first table with colored score cells."""
    st.subheader("Call these first")
    table = leads.sort_values("score", ascending=False, na_position="last").copy()
    table["reasons"] = table["reasons"].apply(
        lambda items: "; ".join(items) if isinstance(items, list) else ""
    )
    table = table.loc[:, ["name", "source", "status", "score", "reasons"]]
    table["score"] = table["score"].fillna(0).astype(int)

    def color_score(value: int) -> str:
        if value >= HOT_THRESHOLD:
            return "background-color: #DCFCE7; color: #14532D; font-weight: 600;"
        if value >= WARM_THRESHOLD:
            return f"background-color: #FEF3C7; color: {WARM_COLOR}; font-weight: 600;"
        return "background-color: #F3F4F6; color: #4B5563; font-weight: 600;"

    styled = table.style.map(color_score, subset=["score"]).format({"score": "{:d}"})
    st.dataframe(
        styled,
        hide_index=True,
        width="stretch",
        column_config={
            "name": st.column_config.TextColumn("Lead", width="medium"),
            "source": st.column_config.TextColumn("Source", width="small"),
            "status": st.column_config.TextColumn("Status", width="small"),
            "score": st.column_config.NumberColumn("Score", width="small"),
            "reasons": st.column_config.TextColumn("Why", width="large"),
        },
    )


def _render_detail(leads: pd.DataFrame, scorer: LeadScorer) -> None:
    """Render the selected lead detail panel and status actions."""
    st.subheader("Lead detail")
    ordered = leads.sort_values("score", ascending=False, na_position="last")
    labels = {
        int(row["id"]): f"{row['name']} ({int(row['score'] or 0)})"
        for _, row in ordered.iterrows()
    }
    if not labels:
        return
    lead_id = st.selectbox(
        "Select a lead",
        options=list(labels),
        format_func=lambda key: labels[key],
        label_visibility="collapsed",
    )
    row = leads[leads["id"] == lead_id].iloc[0]
    score = int(row["score"] or 0)

    st.markdown(
        f'<div class="lp-score"><span class="lp-score-value">{score}</span>'
        '<span class="lp-score-caption">Win likelihood</span></div>',
        unsafe_allow_html=True,
    )
    st.caption(f"{row['name']} — {row['source']} — status: {row['status']}")

    st.markdown("**Why this score**")
    reasons = row["reasons"] if isinstance(row["reasons"], list) else []
    if reasons:
        for reason in reasons:
            st.markdown(f"- {reason}")
    else:
        st.write("No reasons available for this lead.")

    draft = draft_message(dict(row), score, channel="whatsapp")
    st.text_area(
        "Suggested follow-up (WhatsApp style, edit before sending)",
        value=draft,
        height=170,
        key=f"draft_{lead_id}",
    )
    st.caption("Select the text above and copy it into WhatsApp or your email client.")

    st.markdown('<div class="lp-section"></div>', unsafe_allow_html=True)
    buttons = st.columns(4)
    actions = (
        ("Mark contacted", "contacted"),
        ("Mark interested", "interested"),
        ("Mark won", "won"),
        ("Mark lost", "lost"),
    )
    for column, (label, status) in zip(buttons, actions, strict=True):
        if column.button(label, key=f"status_{lead_id}_{status}",
                         width="stretch"):
            store.update_status(lead_id, status)
            _flash(f"{row['name']} marked {status}.")
            st.rerun()


def _render_retrain(scorer: LeadScorer) -> None:
    """Render the retrain button and the result of the last retrain."""
    st.subheader("Retrain on outcomes")
    st.write(
        "Retraining uses closed leads (won and lost), repeated three times, "
        "on top of the synthetic base data. Open lead scores update immediately."
    )
    if st.button("Retrain on outcomes", type="primary"):
        try:
            result = retrain(store, scorer)
        except ValueError as exc:
            st.session_state["retrain_error"] = str(exc)
            st.session_state.pop("retrain_result", None)
        else:
            st.session_state["retrain_result"] = result
            st.session_state.pop("retrain_error", None)
        st.rerun()

    error = st.session_state.get("retrain_error")
    if error:
        st.warning(error)

    result = st.session_state.get("retrain_result")
    if result:
        st.success(
            f"Retrained on {result['n_closed']} outcomes. "
            f"AUC {result['old_auc']:.3f} to {result['new_auc']:.3f}."
        )
        if result["changes"]:
            changes = pd.DataFrame(
                result["changes"], columns=["name", "old score", "new score"]
            )
            st.dataframe(changes, hide_index=True, width="stretch")
        else:
            st.info("No rounded score changed after this retrain.")


def main() -> None:
    """Run the single-page LeadPilot app."""
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    st.set_page_config(
        page_title="LeadPilot",
        page_icon=None,
        layout="wide",
        initial_sidebar_state="collapsed",
    )
    _inject_css()
    store.init_db()
    scorer = _get_scorer()
    leads = _score_missing(scorer)

    _render_header(scorer)
    _render_flash()
    _render_kpis(leads, scorer)
    st.divider()
    _render_add_form(scorer)
    st.divider()

    if leads.empty:
        _empty_state()
    else:
        _render_table(leads)
        st.divider()
        _render_detail(leads, scorer)
        st.divider()
        _render_retrain(scorer)


if __name__ == "__main__":
    main()
