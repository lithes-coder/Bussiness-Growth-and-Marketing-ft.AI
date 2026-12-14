"""Build LeadPilot_Project_Documentation.docx.

The document follows the section order of the hackathon reference report, but
every sentence, table and figure is written for LeadPilot from this repository.
"""

from __future__ import annotations

import struct
from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Inches, Pt, RGBColor

ROOT = Path(__file__).resolve().parents[1]
SHOTS = ROOT / "shots"
OUT = ROOT / "LeadPilot_Project_Documentation.docx"

INK = RGBColor(0x14, 0x1B, 0x2E)
BODY = RGBColor(0x23, 0x2B, 0x3D)
ACCENT = RGBColor(0x1F, 0x4E, 0x9C)
MUTED = RGBColor(0x5B, 0x64, 0x78)
HEAD_FILL = "1F3A5F"
BAND_FILL = "EDF2F9"
NOTE_FILL = "F4F6FA"

FIGURE = 0


# ---------------------------------------------------------------- primitives
def add_field(paragraph, instruction: str) -> None:
    run = paragraph.add_run()
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = instruction
    separate = OxmlElement("w:fldChar")
    separate.set(qn("w:fldCharType"), "separate")
    text = OxmlElement("w:t")
    text.text = "1"
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    run._r.append(begin)
    run._r.append(instr)
    run._r.append(separate)
    run._r.append(text)
    run._r.append(end)


def shade(cell, fill: str) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), fill)
    tc_pr.append(shd)


def repeat_header(row) -> None:
    tr_pr = row._tr.get_or_add_trPr()
    flag = OxmlElement("w:tblHeader")
    flag.set(qn("w:val"), "true")
    tr_pr.append(flag)


def cell_text(cell, text: str, *, bold=False, size=9.5, color=BODY) -> None:
    cell.text = ""
    paragraph = cell.paragraphs[0]
    paragraph.paragraph_format.space_before = Pt(2)
    paragraph.paragraph_format.space_after = Pt(2)
    run = paragraph.add_run(text)
    run.bold = bold
    run.font.size = Pt(size)
    run.font.color.rgb = color


def table(headers, rows, widths=None) -> None:
    grid = doc.add_table(rows=1, cols=len(headers))
    grid.style = "Table Grid"
    grid.alignment = WD_TABLE_ALIGNMENT.CENTER
    grid.autofit = False
    head = grid.rows[0]
    repeat_header(head)
    for index, label in enumerate(headers):
        cell = head.cells[index]
        cell_text(cell, label, bold=True, size=9.5, color=RGBColor(0xFF, 0xFF, 0xFF))
        shade(cell, HEAD_FILL)
    for row_data in rows:
        cells = grid.add_row().cells
        for index, value in enumerate(row_data):
            cell_text(cells[index], str(value))
            if index == 0:
                for run in cells[index].paragraphs[0].runs:
                    run.bold = True
    if widths:
        for row in grid.rows:
            for index, width in enumerate(widths):
                row.cells[index].width = Cm(width)
        layout = OxmlElement("w:tblLayout")
        layout.set(qn("w:type"), "fixed")
        grid._tbl.tblPr.append(layout)
        for index, column in enumerate(grid._tbl.tblGrid.gridCol_lst):
            column.w = Cm(widths[index])
    doc.add_paragraph().paragraph_format.space_after = Pt(2)


def para(text: str, *, size=10.5, color=BODY, bold=False, italic=False,
         after=6, before=0, align=None) -> None:
    block = doc.add_paragraph()
    run = block.add_run(text)
    run.font.size = Pt(size)
    run.font.color.rgb = color
    run.bold = bold
    run.italic = italic
    block.paragraph_format.space_after = Pt(after)
    block.paragraph_format.space_before = Pt(before)
    block.paragraph_format.line_spacing = 1.18
    if align:
        block.alignment = align


def bullets(items) -> None:
    for item in items:
        block = doc.add_paragraph(style="List Bullet")
        run = block.add_run(item)
        run.font.size = Pt(10.5)
        run.font.color.rgb = BODY
        block.paragraph_format.space_after = Pt(3)
        block.paragraph_format.line_spacing = 1.15


def h1(text: str) -> None:
    heading = doc.add_heading(text, level=1)
    for run in heading.runs:
        run.font.size = Pt(15.5)
        run.font.color.rgb = ACCENT
        run.font.name = "Calibri"
    heading.paragraph_format.space_before = Pt(16)
    heading.paragraph_format.space_after = Pt(6)
    heading.paragraph_format.keep_with_next = True
    rule = doc.add_paragraph()
    rule.paragraph_format.space_after = Pt(8)
    run = rule.add_run("─" * 74)
    run.font.size = Pt(7)
    run.font.color.rgb = RGBColor(0xC5, 0xCE, 0xDE)


def h2(text: str) -> None:
    heading = doc.add_heading(text, level=2)
    for run in heading.runs:
        run.font.size = Pt(11.5)
        run.font.color.rgb = INK
    heading.paragraph_format.space_before = Pt(12)
    heading.paragraph_format.space_after = Pt(4)
    heading.paragraph_format.keep_with_next = True


def callout(text: str, *, fill=NOTE_FILL) -> None:
    box = doc.add_table(rows=1, cols=1)
    box.alignment = WD_TABLE_ALIGNMENT.CENTER
    cell = box.cell(0, 0)
    shade(cell, fill)
    cell.text = ""
    block = cell.paragraphs[0]
    block.paragraph_format.space_before = Pt(5)
    block.paragraph_format.space_after = Pt(5)
    run = block.add_run(text)
    run.font.size = Pt(9.5)
    run.font.color.rgb = INK
    doc.add_paragraph().paragraph_format.space_after = Pt(2)


def code_block(text: str) -> None:
    box = doc.add_table(rows=1, cols=1)
    box.alignment = WD_TABLE_ALIGNMENT.CENTER
    cell = box.cell(0, 0)
    shade(cell, "F7F8FA")
    cell.text = ""
    lines = text.splitlines()
    for index, line in enumerate(lines):
        block = cell.paragraphs[0] if index == 0 else cell.add_paragraph()
        block.paragraph_format.space_before = Pt(0)
        block.paragraph_format.space_after = Pt(0)
        block.paragraph_format.line_spacing = 1.0
        run = block.add_run(line if line else " ")
        run.font.name = "Consolas"
        run.font.size = Pt(8)
        run.font.color.rgb = RGBColor(0x2A, 0x33, 0x45)
    doc.add_paragraph().paragraph_format.space_after = Pt(2)


def png_size(path: Path):
    with path.open("rb") as handle:
        head = handle.read(33)
    return struct.unpack(">II", head[16:24])


def figure(path: str, caption: str) -> None:
    global FIGURE
    FIGURE += 1
    image = SHOTS / path
    width, height = png_size(image)
    ratio = height / width
    block = doc.add_paragraph()
    block.alignment = WD_ALIGN_PARAGRAPH.CENTER
    block.paragraph_format.space_before = Pt(8)
    block.paragraph_format.space_after = Pt(4)
    block.paragraph_format.keep_with_next = True
    if ratio > 2.2:
        block.add_run().add_picture(str(image), height=Inches(8.0))
    elif ratio > 1.2:
        block.add_run().add_picture(str(image), height=Inches(6.2))
    else:
        block.add_run().add_picture(str(image), width=Inches(7.8))
    label = doc.add_paragraph()
    label.alignment = WD_ALIGN_PARAGRAPH.CENTER
    label.paragraph_format.space_after = Pt(10)
    run = label.add_run(f"Figure {FIGURE} — {caption}")
    run.font.size = Pt(8.5)
    run.italic = True
    run.font.color.rgb = MUTED


# ---------------------------------------------------------------- document
doc = Document()

style = doc.styles["Normal"]
style.font.name = "Calibri"
style.font.size = Pt(10.5)
style.font.color.rgb = BODY
style.paragraph_format.line_spacing = 1.18

    # Store the original margins so we can restore them after section 10.
_orig_left = Cm(2.2)
_orig_right = Cm(2.2)
section = doc.sections[0]
section.page_width = Cm(21)
section.page_height = Cm(29.7)
section.top_margin = Cm(2.2)
section.bottom_margin = Cm(2.0)
section.left_margin = _orig_left
section.right_margin = _orig_right
section.header_distance = Cm(1.1)
section.footer_distance = Cm(1.0)
_save_left = _orig_left
_save_right = _orig_right

header = section.header.paragraphs[0]
header.alignment = WD_ALIGN_PARAGRAPH.RIGHT
run = header.add_run("LeadPilot  ·  Project Documentation")
run.font.size = Pt(8)
run.font.color.rgb = MUTED

footer = section.footer.paragraphs[0]
footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
run = footer.add_run("Page ")
run.font.size = Pt(8)
run.font.color.rgb = MUTED
add_field(footer, "PAGE")
run = footer.add_run(" of ")
run.font.size = Pt(8)
run.font.color.rgb = MUTED
add_field(footer, "NUMPAGES")

# ---- cover
cover = doc.add_paragraph()
cover.paragraph_format.space_before = Pt(120)
run = cover.add_run("LeadPilot")
run.font.size = Pt(44)
run.bold = True
run.font.color.rgb = INK

para("AI lead scoring and follow-up for small businesses", size=16, color=ACCENT, after=6)
para("Lead scoring, plain-English reasons and a follow-up draft on one screen",
     size=11, color=MUTED, after=24)

line = doc.add_paragraph()
run = line.add_run("─" * 60)
run.font.size = Pt(9)
run.font.color.rgb = RGBColor(0xC5, 0xCE, 0xDE)

para("Hackathon submission  ·  Problem Statement 02", size=10.5, color=INK, bold=True, before=16, after=2)
para("AI-Powered Business Growth and Marketing Automation Platform", size=10.5, color=BODY, after=18)

para("Focus areas covered", size=10.5, color=INK, bold=True, after=2)
bullets([
    "Intelligent Lead Management with model-based lead scoring",
    "AI Marketing Campaign Generator",
    "Social Media Content Planner",
    "AI Content Marketing Assistant",
    "Business Analytics Dashboard",
])

para("December 2026", size=9.5, color=MUTED, before=14)
doc.add_page_break()

# ---- contents
h1("Contents")
contents = [
    ("1", "Project Overview"),
    ("2", "Problem Statement"),
    ("3", "Proposed Solution"),
    ("4", "System Architecture"),
    ("5", "Technologies and Tools Used"),
    ("6", "Implementation Methodology"),
    ("7", "AI/ML Model Details"),
    ("8", "Dataset Information"),
    ("9", "API Integrations"),
    ("10", "Screenshots of the Application"),
    ("11", "Challenges Faced"),
    ("12", "Future Enhancements"),
]
for number, title in contents:
    block = doc.add_paragraph()
    block.paragraph_format.space_after = Pt(5)
    block.paragraph_format.left_indent = Cm(0.4)
    run = block.add_run(f"{number}   ")
    run.bold = True
    run.font.size = Pt(10.5)
    run.font.color.rgb = ACCENT
    run = block.add_run(title)
    run.font.size = Pt(10.5)
    run.font.color.rgb = BODY

para("Screenshots cover all ten pages of the menu: Overview, Discover, "
     "Intelligent Lead Management, Business Analytics Dashboard, AI Marketing "
     "Campaign Generator, Campaign Brief, Social Media Content Planner, "
     "AI Content Marketing Assistant, LinkedIn Growth and Quant Lab.",
     size=9, color=MUTED, before=14)

doc.add_page_break()

# ---- 1
h1("1. Project Overview")
para("LeadPilot is a working lead desk for small and medium businesses in India: "
     "agencies, coaching institutes, real estate offices and direct-to-consumer "
     "brands. These teams get leads from referrals, WhatsApp, IndiaMART, "
     "Instagram and cold calls. Most of them cannot say which lead deserves a "
     "call today.")
para("LeadPilot answers that one question. A trained XGBoost model scores every "
     "lead from 0 to 100. Two short reasons explain the score in plain words. A "
     "follow-up message is drafted and ready to copy. When the owner records a "
     "won or lost result, the model can retrain on the real outcomes.")
para("The submission has two faces that share one model. The first is a "
     "Streamlit workbench for daily use: a form, a scored queue, a detail panel "
     "and a retrain section. The second is a static showcase page with a dark "
     "glass design, a crystal globe and nine route pages that present the wider "
     "product plan: discovery, sales, marketing and learning.")

h2("Key capabilities")
bullets([
    "Lead scoring — the saved XGBoost model returns a 0–100 win score and a band: hot at 70 or more, warm at 40 or more, cold below 40.",
    "Two clear reasons — SHAP contributions become sentences such as \"Raises odds: asked about pricing\" or \"Lowers odds: has not asked about pricing\".",
    "Follow-up drafts — nine written templates keyed by band, channel and status fill the lead's first name, source and idle days. Nothing is sent.",
    "Retraining loop — the owner records outcomes, and each closed lead counts three times in the next training run, so a few real results move the model.",
    "Call list — the 25 demo leads are ranked by score and grouped into hot, warm and cold lanes, with the next action on every row.",
    "Marketing workspaces — a Meta ads planner, a campaign brief, a month calendar with export, caption drafts and a five-day LinkedIn plan. These are rule-based planning tools, and the page says so.",
    "Analytics — seven headline figures and five charts computed from the local demo data.",
    "Learning page — a risk and position-size calculator that shows its formulas and states that it is educational only.",
])

h2("Coverage of Problem Statement 02")
table(
    ["Problem-statement area", "Status in LeadPilot"],
    [
        ["Intelligent Lead Management / AI lead scoring", "Implemented — the core model, queue and detail panel"],
        ["AI Marketing Campaign Generator", "Implemented — Meta plan with budget split, audience, copy limits and a launch checklist"],
        ["Social Media Content Planner", "Implemented — 30 or 31 day calendar with post types, festival notes and CSV export"],
        ["AI Content Marketing Assistant", "Implemented — three caption variants with character meters, hashtags and reel ideas"],
        ["Business Analytics Dashboard", "Implemented — seven stats, five charts and one insight line per chart"],
        ["Automated follow-up assistant", "Partial — drafts are written locally; scheduled sending is not built"],
        ["Live platform publishing", "Not built — listed under Future Enhancements"],
    ],
    widths=[6.0, 10.6],
)
callout("Scope note: the marketing tools use written rules and templates, not a "
        "language model. One trained machine-learning model runs in the product, "
        "and it scores leads. The page states this plainly so no figure is "
        "mistaken for a prediction it cannot make.")

# ---- 2
h1("2. Problem Statement")
para("A small team can collect a hundred leads a month and still lose the good "
     "ones. The owner is also the salesperson, the marketer and the accountant. "
     "The following problems came up again and again while the project was "
     "planned:")

table(
    ["Problem", "What it looks like in a small business"],
    [
        ["The queue is not ranked", "Leads sit in a spreadsheet or a chat list. The owner calls whoever replied last, not whoever is most likely to buy."],
        ["Scores have no reasons", "A number alone gives no confidence. Owners need a sentence they can repeat to their team."],
        ["Follow-up is slow", "Writing the first WhatsApp or email message takes time the owner does not have, so good leads go cold."],
        ["Marketing is guesswork", "Budgets are split by habit. Calendars are built from generic blog advice, not from the business's own offer and season."],
        ["Numbers do not lead to action", "Reports show what happened last month. They rarely say what to do this week."],
        ["Tools assume a team", "Most CRM products are built for a sales floor, not for one person with a phone."],
    ],
    widths=[4.6, 12.0],
)

callout("Selected problem statement: Problem Statement 02 — AI-Powered Business "
        "Growth and Marketing Automation Platform. LeadPilot starts from the "
        "sales side, because a lead that is not called is the most expensive "
        "loss, and adds the marketing workspaces around it.")
para("Objective. Build one page that (1) ranks leads by a trained model, (2) "
     "explains each score in two sentences, (3) drafts the follow-up, (4) lets "
     "the owner retrain on real outcomes, and (5) wraps the same model in a "
     "clear, working showcase of the wider product plan.", before=6)

# ---- 3
h1("3. Proposed Solution")
para("LeadPilot runs a short loop. The owner adds or imports a lead. The model "
     "scores it and gives two reasons. The owner sends a drafted message, then "
     "records the outcome. The next training run learns from that outcome. The "
     "showcase pages present the same loop in the wider setting of planning, "
     "content and numbers.")

table(
    ["Module", "What the user does", "What the product does"],
    [
        ["Scoring desk (Streamlit)", "Fills eight fields and saves the lead.", "Scores it, writes two reasons, drafts a WhatsApp and an email message."],
        ["Call list", "Opens the queue and picks a lane.", "Sorts by score, shows the next action per row and opens a detail panel."],
        ["Overview page", "Changes a demo lead or picks one from the list.", "Runs the exported trees in the browser, updates the score, the reasons, the contribution bars and the draft."],
        ["Meta ads planner", "Sets the offer, goal, channel, daily budget and interest.", "Splits the budget 50/30/20, gives copy within character limits and a launch checklist."],
        ["Campaign brief", "Sets the topic, goal, budget and date, then picks channels.", "Builds a channel mix, a four-week timeline and a one-page brief."],
        ["Social planner", "Picks a month, posting rate and platform.", "Builds a 30 or 31 day calendar with festival notes and exports it as CSV."],
        ["Content assistant", "Sets the business, topic, tone, platform and goal.", "Writes three caption variants with character meters, a tag bank and reel ideas."],
        ["LinkedIn growth", "Sets the topic, role and goal.", "Builds a five-day plan with formats, hooks and calls to action."],
        ["Dashboard", "Opens the page.", "Shows seven stats and five charts with an insight line and a source line on each."],
        ["Quant Lab", "Enters a price series, account size and risk.", "Computes volatility, drawdown, VaR and position size, and shows the formulas."],
    ],
    widths=[3.8, 6.2, 6.6],
)

h2("Design principles")
bullets([
    "One model, one source. The same XGBoost trees score the Python app and the static page. No score in the page is typed by hand.",
    "Explain, then advise. Every score carries two reasons, and every chart carries one sentence that says what it means.",
    "Offline first. No API keys, no paid services, no fonts or scripts from a network. Three.js is vendored.",
    "Honest labels. Rules-based output is called rules-based. The model card shows the real held-out figures, including the baseline that beats the shipped model.",
    "Nothing leaves the machine. Drafts can be copied; posts are never published or sent.",
    "Motion respects the user. The globe stops when the motion switch is off or the system asks for reduced motion, and the page still works without WebGL.",
])

# ---- 4
h1("4. System Architecture")
para("The project has two front ends over one model: a Streamlit workbench and a "
     "static showcase site. Both read the same saved model, and neither needs a "
     "server, a database service or a third-party call.")
code_block(
    """                 ┌───────────────────────────────────────────┐
                 │  app.py  (Streamlit UI only: forms, table,  │
                 │  detail panel, retrain button)             │
                 └──────┬───────────────────────┬──────────────┘
                        │                       │
        ┌───────────────▼──────┐    ┌───────────▼──────────────┐
        │ leadpilot.store      │    │ leadpilot.model          │
        │ SQLite: leads,       │    │ LeadScorer.train, score, │
        │ outcomes, model runs │    │ save, load, retrain()     │
        └───────┬──────────────┘    └────┬──────────┬──────────┘
                │                        │          │
                │            ┌───────────▼──┐  ┌────▼──────────────┐
                │            │ features.py  │  │ explain.py        │
                │            │ to_features  │  │ SHAP → 2 reasons  │
                │            └──────────────┘  └───────────────────┘
                │            ┌──────────────┐  ┌───────────────────┐
                │            │ data.py      │  │ messages.py       │
                │            │ synthetic    │  │ 9 templates       │
                │            │ + demo seed  │  └───────────────────┘
                │            └──────────────┘
                └────────►  data/leadpilot.db

  Static showcase (site/):  index.html + app.js + styles.css
      engine.js  ── runs the exported XGBoost trees and SHAP in the browser
      scene.js   ── crystal globe (Three.js 0.160.1, vendored)
      orbit.js, hook.js, pages*.js ── orbit plan, hover card, nine route pages
      model.json ── trees, metrics, demo leads, phrases, templates (generated)"""
)
h2("Layers")
bullets([
    "Presentation. Streamlit renders the workbench from one Python file. The showcase is plain HTML, CSS and JavaScript with no build step and no framework.",
    "Domain package. leadpilot/ holds all logic: config.py (constants, phrases, paths), data.py (synthetic generator and demo seed), features.py (raw fields to model input), model.py (training, scoring, save and load, retrain), explain.py (SHAP to reasons), messages.py (templates), store.py (SQLite) and metrics.py.",
    "Data. data/leadpilot.db holds leads, outcomes and model runs. data/synthetic_leads.csv holds the generated training rows. models/ holds the XGBoost JSON and a small metrics sidecar.",
    "Showcase bundle. scripts/export_site.py writes site/model.json: 200 trees packed as gzip and base64, the base margin, the held-out metrics, the 25 demo leads with their scores, SHAP values and reasons, the score histogram, win rates per source and the template texts.",
])

h2("Request flow: scoring a lead in the workbench")
para("1. The owner submits the form with name, source, company size, days since "
     "contact, touchpoints, and the pricing and budget flags. 2. features.to_features "
     "turns the row into the ten model columns, with all five source columns always "
     "present. 3. The model returns a win probability, which becomes the 0–100 score. "
     "4. shap.TreeExplainer returns per-feature contributions. 5. explain.py folds the "
     "five source columns into one source effect, keeps the two strongest effects and "
     "turns each into an up or down sentence. 6. messages.py picks a template by band, "
     "channel and status, then fills the name, source phrase and idle days. 7. The "
     "store saves the lead, the score and the reasons.")

h2("Request flow: scoring in the browser")
para("The page cannot run Python, and hard-coded scores would go stale after a "
     "retrain. So the export writes the real trees and the browser walks them. "
     "engine.js decodes the gzip blob, follows each tree from the root to a leaf, "
     "adds the leaf values to the base margin and applies the logistic function. "
     "For reasons it computes the Shapley value of the tree path expectations, "
     "which is the quantity tree SHAP reports, then collapses the source block "
     "the same way the Python code does. With ten features the exact sum over all "
     "subsets is cheap. The export script fails if the browser maths and Python "
     "disagree on 120 check rows, so the page can never drift from the model.")

h2("Data contract")
table(
    ["Key in model.json", "Content"],
    [
        ["trees_b64", "Gzip, base64 tree blob: base margin, tree count, node count per tree, then 15 bytes per node"],
        ["features, sources, thresholds", "Feature order, five source names, hot 70 and warm 40"],
        ["metrics", "AUC, precision, recall, baseline AUC, train and test row counts, training time"],
        ["dataset", "1,500 rows, overall win rate, score histogram, win rate per source"],
        ["leads", "25 demo leads with score, reasons, SHAP values and source phrases"],
        ["phrases, templates, source_phrases", "Up and down reason phrases and the nine message templates"],
    ],
    widths=[5.4, 11.2],
)

# ---- 5
h1("5. Technologies and Tools Used")
table(
    ["Area", "Technology", "Purpose"],
    [
        ["Language", "Python 3.12", "Model, services, scripts and the workbench"],
        ["Web app", "Streamlit", "Form, scored table, detail panel, retrain section"],
        ["Machine learning", "XGBoost 2.x", "Gradient-boosted classifier, 200 trees"],
        ["Explainability", "SHAP 0.44+", "TreeExplainer contributions for the two reasons"],
        ["Baseline and metrics", "scikit-learn", "Logistic regression baseline, stratified split, AUC, precision, recall"],
        ["Data", "pandas, NumPy", "Synthetic generation, features, aggregation"],
        ["Storage", "SQLite (standard library)", "Leads, outcomes and model runs in one file"],
        ["Showcase front end", "HTML5, CSS3, vanilla JavaScript modules", "Dark glass page, router, ten route pages"],
        ["3D", "Three.js 0.160.1 (vendored)", "Crystal globe, orbit satellites and glow"],
        ["Fonts and icons", "System font stack, inline SVG", "No network font or icon library"],
        ["Tests", "pytest (five modules), Node test script", "Model, reasons, store, messages, features, and eleven site checks"],
        ["Screenshots", "Playwright with Chromium", "The eleven figures in Section 10, taken at 1440 × 900"],
        ["Documentation", "python-docx", "This report, built by scripts/build_doc.py"],
    ],
    widths=[3.6, 5.6, 7.4],
)
para("The browser bundle has no build step. The showcase runs from a static "
     "folder, and the workbench runs with one command.", size=9.5, color=MUTED)

# ---- 6
h1("6. Implementation Methodology")
para("The work moved from the model outward, so every screen could show real "
     "output instead of a mock.")

table(
    ["Phase", "Work done", "Output"],
    [
        ["1. Scope", "Chose the lead-first slice of Problem Statement 02 and listed what would stay out: no sending, no paid APIs, no accounts.", "Module list and scope note"],
        ["2. Data", "Wrote a seeded generator for 1,500 leads with documented source probabilities, field ranges and a latent win logit.", "leadpilot/data.py, synthetic_leads.csv"],
        ["3. Model", "Trained XGBoost on a stratified 80/20 split, compared it with a logistic baseline, added SHAP reasons and JSON persistence.", "leadpilot/model.py, models/lead_scorer.json"],
        ["4. Service layer", "Built features, reasons, message templates, the SQLite store, the retrain path and the metric helpers.", "leadpilot/ package"],
        ["5. Workbench", "Built the Streamlit page: form, queue, lanes, detail panel, copy buttons and the retrain section.", "app.py"],
        ["6. Showcase", "Built the dark one-page site: crystal globe, nine route pages, hover cards, keyboard and touch control, and a no-WebGL fallback.", "site/"],
        ["7. Parity and tests", "Exported the trees to the browser, added a 120-row parity check, eleven site assertions and five pytest modules.", "scripts/export_site.py, scripts/test-site.mjs, tests/"],
        ["8. Documentation", "Took the screenshots, wrote this report and rebuilt it from one script.", "shots/, this document"],
    ],
    widths=[3.0, 9.4, 4.2],
)

h2("Key algorithms and rules")
para("Scoring and bands. The margin is the base margin plus the leaf value of "
     "every tree for the lead's path. The probability is 1 / (1 + exp(−margin)); "
     "the score is that probability times 100, rounded. Hot starts at 70 and warm "
     "at 40. Each band maps to its own message template.")
para("Reasons without a wrong sign. XGBoost often splits only on the referral "
     "dummy, so the other source columns can receive zero SHAP value even when "
     "the lead did come from that source. The five source columns are one "
     "categorical feature, so explain.py sums their contributions and moves the "
     "total onto the lead's real source. The two largest absolute contributions "
     "become the reasons, each with its own up or down phrase.")
para("Retraining with few outcomes. A new business may have five closed leads. "
     "The retrain path rebuilds the synthetic base, repeats each closed lead three "
     "times, trains a fresh model and rescores every open lead. The run is logged "
     "with its AUC, and the app shows which scores changed.")
para("Budget split in the Meta planner. Weights follow the goal, then the mean "
     "of 50 per cent broad, 30 per cent interest and 20 per cent retargeting. "
     "Retargeting is dropped when there is no pixel history, and the remaining "
     "shares are normalised.")
para("Content limits. Each platform has its own caption limit and hashtag range. "
     "The content assistant counts characters as you type and marks a variant "
     "over the limit. Captions are capped when generated, not after the fact.")
para("Single source for labels. Menu labels, route titles, satellite labels and "
     "hover hooks all read from site/data/categories.json. A node test fails if "
     "any label appears in two places.")
para("Motion budget. The globe keeps one render per frame: no transmission pass, "
     "cached layout, a fixed star count and capped device pixel ratio. Reduced "
     "motion and the motion switch cancel the animation loop entirely.")

# ---- 7
h1("7. AI/ML Model Details")
h2("Task and features")
para("Task: binary classification. The target is whether a lead is won. The "
     "output shown to the owner is the predicted probability scaled to 0–100.")
table(
    ["Feature", "Type", "Description"],
    [
        ["source_referral, source_whatsapp, source_indiamart, source_instagram, source_cold_call", "Binary (one-hot)", "Where the lead came from; exactly one column is 1"],
        ["company_size", "Numeric", "Employees at the company, 1 to 1000 in the form"],
        ["days_since_contact", "Numeric", "Days since the last contact, 0 to 365"],
        ["touchpoints", "Numeric", "Number of interactions so far, 0 to 50"],
        ["asked_pricing", "Binary", "The lead asked about price"],
        ["budget_mentioned", "Binary", "The lead mentioned a budget"],
    ],
    widths=[6.6, 3.2, 6.8],
)
h2("Pipeline and training")
bullets([
    "Split: stratified 80/20 with seed 42, which gives 1,200 training rows and 300 test rows.",
    "Model: XGBClassifier with 200 trees, depth 4, learning rate 0.05, min_child_weight 20, L2 penalty 10 and log-loss evaluation.",
    "Why the constraints: with 1,200 rows the default tree settings overfit. The mild leaf and L2 limits raised the held-out AUC.",
    "Baseline: a StandardScaler plus LogisticRegression pipeline on the same split, so the report can show whether trees earn their place.",
    "Explanations: shap.TreeExplainer on the fitted model. The browser recomputes the same quantity from the exported trees.",
    "Persistence: XGBoost JSON plus a sidecar with metrics, feature order and the save time.",
])
h2("Measured results")
table(
    ["Metric", "Value"],
    [
        ["Held-out AUC (shipped model)", "0.837"],
        ["Logistic baseline AUC, same split", "0.846"],
        ["Precision at 0.5", "0.770"],
        ["Recall at 0.5", "0.790"],
        ["Training rows / test rows", "1,200 / 300"],
        ["Generated rows and overall win rate", "1,500 / 52.4%"],
        ["Browser and Python agreement", "120 of 120 check rows, score match above 0.9999"],
    ],
    widths=[8.2, 8.4],
)
para("The baseline is slightly ahead on this split. That is expected, because "
     "the generator is close to linear in the log-odds. XGBoost is kept for "
     "nonlinear real data and because it gives exact per-feature contributions. "
     "The report states the baseline openly rather than hiding it.")
h2("How the model is used")
bullets([
    "Every score in the workbench and on the showcase page comes from the saved trees.",
    "The two reasons on each lead come from contributions, not from a written rule list.",
    "The detail panel shows the largest contributions so the owner can see the size of each effect.",
    "The what-if view rescores a lead after one change, so the owner sees what would move it.",
])
h2("Text generation")
para("Follow-up messages come from nine written templates. Each template is keyed "
     "by band, channel and status, and fills the first name, a source phrase and "
     "the idle days, with a safe fallback for missing values. There is no language "
     "model and no API call, so the text cannot invent a promise or a price.")
h2("Limitations")
bullets([
    "The model learns a synthetic generator, not real buyer behaviour. The AUC describes the generator.",
    "Five closed demo leads are a very small retraining set, so a retrain can move scores more than the evidence justifies.",
    "The model has no lead notes, geography, season or salesperson, and one model serves every business.",
    "The generator is roughly linear, so a simple baseline is competitive. Real data is needed to test the tree model's advantage.",
    "Scores are only as good as the outcomes the owner records.",
])

# ---- 8
h1("8. Dataset Information")
callout("Important: no private brand or customer data was available. The project "
        "ships a synthetic dataset built by leadpilot/data.py with seed 42. It "
        "contains no personal data. The schema and the store are unchanged when "
        "real rows replace it.")
table(
    ["Property", "Value"],
    [
        ["Rows", "1,500 leads"],
        ["Random seed", "42, so the set is reproducible"],
        ["Sources", "referral 20%, WhatsApp 30%, IndiaMART 20%, Instagram 20%, cold call 10%"],
        ["Company size", "Uniform 1 to 499 employees"],
        ["Days since contact", "Uniform 0 to 29"],
        ["Touchpoints", "Poisson with mean 3"],
        ["Asking price / budget mentioned", "35% / 30% of leads"],
        ["Overall win rate", "52.4%"],
        ["Win rate by source", "Referral 76.7%, WhatsApp 52.5%, IndiaMART 49.0%, Instagram 38.6%, cold call 34.4%"],
        ["Demo rows in the app", "25 leads: 20 open, 3 won, 2 lost"],
    ],
    widths=[7.0, 9.6],
)
h2("Schema")
table(
    ["Column", "Description"],
    [
        ["name", "Display name for the queue and the detail panel"],
        ["source", "referral, whatsapp, indiamart, instagram or cold_call"],
        ["company_size", "Employees at the company"],
        ["days_since_contact", "Idle days since the last touch"],
        ["touchpoints", "Count of interactions so far"],
        ["asked_pricing", "1 when the lead asked about price"],
        ["budget_mentioned", "1 when the lead mentioned a budget"],
        ["status", "new, contacted, interested, won or lost"],
        ["won", "Training label: 1 for won, 0 for lost"],
    ],
    widths=[4.6, 12.0],
)
h2("How the labels are generated")
para("Each lead receives a latent logit that starts at −1.5 and adds the source "
     "effect (referral +1.2, WhatsApp +0.3, IndiaMART +0.2, Instagram −0.1, cold "
     "call −0.6), 0.004 per employee up to 200, −0.08 per idle day, +0.25 per "
     "touchpoint, +0.9 for asking price and +0.6 for a stated budget. Normal "
     "noise with a standard deviation of 0.8 is added, and the label is a draw "
     "from the sigmoid of that logit. With the raw coefficients the best possible "
     "held-out AUC stayed near 0.75, below the 0.78 to 0.88 target, so the signal "
     "is multiplied by 1.8 while the noise stays the same. This is a calibration "
     "of the demo data, not a change to the model or the features.")
h2("Using real data")
para("Export real rows to a CSV with the same columns, point "
     "SYNTHETIC_CSV_PATH at it, or generate a base set from the store, then run "
     "python scripts/train.py. Features, scoring and the store need no change. "
     "The demo seed is idempotent, so it can run again without duplicate names.")

# ---- 9
h1("9. API Integrations")
h2("No external service at runtime")
para("LeadPilot calls no third-party API and needs no key. The workbench is local "
     "Python plus a local SQLite file. The showcase page loads its own files and "
     "nothing else. Three.js is vendored in site/vendor, and the page uses the "
     "system font stack, so it works on a machine with no internet connection.")
h2("Internal contracts")
table(
    ["Surface", "Contract", "Purpose"],
    [
        ["LeadScorer.train(frame)", "Returns AUC, precision, recall, baseline AUC and row counts", "Train and retrain"],
        ["LeadScorer.score(frame)", "Returns score and two reasons per row", "Queue and detail panel"],
        ["LeadScorer.save / load", "XGBoost JSON plus a .meta.json sidecar", "Persistence between runs"],
        ["leadpilot.store", "SQLite functions for add, list, open, closed, update_scores and log_model_run", "All lead state"],
        ["model.json", "Trees, metrics, demo leads, phrases and templates", "Static page and the browser engine"],
        ["CSV and TXT downloads", "Built in the browser with a Blob, saved locally", "Calendar export and copied drafts"],
    ],
    widths=[4.6, 7.6, 4.4],
)
h2("Retrain run record")
para("Every retrain writes a row with its metrics and timestamp, so the owner can "
     "compare runs. The database has three tables: leads, outcomes folded into "
     "the lead status, and model_runs with the metric JSON and time.")
h2("Planned integrations")
bullets([
    "WhatsApp Business API for approved template messages and delivery status.",
    "Meta Marketing API for campaign drafts and reporting imports.",
    "IndiaMART and CRM import for bulk lead upload.",
    "Google Analytics or platform exports to fill the dashboard with real numbers.",
])
para("Each of these is listed as future work. None of them is wired into the "
     "current build, and the page never claims otherwise.", size=9.5, color=MUTED)

# ---- 10
doc.add_section()
section = doc.sections[-1]
section.top_margin = Cm(0.9)
section.bottom_margin = Cm(0.9)
section.left_margin = Cm(0.35)
section.right_margin = Cm(0.35)
h1("10. Screenshots of the Application")
para("All figures were captured from the running site at 1440 x 900. The menu has "
     "ten pages: two under Start, two under Sales, five under Marketing and one "
     "under Learn.")
figure("01-overview.png", "Overview: the hero, the live model output card and the three headline figures.")
figure("02-overview-hover.png", "Overview: hovering a satellite opens its compact route card with the hook and an Open button.")
figure("03-overview-full.png", "Overview, full page: the editable demo, the 25-lead call list, the five-step loop, the model card and the run steps.")
figure("04-discover.png", "Discover: pick a role, then pick what to plan.")
figure("05-discover-full.png", "Discover, full page: every playbook card grouped by Marketing, Sales and Learn.")
figure("06-leads.png", "Intelligent Lead Management: the ranked queue with hot, warm and cold lanes and the next action on each row.")
figure("07-dashboard.png", "Business Analytics Dashboard: the seven headline figures and the first two charts.")
figure("08-dashboard-full.png", "Dashboard, full page: the source win-rate chart, the review panel and the export button.")
figure("09-meta-ads.png", "AI Marketing Campaign Generator: plan inputs, the strength score and the budget split.")
figure("10-campaign.png", "Campaign Brief: inputs, the channel mix and the four-week timeline.")
figure("11-social-planner.png", "Social Media Content Planner: a month calendar with post types and festival notes, plus the post preview.")
figure("12-social-full.png", "Social planner, full page: the whole month with the legend and the export control.")
figure("13-content.png", "AI Content Marketing Assistant: three caption variants with character meters, the tag bank and reel ideas.")
figure("14-linkedin.png", "LinkedIn Growth: the five-day plan with formats, hooks and calls to action.")
figure("15-quant-lab.png", "Quant Lab: price inputs, the risk results and the visible formulas. Education only.")

doc.add_section()
section = doc.sections[-1]
section.top_margin = Cm(2.2)
section.bottom_margin = Cm(2.0)
section.left_margin = _orig_left
section.right_margin = _orig_right

# ---- 11
h1("11. Challenges Faced")
table(
    ["Challenge", "How it was handled"],
    [
        ["The synthetic signal was too weak to reach the target AUC.", "Measured the ceiling first, then scaled the signal by 1.8 and kept the noise. The calibration is documented in config.py and in this report."],
        ["Reasons sometimes had the wrong sign for the source.", "Summed the five one-hot source contributions and moved the total to the lead's real source, with separate up and down phrases for every feature."],
        ["Browser scores could drift from Python scores after a retrain.", "Exported the real trees as gzip and base64, and made the export fail if 120 check rows disagree with Python."],
        ["Five closed leads cannot train a model on their own.", "Kept the synthetic base and repeated each closed outcome three times, then logged the run and the scores that changed."],
        ["The first score made almost every demo lead look excellent.", "Separated the score from the band, showed the reasons and the contributions, and added a what-if view so the owner sees what moves the number."],
        ["The static page contradicted itself on time and score.", "Removed the sentence that said the score drops in two weeks, because time alone is not a model feature."],
        ["Dashboard figures did not add up.", "Closed leads now equal won plus lost, with won shown as its own figure. A test asserts the identity."],
        ["Menu labels were typed in two places and drifted apart.", "Moved every label, title and hook into site/data/categories.json and added a test that fails on a second copy."],
        ["The git ignore rule hid the new data folder.", "Added negation patterns for site/data so the label file is tracked."],
        ["The globe was heavy and lagged before and after a click.", "Removed the transmission pass, cached layout and projections, capped the particle count, and paused the loop when the tab is hidden or motion is off. This reached 49 to 55 frames per second in software rendering."],
        ["A tap on a satellite opened the card and navigated at once on a phone.", "The first tap opens the card, a second tap or the Open button navigates. The rule is covered by a unit test."],
        ["No WebGL on some machines.", "The page falls back to a 3 × 3 grid of the nine links, with the same hover, focus and close behaviour."],
    ],
    widths=[6.4, 10.2],
)

# ---- 12
h1("12. Future Enhancements")
bullets([
    "Real outcome data. Import a CRM export and retrain per business, with a hold-out report for each model.",
    "Scheduled follow-ups. Send the drafted WhatsApp and email messages on a plan, with reply-based branching and reminders.",
    "WhatsApp Business API. Approved templates, delivery status and a shared inbox.",
    "Sending and publishing. Push approved calendar posts to Meta and LinkedIn after a human check.",
    "Language model drafts. Optional rewrites for follow-ups and captions, behind a strict fallback to the written templates.",
    "Bulk import. Upload a spreadsheet or connect IndiaMART and website forms, with duplicate detection.",
    "Accounts and roles. Sign-in, workspaces and an approval step before a message leaves the desk.",
    "Model monitoring. Track drift, calibration and score distribution, and alert when the data moves.",
    "Per-brand models. Learn the owner's own outcomes instead of the synthetic base as soon as enough rows exist.",
    "Deployment. Containerise the workbench, host the static page, and keep the database in a managed store.",
])
para("Source code: the public repository submitted with this report. See the "
     "README for setup, training and the showcase commands.", size=9.5, color=MUTED, before=8)

doc.save(OUT)
print(f"wrote {OUT}  figures={FIGURE}")
