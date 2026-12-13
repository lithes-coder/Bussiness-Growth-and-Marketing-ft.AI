# LeadPilot showcase

One static page that presents and runs LeadPilot: a Three.js clay sphere that
takes the colour of the score, a live demo of the trained model, the real call
list from the demo database, the five-step loop and the model card.

## Run it

```bash
python scripts/export_site.py              # writes site/model.json from models/lead_scorer.json
python -m http.server 3000 --directory site
```

No build step, no framework. Open `http://localhost:3000`.

## What is real

`site/model.json` is written by `scripts/export_site.py` from the saved model and
`data/leadpilot.db`. It holds:

- the 200 trees packed as a gzipped base64 blob (children, split feature,
  threshold, leaf value, cover), the base margin and the held-out metrics;
- the 25 demo leads with the score, the two reasons and the SHAP values that
  Python computed;
- the score histogram, the win rate per source and the template texts.

`site/engine.js` decodes those trees, walks them for the score and computes the
exact Shapley value of the tree path expectations for the reasons. A lead you
build in the form is therefore scored by the same model that runs in the app.
`scripts/export_site.py` fails if the exported trees disagree with Python.

Run `python scripts/export_site.py` after `scripts/train.py` or after a retrain
in the app. `model.json` is a generated file and is not committed by default.

## Files

| File | Role |
|---|---|
| `index.html` | Page structure: nav, hero, demo, leads, pipeline, model, run |
| `styles.css` | Brown clay design system, responsive layout, motion |
| `app.js` | Form state, rendering, nav scrollspy, reveal animations |
| `engine.js` | Tree scoring, SHAP reasons, draft templates |
| `scene.js` | Three.js hero scene; colour follows the score |
| `model.json` | Exported model, metrics and demo leads (generated) |

The page loads Three.js 0.160.1 from unpkg, so the 3D hero needs a network
connection. The LeadPilot app itself stays fully offline.
