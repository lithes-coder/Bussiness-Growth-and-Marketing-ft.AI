# Design decisions

Short records of the choices that shape LeadPilot. Each record lists the
context, the decision and the trade-off.

## ADR 1: XGBoost for scoring

**Context.** Lead tables are small and tabular, and the owner must see why a
score is high or low.

**Decision.** Use `xgboost.XGBClassifier` with SHAP `TreeExplainer` for exact
per-lead contributions. Add a logistic regression baseline on the same split so
the UI can compare.

**Consequences.** Fast offline training and native JSON persistence. On the
synthetic generator (which is linear in the log-odds) the baseline is
competitive; on real, nonlinear data trees should earn their place.

## ADR 2: Template messages instead of an LLM

**Context.** The product must run fully offline with no paid APIs or keys, and
follow-up text must be predictable.

**Decision.** Ship eight hand-written templates keyed by score band, channel and
status, filled from lead fields with safe fallbacks.

**Consequences.** No cost, no latency, no hallucination, and fully testable. The
text is less personal than an LLM draft; an LLM path is on the roadmap.

## ADR 3: SQLite with plain sqlite3

**Context.** Single-user local prototype with a few hundred leads at most.

**Decision.** Store leads and model runs in `data/leadpilot.db` with the built-in
`sqlite3` module and one connection per call. No ORM.

**Consequences.** Zero setup and easy inspection. Concurrent writers and
multi-tenant use are out of scope for now.

## ADR 4: Streamlit for the prototype

**Context.** The value of the product is the score, the reason and the follow-up
draft, not a custom front end.

**Decision.** Build one Streamlit page with a form, a scored table, a detail
panel and a retrain section, styled with a small CSS block.

**Consequences.** The whole UI is one Python file and needs no JavaScript. Deep
interaction design is limited by Streamlit reruns; a custom front end can come
later if the product proves useful.

## ADR 5: Synthetic data first

**Context.** No real lead history is available at the start, and the retrain loop
must be demonstrable on day one.

**Decision.** Generate 1500 synthetic leads from a documented latent-logit model
with fixed seed, and repeat each closed lead three times during retraining so a
few real outcomes can move the model.

**Consequences.** The demo works offline and is reproducible. The measured AUC
describes the generator, not the market. Real data can replace the synthetic base
later because features and store are unchanged.
