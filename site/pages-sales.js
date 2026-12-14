// Sales and learning routes: discover, leads queue, dashboard, quant lab.

const pick = (root, selector) => root.querySelector(selector);
const all = (root, selector) => Array.from(root.querySelectorAll(selector));
const esc = (value) =>
  String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
const inr = (value) => new Intl.NumberFormat("en-IN").format(Math.round(value));
const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

function body(route) {
  const view = document.querySelector(`.view[data-route="${route}"]`);
  if (!view) return null;
  view.querySelectorAll(":scope > .chip, :scope > .route-card").forEach((node) => node.remove());
  let node = pick(view, ".page-body");
  if (!node) {
    node = document.createElement("div");
    node.className = "page-body";
    node.id = `page-${route}`;
    view.appendChild(node);
  }
  return node;
}

/* ------------------------------------------------------------------ */
/* Discover                                                            */
/* ------------------------------------------------------------------ */

function booksFrom(categories = []) {
  return Object.fromEntries(
    categories
      .filter((category) => category.route !== "overview")
      .map((category) => [
        category.route,
        {
          title: category.label,
          group: category.group,
          minutes: category.minutes,
          purpose: category.purpose,
        },
      ]),
  );
}

const ROLE_ORDER = {
  Marketer: ["meta-ads", "content", "social-planner", "linkedin", "campaign", "leads", "dashboard", "quant-lab"],
  Founder: ["campaign", "meta-ads", "linkedin", "leads", "content", "dashboard", "social-planner", "quant-lab"],
  Sales: ["leads", "linkedin", "dashboard", "campaign", "content", "meta-ads", "social-planner", "quant-lab"],
  Agency: ["meta-ads", "social-planner", "content", "campaign", "linkedin", "leads", "dashboard", "quant-lab"],
  "Coach or Educator": ["content", "social-planner", "linkedin", "campaign", "meta-ads", "dashboard", "leads", "quant-lab"],
  "Real estate": ["leads", "meta-ads", "social-planner", "content", "linkedin", "campaign", "dashboard", "quant-lab"],
  "D2C seller": ["meta-ads", "content", "social-planner", "campaign", "linkedin", "dashboard", "leads", "quant-lab"],
  Analyst: ["dashboard", "quant-lab", "leads", "campaign", "meta-ads", "content", "social-planner", "linkedin"],
};

const GROUP_NOTE = {
  Marketing: "Plan a campaign, a month of posts and the copy that goes with them.",
  Sales: "Score the leads you have and see the numbers behind them.",
  Learn: "Practice with a formula you can check by hand.",
};

export function renderDiscover(categories = []) {
  const root = body("discover");
  if (!root) return;
  const PLAYBOOKS = booksFrom(categories);
  let role = "Marketer";
  root.innerHTML = `
    <div class="glass card pad ring discover-hero">
      <p class="eyebrow">Pick a role</p>
      <h2>Pick your role, then pick what to plan.</h2>
      <div class="chip-row" role="radiogroup" aria-label="Your role" id="role-row">
        ${Object.keys(ROLE_ORDER).map((name) => `<button type="button" class="chip role-chip" role="radio" aria-checked="${name === role}" data-role="${name}">${name}</button>`).join("")}
      </div>
      <p class="muted small" id="role-note">${
        ROLE_ORDER[role]
          .slice(0, 2)
          .map((id) => PLAYBOOKS[id]?.title || id)
                .join(" and ")} come first for this role.</p>
    </div>
    <div class="playbook-groups" id="playbook-groups"></div>
    <p class="source">Every card opens a working page. No card is a placeholder.</p>`;

  const paint = () => {
    const order = ROLE_ORDER[role];
    const groups = ["Marketing", "Sales", "Learn"];
    pick(root, "#playbook-groups").innerHTML = groups
      .map((group) => {
        const ids = order.filter((id) => PLAYBOOKS[id].group === group);
        return `<div class="group-block">
          <div class="group-head"><h3>${group}</h3><p>${GROUP_NOTE[group]}</p></div>
          <div class="playbook-grid">
            ${ids
              .map((id, index) => {
                const book = PLAYBOOKS[id];
                if (!book) return "";
                const recommended = order.indexOf(id) < 2;
                return `<a class="playbook glass" href="#/${id}" data-book="${id}">
                  <span class="playbook-top"><span class="tag">${book.group}</span><span class="muted small">${book.minutes} min</span></span>
                  <span class="playbook-title">${book.title}</span>
                  <span class="playbook-purpose">${book.purpose}</span>
                  ${recommended ? '<span class="pill-rec">Recommended for ' + role + "</span>" : ""}
                </a>`;
              })
              .join("")}
          </div>
        </div>`;
      })
      .join("");
  };

  root.addEventListener("click", (event) => {
    const chip = event.target.closest("[data-role]");
    if (!chip) return;
    role = chip.dataset.role;
    all(root, "[data-role]").forEach((node) => node.setAttribute("aria-checked", String(node === chip)));
    pick(root, "#role-note").textContent = `${ROLE_ORDER[role]
      .slice(0, 2)
      .map((id) => PLAYBOOKS[id]?.title || id)
      .join(" and ")} come first for this role.`;
    paint();
  });

  paint();
}

/* ------------------------------------------------------------------ */
/* Lead queue                                                          */
/* ------------------------------------------------------------------ */

function nextAction(lead) {
  const band = lead.score >= 70 ? "hot" : lead.score >= 40 ? "warm" : "cold";
  const status = String(lead.status || "new").toLowerCase();
  const days = Number(lead.days_since_contact ?? 0);
  if (status === "won" || status === "lost") return "Closed. Tag the campaign";
  if (status === "interested") return "Send the offer";
  if (status === "contacted") {
    if (band === "hot") return "Book a demo call";
    if (band === "cold" && days > 7) return "Send one gentle follow-up, then pause";
    return "Wait 7 days, then follow up";
  }
  if (band === "hot") return "Call today";
  if (band === "warm") return "Send the draft within 24 hours";
  return "Qualify with one question, then pause";
}

function band(score) {
  return score >= 70 ? "hot" : score >= 40 ? "warm" : "cold";
}

export function renderLeads(model) {
  const root = body("leads");
  if (!root) return;
  const open = model.leads.filter((lead) => !["won", "lost"].includes(String(lead.status).toLowerCase()));
  const lanes = { hot: [], warm: [], cold: [] };
  open.forEach((lead) => lanes[band(lead.score)].push(lead));
  Object.values(lanes).forEach((lane) => lane.sort((a, b) => b.score - a.score));

  const lane = (name, label, list) => `<div class="lane">
    <div class="lane-head"><h3>${label}</h3><span class="lane-count">${list.length}</span></div>
    ${list.length
      ? list
          .map(
            (lead) => `<article class="queue-row">
              <span class="queue-score ${name}">${lead.score}</span>
              <span class="queue-main">
                <b>${esc(lead.name)}</b>
                <span class="muted small">${esc(lead.source.replace("_", " "))} · ${esc(lead.status)}</span>
              </span>
              <span class="queue-next">${nextAction(lead)}</span>
              <button type="button" class="btn tiny" data-open="${esc(lead.name)}">Open</button>
            </article>`,
          )
          .join("")
      : '<p class="muted small">No open leads in this lane.</p>'}
  </div>`;

  root.innerHTML = `
    <div class="glass card pad ring">
      <div class="card-head">
        <p class="card-title">Today's queue <span class="muted small">${open.length} open leads</span></p>
        <span class="tag">Model scores</span>
      </div>
      <div class="lanes">
        ${lane("hot", "Hot", lanes.hot)}
        ${lane("warm", "Warm", lanes.warm)}
        ${lane("cold", "Cold", lanes.cold)}
      </div>
      <p class="source">Model: XGBoost with SHAP reasons, trained on synthetic data.</p>
    </div>

    <div class="page-grid">
      <div class="glass card pad">
        <p class="card-title">Next action, by stage and band</p>
        <div class="table-scroll">
          <table class="data-table">
            <thead><tr><th>Status</th><th>Band</th><th>Action</th></tr></thead>
            <tbody>
              <tr><td>New</td><td>Hot</td><td>Call today</td></tr>
              <tr><td>New</td><td>Warm</td><td>Send the draft within 24 hours</td></tr>
              <tr><td>New</td><td>Cold</td><td>Qualify with one question, then pause</td></tr>
              <tr><td>Contacted</td><td>Hot</td><td>Book a demo call</td></tr>
              <tr><td>Interest</td><td>Any</td><td>Send the offer</td></tr>
              <tr><td>Won or lost</td><td>Any</td><td>Closed. Tag the campaign</td></tr>
            </tbody>
          </table>
        </div>
        <p class="source">Rules-based next action. You send every message.</p>
      </div>

      <div class="glass card pad">
        <p class="card-title">Follow-up plan <span class="muted small">example</span></p>
        <div class="followup">
          <p><b>${esc(open[0]?.name || "Divya Mehta")}</b> · ${esc(nextAction(open[0] || { score: 98, status: "interested" }))}</p>
          <label class="field"><span>Date</span><input type="date" value="2026-12-16"></label>
          <label class="field"><span>Time</span><input type="time" value="10:30"></label>
          <p class="note">Illustrative window: 24 to 48 hours after the last touch.</p>
          <p class="note">LeadPilot does not send messages. Copy the draft and send it yourself.</p>
        </div>
        <p class="source">Saved on this device only under leadpilot.followups.v1.</p>
      </div>
    </div>`;

  root.addEventListener("click", (event) => {
    const button = event.target.closest("[data-open]");
    if (!button) return;
    const index = model.leads.findIndex((lead) => lead.name === button.dataset.open);
    if (index < 0) return;
    window.location.hash = "#/overview";
    window.setTimeout(() => {
      const select = document.querySelector("#lead-pick");
      const demo = document.querySelector("#demo");
      if (select) {
        select.value = String(index);
        select.dispatchEvent(new Event("change"));
      }
      demo?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  });
}

/* ------------------------------------------------------------------ */
/* Dashboard                                                           */
/* ------------------------------------------------------------------ */

const STATUS_ORDER = ["new", "contacted", "interested", "won", "lost"];

function dashboardStats(model) {
  const leads = model.leads;
  const status = (name) => leads.filter((lead) => String(lead.status).toLowerCase() === name).length;
  const closed = status("won") + status("lost");
  const won = status("won");
  return {
    open: status("new") + status("contacted") + status("interested"),
    hot: leads.filter((lead) => lead.score >= 70 && String(lead.status).toLowerCase() !== "lost").length,
    closed,
    won,
    winRate: closed ? Math.round((won / closed) * 1000) / 10 : null,
    funnel: STATUS_ORDER.map((name) => [name, status(name)]),
    histogram: model.dataset.histogram,
    bySource: model.dataset.by_source,
  };
}

function statCard(label, value, note) {
  return `<div class="stat"><span class="stat-label">${label}</span><strong class="stat-value">${value}</strong><span class="stat-note">${note}</span></div>`;
}

export function renderDashboard(model) {
  const root = body("dashboard");
  if (!root) return;
  const stats = dashboardStats(model);
  const maxBin = Math.max(...stats.histogram);
  const funnelMax = Math.max(...stats.funnel.map(([, count]) => count), 1);
  const sourceMax = Math.max(...Object.values(stats.bySource).map((item) => item.win_rate), 1);
  const sourceRows = Object.entries(stats.bySource)
    .sort((a, b) => b[1].win_rate - a[1].win_rate)
    .map(
      ([name, item]) => `<li>
        <span class="bar-label">${esc(name.replace("_", " "))}</span>
        <span class="bar-track"><span class="bar-fill" style="width:${(item.win_rate / sourceMax) * 100}%"></span></span>
        <b>${item.win_rate}%</b>
      </li>`,
    )
    .join("");

  root.innerHTML = `
    <div class="stat-row">
      ${statCard("Open leads", stats.open, "new, contacted, interested")}
      ${statCard("Hot leads", stats.hot, "score 70 or more")}
      ${statCard("Win rate", stats.winRate === null ? "—" : `${stats.winRate}%`, "among closed leads")}
    </div>
    <div class="stat-row">
      ${statCard("Closed leads", stats.closed, "won and lost")}
      ${statCard("Closed won", stats.won, "from demo leads")}
      ${statCard("Leads scored", model.summary.leads, "synthetic demo")}
    </div>

    <div class="chart-grid">
      <figure class="glass card pad">
        <figcaption>More leads sit in the new stage than any other.</figcaption>
        <div class="funnel">
          ${stats.funnel
            .map(
              ([name, count]) => `<div class="funnel-row"><span>${name}</span><span class="bar-track"><span class="bar-fill" style="width:${(count / funnelMax) * 100}%"></span></span><b>${count}</b></div>`,
            )
            .join("")}
        </div>
        <p class="source">Source: demo leads and your local data.</p>
      </figure>

      <figure class="glass card pad">
        <figcaption>Most demo leads score between 40 and 90.</figcaption>
        <div class="histogram mini">
          ${stats.histogram
            .map((count, index) => `<span title="${index * 10}–${index * 10 + 9}: ${count} leads" style="height:${(count / maxBin) * 100}%"></span>`)
            .join("")}
        </div>
        <div class="axis"><span>0</span><span>50</span><span>100</span></div>
        <p class="source">Source: demo leads and your local data.</p>
      </figure>
    </div>

    <figure class="glass card pad">
      <figcaption>Referral leads have the highest win rate in this demo set.</figcaption>
      <ul class="source-bars">${sourceRows}</ul>
      <p class="source">Source: demo leads and your local data.</p>
    </figure>

    <div class="glass card pad">
      <div class="card-head">
        <p class="card-title">Campaign reviews <span class="muted small">not started</span></p>
        <button type="button" class="btn tiny" id="dashboard-export">Export dashboard data</button>
      </div>
      <p class="empty">No campaigns yet. Enter your numbers after a campaign runs.</p>
      <p class="source">Source: demo leads and your local data.</p>
    </div>`;

  pick(root, "#dashboard-export").addEventListener("click", () => {
    const lines = ["section,label,value"];
    stats.funnel.forEach(([name, count]) => lines.push(`status funnel,${name},${count}`));
    stats.histogram.forEach((count, index) => lines.push(`score histogram,${index * 10}-${index * 10 + 9},${count}`));
    Object.entries(stats.bySource).forEach(([name, item]) => lines.push(`win rate by source,${name},${item.win_rate}`));
    lines.push(`summary,open leads,${stats.open}`, `summary,win rate,${stats.winRate ?? ""}`);
    const blob = new Blob([lines.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "leadpilot-dashboard-2026-12-14.csv";
    link.click();
    URL.revokeObjectURL(url);
  });
}

/* ------------------------------------------------------------------ */
/* Quant Lab                                                           */
/* ------------------------------------------------------------------ */

function samplePrices(count = 90) {
  const out = [];
  let price = 480;
  let seed = 7;
  for (let i = 0; i < count; i += 1) {
    seed = (seed * 9301 + 49297) % 233280;
    const noise = (seed / 233280 - 0.5) * 0.03;
    price = Math.max(60, price * (1 + noise + 0.002));
    out.push(Math.round(price * 100) / 100);
  }
  return out;
}

function parsePrices(text) {
  const rows = text
    .split(/[\n,]+/)
    .map((row) => row.trim())
    .filter(Boolean);
  const values = [];
  for (let i = 0; i < rows.length; i += 1) {
    const value = Number(rows[i]);
    if (!Number.isFinite(value)) return { error: `Row ${i + 1} is not a number.` };
    if (value <= 0) return { error: `Row ${i + 1} must be above 0.` };
    values.push(value);
  }
  if (values.length < 2) return { error: "Enter at least 2 prices." };
  if (values.length > 1000) return { error: "Enter 1000 prices or fewer." };
  return { values };
}

function quantResult(values, account, risk, stop) {
  const returns = [];
  for (let i = 1; i < values.length; i += 1) returns.push(values[i] / values[i - 1] - 1);
  const mean = returns.reduce((sum, value) => sum + value, 0) / returns.length;
  const variance = returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (returns.length - 1);
  const volatility = Math.sqrt(variance) * Math.sqrt(252) * 100;
  let peak = values[0];
  let peakIndex = 0;
  let worst = 0;
  let start = 0;
  let end = 0;
  values.forEach((value, index) => {
    if (value > peak) {
      peak = value;
      peakIndex = index;
    }
    const drop = (value - peak) / peak;
    if (drop < worst) {
      worst = drop;
      start = peakIndex;
      end = index;
    }
  });
  const sorted = [...returns].sort((a, b) => a - b);
  const index = Math.floor(sorted.length * 0.05);
  const var95 = sorted[clamp(index, 0, sorted.length - 1)] * 100;
  const last = values[values.length - 1];
  const position = Math.floor(((account * risk) / 100) / ((last * stop) / 100));
  return { volatility, maxDrawdown: Math.abs(worst) * 100, start, end, var95, position, last, count: returns.length };
}

function quantChart(values, start, end) {
  const width = 640;
  const height = 180;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const x = (index) => (index / (values.length - 1)) * width;
  const y = (value) => height - ((value - min) / span) * (height - 16) - 8;
  const line = values.map((value, index) => `${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(" ");
  let shade = "";
  if (end > start) {
    const points = values.slice(start, end + 1).map((value, offset) => `${x(start + offset).toFixed(1)},${y(value).toFixed(1)}`);
    shade = `<polygon points="${x(start).toFixed(1)},${height} ${points.join(" ")} ${x(end).toFixed(1)},${height}" fill="rgba(251,191,36,0.18)" />`;
  }
  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Price line with drawdown shading" preserveAspectRatio="none">
    <polyline points="0,${height} ${line} ${width},${height}" fill="rgba(59,130,246,0.10)" />
    ${shade}
    <polyline points="${line}" fill="none" stroke="var(--crystal-b)" stroke-width="2" />
  </svg>`;
}

export function renderQuant() {
  const root = body("quant-lab");
  if (!root) return;
  const prices = samplePrices();
  root.innerHTML = `
    <div class="callout">
      <span class="tag">Educational</span>
      <p>Educational tool. Uses only the prices you enter. It does not predict returns and is not financial advice.</p>
    </div>

    <div class="page-grid">
      <form class="glass card pad" id="quant-form" autocomplete="off">
        <p class="card-title">Prices and account</p>
        <label class="field"><span>Price series, one per line</span>
          <textarea id="quant-prices" rows="8" spellcheck="false">${prices.join("\n")}</textarea>
        </label>
        <div class="field-row">
          <label class="field"><span>Account (INR)</span><input id="quant-account" type="number" min="10000" max="10000000" step="1000" value="100000"></label>
          <label class="field"><span>Risk per trade (%)</span><input id="quant-risk" type="number" min="0.1" max="5" step="0.1" value="1"></label>
        </div>
        <label class="field"><span>Stop distance (%)</span><input id="quant-stop" type="number" min="0.1" max="20" step="0.1" value="5"></label>
        <div class="row-actions">
          <button type="button" class="btn primary" id="quant-calc">Calculate</button>
          <button type="button" class="btn tiny" id="quant-sample">Use synthetic sample</button>
        </div>
        <p class="error" id="quant-error" role="alert"></p>
      </form>

      <div class="stack">
        <div class="glass card pad">
          <p class="card-title">Result</p>
          <dl class="mini-grid" id="quant-out"></dl>
          <p class="source">From the prices you entered. Historical figures, not a forecast.</p>
        </div>
        <div class="glass card pad">
          <p class="card-title">Formula</p>
          <pre class="formula">position size = floor( (account × risk% ÷ 100) ÷ (price × stop% ÷ 100) )
volatility  = stdev(daily returns) × √252
VaR 95%     = empirical 5th percentile of daily returns</pre>
        </div>
      </div>
    </div>

    <figure class="glass card pad">
      <figcaption>Price line <span class="muted small">drawdown shaded</span></figcaption>
      <div class="chart-line" id="quant-chart"></div>
      <p class="source">Source: user input. Education only.</p>
    </figure>`;

  const paint = () => {
    const error = pick(root, "#quant-error");
    const parsed = parsePrices(pick(root, "#quant-prices").value);
    if (parsed.error) {
      error.textContent = parsed.error;
      pick(root, "#quant-out").innerHTML = "";
      pick(root, "#quant-chart").innerHTML = "";
      return;
    }
    const stop = Number(pick(root, "#quant-stop").value);
    if (!(stop > 0)) {
      error.textContent = "Stop distance must be above 0.";
      return;
    }
    const account = Number(pick(root, "#quant-account").value);
    const risk = Number(pick(root, "#quant-risk").value);
    const result = quantResult(parsed.values, account, risk, stop);
    error.textContent = "";
    pick(root, "#quant-out").innerHTML = `
      <div><dt>Daily returns</dt><dd>${result.count}</dd></div>
      <div><dt>Annualized volatility</dt><dd>${result.volatility.toFixed(1)}%</dd></div>
      <div><dt>Max drawdown</dt><dd>${result.maxDrawdown.toFixed(1)}%</dd></div>
      <div><dt>Drawdown window</dt><dd>Row ${result.start + 1} to row ${result.end + 1}</dd></div>
      <div><dt>Historical 95% one-day VaR</dt><dd>${result.var95.toFixed(2)}%</dd></div>
      <div><dt>Position size</dt><dd>${inr(result.position)} shares</dd></div>`;
    pick(root, "#quant-chart").innerHTML = quantChart(parsed.values, result.start, result.end);
  };

  pick(root, "#quant-calc").addEventListener("click", paint);
  pick(root, "#quant-sample").addEventListener("click", () => {
    pick(root, "#quant-prices").value = samplePrices().join("\n");
    paint();
  });
  paint();
}
