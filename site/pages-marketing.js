// Marketing route pages: real examples, live inputs, no placeholder text.

const pick = (root, selector) => root.querySelector(selector);
const all = (root, selector) => Array.from(root.querySelectorAll(selector));
const esc = (value) =>
  String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
const inr = (value) => new Intl.NumberFormat("en-IN").format(Math.round(value));
const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function copyText(text, button) {
  const done = () => {
    if (!button) return;
    const label = button.textContent;
    button.textContent = "Copied";
    window.setTimeout(() => {
      button.textContent = label;
    }, 1500);
  };
  const fallback = () => {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    try {
      document.execCommand("copy");
      done();
    } finally {
      area.remove();
    }
  };
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(fallback);
  } else {
    fallback();
  }
}

export function money(value) {
  return `₹${inr(value)}`;
}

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
/* Meta Ads                                                            */
/* ------------------------------------------------------------------ */

const CTR_RANGE = {
  Feed: [1.1, 1.8],
  Reels: [0.9, 1.6],
  Stories: [0.6, 1.2],
};
const CPL_RANGE = {
  Leads: [55, 110],
  Sales: [75, 145],
  Awareness: [40, 85],
};
const BUDGET_VALUE = { "250-500": 375, "500-1500": 1000, "1500+": 2000 };

const COPY_TEMPLATES = {
  A: (topic) => `${topic} is live. See the full range and pick the piece you want.`,
  B: (topic) => `Still thinking about ${topic.toLowerCase()}? Ask us one question. We answer in a day.`,
  C: (topic) => `${topic} — made for your budget. Tap to see the price list.`,
};

const META_LIMITS = { Feed: 125, Reels: 90, Stories: 40 };

function trimToLimit(text, limit) {
  if (text.length <= limit) return { text, trimmed: 0 };
  let cut = text.slice(0, limit);
  const space = cut.lastIndexOf(" ");
  if (space > limit * 0.5) cut = cut.slice(0, space);
  cut = cut.replace(/[\s,.;:—-]+$/, "");
  return { text: cut, trimmed: text.length - cut.length };
}

function metaPlan(input) {
  const topic = input.topic.trim() || "your next sale";
  const goal = input.goal;
  const channel = input.channel;
  const budget = BUDGET_VALUE[input.budget] || 1000;
  const [ctrLow, ctrHigh] = CTR_RANGE[channel];
  const [cplLow, cplHigh] = CPL_RANGE[goal];
  const goalShift = goal === "Awareness" ? 1.15 : goal === "Sales" ? 0.92 : 1;
  const ctr = [ctrLow * goalShift, ctrHigh * goalShift].map((n) => n.toFixed(1));
  const cpl = [cplLow * (channel === "Stories" ? 1.2 : 1), cplHigh * (channel === "Stories" ? 1.2 : 1)].map((n) => Math.round(n / 5) * 5);
  const strength = clamp(
    46 + (topic.length >= 8 ? 10 : 0) + (topic.length >= 20 ? 4 : 0) + (goal === "Leads" ? 10 : goal === "Sales" ? 6 : 4) +
      (budget >= 2000 ? 12 : budget >= 1000 ? 8 : 4) + (channel === "Reels" ? 6 : channel === "Feed" ? 4 : 2),
    0,
    100,
  );
  const split = [
    ["Broad", 0.5, ""],
    ["Interest", 0.3, `${input.interest || "Shopping"}`],
    ["Retargeting", 0.2, "needs past visitors or leads; skip if none"],
  ].map(([name, share, note]) => ({
    name,
    note,
    share: Math.round(share * 100),
    amount: Math.round((budget * share) / 10) * 10,
  }));
  const limits = META_LIMITS[channel];
  const variants = Object.entries(COPY_TEMPLATES).map(([key, make]) => {
    const full = make(topic);
    const { text, trimmed } = trimToLimit(full, limits);
    return { key, text, length: text.length, limit: limits, trimmed };
  });
  return { topic, goal, channel, budget, ctr, cpl, strength, split, variants, limits };
}

function metaHtml(plan) {
  return `
  <div class="page-grid">
    <form class="glass card pad" id="meta-form" autocomplete="off">
      <p class="card-title">Plan inputs</p>
      <label class="field"><span>What are you promoting?</span>
        <input id="meta-topic" type="text" maxlength="140" value="${esc(plan.topic)}">
      </label>
      <div class="field-row">
        <label class="field"><span>Goal</span>
          <select id="meta-goal">${["Leads", "Sales", "Awareness"].map((v) => `<option${v === plan.goal ? " selected" : ""}>${v}</option>`).join("")}</select>
        </label>
        <label class="field"><span>Channel</span>
          <select id="meta-channel">${Object.keys(CTR_RANGE).map((v) => `<option${v === plan.channel ? " selected" : ""}>${v}</option>`).join("")}</select>
        </label>
      </div>
      <div class="field-row">
        <label class="field"><span>Daily budget</span>
          <select id="meta-budget"><option value="250-500">₹250–500</option><option value="500-1500" selected>₹500–1500</option><option value="1500+">₹1500+</option></select>
        </label>
        <label class="field"><span>Interest</span>
          <select id="meta-interest">${["Shopping", "Business", "Education", "Health", "Food", "Travel"].map((v) => `<option>${v}</option>`).join("")}</select>
        </label>
      </div>
      <p class="hint">Example text is filled in. Change a field and the plan updates.</p>
    </form>

    <div class="stack">
      <div class="glass card pad ring">
        <p class="card-title">Plan strength <span class="muted small">rules-based estimate</span></p>
        <div class="score-row">
          <span class="big-score" id="meta-strength">${plan.strength}</span>
          <div class="meter" role="meter" aria-label="Plan strength" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${plan.strength}">
            <span style="width:${plan.strength}%"></span>
          </div>
        </div>
        <dl class="mini-grid">
          <div><dt>Estimated CTR range</dt><dd id="meta-ctr">${plan.ctr[0]}% – ${plan.ctr[1]}%</dd></div>
          <div><dt>Estimated cost per lead</dt><dd id="meta-cpl">${money(plan.cpl[0])} – ${money(plan.cpl[1])}</dd></div>
        </dl>
        <p class="source">Source: benchmark ranges v1 · illustrative planning range</p>
      </div>

      <div class="glass card pad">
        <p class="card-title">Budget split <span class="muted small">per day, ${money(plan.budget)}</span></p>
        <div class="mix" id="meta-mix">
          ${plan.split.map((row) => `<span class="mix-part" style="--w:${row.share}%"><b>${row.name}</b> ${row.share}%</span>`).join("")}
        </div>
        <table class="data-table" id="meta-table">
          <thead><tr><th>Set</th><th>Share</th><th>Amount</th><th>Note</th></tr></thead>
          <tbody>
            ${plan.split.map((row) => `<tr><td>${row.name}</td><td>${row.share}%</td><td>${money(row.amount)}</td><td class="muted">${row.note || "—"}</td></tr>`).join("")}
          </tbody>
        </table>
        <p class="source">Rules-based split. You run the ads in Meta Ads Manager.</p>
      </div>
    </div>
  </div>

  <div class="glass card pad">
    <p class="card-title">Ad copy, three variants <span class="muted small">limits by placement</span></p>
    <div class="copy-grid" id="meta-copy">
      ${plan.variants.map((v) => copyCard(v)).join("")}
    </div>
    <p class="source">Rules-based templates. Review before you publish.</p>
  </div>`;
}

function copyCard(variant) {
  return `<article class="copy-card">
    <div class="copy-head"><span class="tag">Variant ${variant.key}</span><span class="count ${variant.length > variant.limit ? "over" : ""}">${variant.length}/${variant.limit}</span></div>
    <p class="copy-text">${esc(variant.text)}</p>
    ${variant.trimmed ? `<p class="note">Trimmed by ${variant.trimmed} characters.</p>` : ""}
    <button type="button" class="btn tiny" data-copy="${esc(variant.text)}">Copy</button>
  </article>`;
}

export function renderMetaAds(model) {
  const root = body("meta-ads");
  if (!root) return;
  const initial = {
    topic: "Diwali gift box",
    goal: "Leads",
    channel: "Feed",
    budget: "500-1500",
    interest: "Shopping",
  };
  root.innerHTML = metaHtml(metaPlan(initial));

  const read = () => ({
    topic: pick(root, "#meta-topic").value,
    goal: pick(root, "#meta-goal").value,
    channel: pick(root, "#meta-channel").value,
    budget: pick(root, "#meta-budget").value,
    interest: pick(root, "#meta-interest").value,
  });

  const paint = () => {
    const plan = metaPlan(read());
    pick(root, "#meta-strength").textContent = String(plan.strength);
    const meter = pick(root, ".meter");
    meter.setAttribute("aria-valuenow", String(plan.strength));
    pick(root, ".meter span").style.width = `${plan.strength}%`;
    pick(root, "#meta-ctr").textContent = `${plan.ctr[0]}% – ${plan.ctr[1]}%`;
    pick(root, "#meta-cpl").textContent = `${money(plan.cpl[0])} – ${money(plan.cpl[1])}`;
    pick(root, "#meta-table tbody").innerHTML = plan.split
      .map((row) => `<tr><td>${row.name}</td><td>${row.share}%</td><td>${money(row.amount)}</td><td class="muted">${row.note || "—"}</td></tr>`)
      .join("");
    pick(root, "#meta-mix").innerHTML = plan.split
      .map((row) => `<span class="mix-part" style="--w:${row.share}%"><b>${row.name}</b> ${row.share}%</span>`)
      .join("");
    pick(root, "#meta-copy").innerHTML = plan.variants.map(copyCard).join("");
  };

  const onEdit = () => paint();
  ["#meta-topic", "#meta-goal", "#meta-channel", "#meta-budget", "#meta-interest"].forEach((selector) => {
    const node = pick(root, selector);
    node.addEventListener("input", onEdit);
    node.addEventListener("change", onEdit);
  });
  root.addEventListener("click", (event) => {
    const button = event.target.closest("[data-copy]");
    if (button) copyText(button.dataset.copy, button);
  });
}

/* ------------------------------------------------------------------ */
/* Campaign brief                                                      */
/* ------------------------------------------------------------------ */

const CHANNEL_WEIGHT = { Meta: 50, LinkedIn: 25, Content: 25 };
const WEEK_PLAN = [
  ["Week 1", "Teaser", "Warm the audience. One post, no price."],
  ["Week 2", "Launch", "Open the offer on the main channel."],
  ["Week 3", "Push", "Show proof: reviews, screenshots, numbers."],
  ["Week 4", "Review", "Pause the weak set. Keep the winner."],
];

function addDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

const dayLabel = (date) =>
  date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });

function campaignModel(input) {
  const topic = input.topic.trim() || "your next launch";
  const channels = input.channels.length ? input.channels : ["Meta"];
  const total = channels.reduce((sum, name) => sum + (CHANNEL_WEIGHT[name] || 0), 0);
  const mix = channels.map((name) => ({
    name,
    share: Math.round(((CHANNEL_WEIGHT[name] || 0) / total) * 100),
  }));
  const diff = 100 - mix.reduce((sum, item) => sum + item.share, 0);
  if (mix.length) mix[0].share += diff;
  const start = new Date();
  const weeks = WEEK_PLAN.map(([week, title, body], index) => ({
    week,
    title,
    body,
    dates: `${dayLabel(addDays(start, index * 7))} – ${dayLabel(addDays(start, index * 7 + 6))}`,
  }));
  return { topic, mix, weeks, start };
}

function campaignHtml(model) {
  const mixText = model.mix.map((item) => `${item.name} ${item.share}%`).join(" · ");
  return `
  <div class="page-grid">
    <form class="glass card pad" id="campaign-form" autocomplete="off">
      <p class="card-title">Campaign inputs</p>
      <label class="field"><span>What is the campaign for?</span>
        <input id="campaign-topic" type="text" maxlength="140" value="${esc(model.topic)}">
      </label>
      <fieldset class="check-set">
        <legend>Channels</legend>
        ${["Meta", "LinkedIn", "Content"].map((name) => `<label class="check"><input type="checkbox" value="${name}"${model.mix.some((m) => m.name === name) ? " checked" : ""}> <span>${name}</span></label>`).join("")}
      </fieldset>
      <p class="hint">Example topic is filled in. Uncheck a channel to see the mix change.</p>
    </form>

    <div class="glass card pad ring">
      <p class="card-title">Channel mix <span class="muted small">illustrative split</span></p>
      <div class="mix" id="campaign-mix">
        ${model.mix.map((item) => `<span class="mix-part" style="--w:${item.share}%"><b>${item.name}</b> ${item.share}%</span>`).join("")}
      </div>
      <p class="mix-text" id="campaign-mix-text">${mixText}</p>
      <table class="data-table">
        <thead><tr><th>Channel</th><th>Share</th></tr></thead>
        <tbody id="campaign-mix-rows">
          ${model.mix.map((item) => `<tr><td>${item.name}</td><td>${item.share}%</td></tr>`).join("")}
        </tbody>
      </table>
      <p class="source">Rules-based split. Change the channels to update it.</p>
    </div>
  </div>

  <div class="glass card pad">
    <p class="card-title">Four-week timeline</p>
    <ol class="timeline" id="campaign-timeline">
      ${model.weeks.map((week) => `<li>
        <span class="timeline-week">${week.week}</span>
        <h3>${week.title}</h3>
        <p>${week.body}</p>
        <span class="muted small">${week.dates}</span>
      </li>`).join("")}
    </ol>
  </div>

  <div class="glass card pad">
    <div class="brief-head">
      <p class="card-title">Read-only brief</p>
      <div class="row-actions">
        <button type="button" class="btn tiny" id="campaign-download">Download .txt</button>
        <a class="btn tiny" href="#/meta-ads">Open Meta plan</a>
      </div>
    </div>
    <pre class="brief" id="campaign-brief"></pre>
    <p class="source">Rules-based brief. LeadPilot does not launch or publish anything.</p>
  </div>`;
}

function campaignBriefText(model) {
  const lines = [
    "LeadPilot campaign brief",
    "",
    `Goal: get leads for ${model.topic}`,
    `Audience: small teams, tier 2 cities, ages 25 to 34`,
    "",
    "Channel mix",
    ...model.mix.map((item) => `- ${item.name}: ${item.share}%`),
    "",
    "Timeline",
    ...model.weeks.map((week) => `- ${week.week} (${week.dates}) ${week.title}: ${week.body}`),
    "",
    "Rules-based brief. LeadPilot does not launch or publish anything.",
  ];
  return lines.join("\n");
}

export function renderCampaign() {
  const root = body("campaign");
  if (!root) return;
  let model = campaignModel({ topic: "Diwali gift box", channels: ["Meta", "LinkedIn", "Content"] });
  root.innerHTML = campaignHtml(model);

  const paint = () => {
    const channels = all(root, ".check input:checked").map((input) => input.value);
    model = campaignModel({ topic: pick(root, "#campaign-topic").value, channels });
    pick(root, "#campaign-mix").innerHTML = model.mix
      .map((item) => `<span class="mix-part" style="--w:${item.share}%"><b>${item.name}</b> ${item.share}%</span>`)
      .join("");
    pick(root, "#campaign-mix-text").textContent = model.mix.map((item) => `${item.name} ${item.share}%`).join(" · ");
    pick(root, "#campaign-mix-rows").innerHTML = model.mix.map((item) => `<tr><td>${item.name}</td><td>${item.share}%</td></tr>`).join("");
    pick(root, "#campaign-brief").textContent = campaignBriefText(model);
  };

  pick(root, "#campaign-topic").addEventListener("input", paint);
  all(root, ".check input").forEach((input) => input.addEventListener("change", paint));
  pick(root, "#campaign-brief").textContent = campaignBriefText(model);

  pick(root, "#campaign-download").addEventListener("click", () => {
    const blob = new Blob([campaignBriefText(model)], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "leadpilot-brief.txt";
    link.click();
    URL.revokeObjectURL(url);
  });
}

/* ------------------------------------------------------------------ */
/* Social planner                                                      */
/* ------------------------------------------------------------------ */

const FESTIVALS = [
  { month: 0, day: 1, name: "New Year" },
  { month: 0, day: 14, name: "Makar Sankranti" },
  { month: 0, day: 26, name: "Republic Day" },
  { month: 7, day: 15, name: "Independence Day" },
  { month: 9, day: 2, name: "Gandhi Jayanti" },
  { month: 11, day: 25, name: "Christmas" },
];
const POST_TYPES = ["Educational", "Behind the scenes", "Offer", "Testimonial", "Question"];
const POST_SLOTS = ["09:00", "13:00", "18:30"];

function calendarModel({ month, postsPerWeek, platform, festivals: showFestivals }) {
  const [year, monthIndex] = month.split("-").map(Number);
  const daysInMonth = new Date(year, monthIndex, 0).getDate();
  const firstWeekday = (new Date(year, monthIndex - 1, 1).getDay() + 6) % 7;
  const weekPattern =
    postsPerWeek === 7
      ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
      : postsPerWeek === 5
        ? ["Mon", "Tue", "Wed", "Thu", "Fri"]
        : ["Tue", "Thu", "Sat"];
  const postDays = [];
  let counter = 0;
  for (let date = 1; date <= daysInMonth; date += 1) {
    const weekday = (firstWeekday + date - 1) % 7;
    const name = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][weekday];
    if (weekPattern.includes(name)) postDays.push(date);
  }
  const posts = postDays.map((date, index) => {
    const festival = showFestivals
      ? FESTIVALS.find((item) => item.month === monthIndex - 1 && item.day === date)
      : null;
    return {
      date,
      platform,
      type: festival ? "Festival" : POST_TYPES[counter++ % POST_TYPES.length],
      festival: festival?.name || "",
      time: POST_SLOTS[index % POST_SLOTS.length],
      caption: festival
        ? `${festival.name} is here. A small note, one image, one clear wish.`
        : `${POST_TYPES[index % POST_TYPES.length]} post for ${platform}. One idea, one call to action.`,
      hashtags: festival ? "#festival #greetings #localbusiness" : "#smallbusiness #india #growth",
    };
  });
  return { year, monthIndex, daysInMonth, firstWeekday, posts };
}

function socialHtml() {
  return `
  <div class="glass card pad controls">
    <label class="field"><span>Month</span><input id="social-month" type="month" value=""></label>
    <label class="field"><span>Posts per week</span>
      <select id="social-rate"><option>3</option><option selected>5</option><option>7</option></select>
    </label>
    <label class="field"><span>Platform</span>
      <select id="social-platform"><option>Instagram</option><option>Facebook</option><option>LinkedIn</option><option>WhatsApp Status</option></select>
    </label>
    <label class="check"><input id="social-festivals" type="checkbox" checked> <span>Include festival days</span></label>
    <button type="button" class="btn tiny" id="social-csv">Download CSV</button>
  </div>

  <div class="social-grid">
    <div class="glass card pad">
      <div class="calendar" id="social-calendar" role="grid" aria-label="Content calendar"></div>
      <div class="legend" aria-hidden="true">
        <span><i class="swatch swatch-type"></i>Post type</span>
        <span><i class="swatch swatch-fest"></i>Festival</span>
      </div>
    </div>
    <aside class="glass card pad preview" id="social-preview" aria-live="polite"></aside>
  </div>
  <p class="source">Planned schedule. LeadPilot does not publish posts.</p>`;
}

function nextMonthValue() {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`;
}

export function renderSocial() {
  const root = body("social-planner");
  if (!root) return;
  root.innerHTML = socialHtml();
  pick(root, "#social-month").value = nextMonthValue();

  const read = () => ({
    month: pick(root, "#social-month").value || nextMonthValue(),
    postsPerWeek: Number(pick(root, "#social-rate").value),
    platform: pick(root, "#social-platform").value,
    festivals: pick(root, "#social-festivals").checked,
  });

  const paint = () => {
    const input = read();
    const model = calendarModel(input);
    const calendar = pick(root, "#social-calendar");
    const heads = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
      .map((name) => `<div class="cal-head" role="columnheader">${name}</div>`)
      .join("");
    const blanks = Array.from({ length: model.firstWeekday }, () => '<div class="cal-day is-blank" aria-hidden="true"></div>').join("");
    const cells = Array.from({ length: model.daysInMonth }, (_, index) => index + 1)
      .map((date) => {
        const post = model.posts.find((item) => item.date === date);
        const festival = input.festivals
          ? FESTIVALS.find((item) => item.month === model.monthIndex - 1 && item.day === date)
          : null;
        const dow = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][(model.firstWeekday + date - 1) % 7];
        return `<button type="button" class="cal-day${festival ? " is-festival" : ""}" role="gridcell" data-date="${date}">
          <span class="cal-dow">${dow}</span>
          <span class="cal-num">${date}</span>
          ${festival ? `<span class="cal-fest">${festival.name}</span>` : ""}
          ${post ? `<span class="cal-post" data-platform="${esc(post.platform)}">${esc(post.platform.slice(0, 2).toUpperCase())} · ${esc(post.type)}</span>` : ""}
        </button>`;
      })
      .join("");
    calendar.innerHTML = heads + blanks + cells;
    const monthName = new Date(model.year, model.monthIndex - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
    pick(root, "#social-calendar").setAttribute("aria-label", `Content calendar for ${monthName}`);
    const first = model.posts[0];
    if (first) showPost(root, model, first, monthName);
    else pick(root, "#social-preview").innerHTML = "<p class=\"muted\">No posts this month. Add a post day.</p>";
    calendar.dataset.monthName = monthName;
    calendar.dataset.posts = JSON.stringify(model.posts);
  };

  function showPost(container, model, post, monthName) {
    const monthShort = new Date(model.year, model.monthIndex - 1, post.date).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
    pick(container, "#social-preview").innerHTML = `
      <p class="card-title">Post preview</p>
      <div class="post-card">
        <div class="post-art" aria-hidden="true"><span>${esc(post.type)}</span><strong>${esc(post.platform)}</strong></div>
        <p class="post-meta">${monthShort} · ${post.time} · ${esc(post.platform)}</p>
        <p class="post-caption">${esc(post.caption)}</p>
        <p class="post-tags">${esc(post.hashtags)}</p>
      </div>
      <p class="note">Time slots are illustrative. Nothing is scheduled.</p>`;
  }

  pick(root, "#social-calendar").addEventListener("click", (event) => {
    const cell = event.target.closest("[data-date]");
    if (!cell) return;
    const input = read();
    const model = calendarModel(input);
    const post = model.posts.find((item) => item.date === Number(cell.dataset.date));
    const monthName = pick(root, "#social-calendar").dataset.monthName;
    if (post) showPost(root, model, post, monthName);
  });

  ["#social-month", "#social-rate", "#social-platform", "#social-festivals"].forEach((selector) => {
    const node = pick(root, selector);
    node.addEventListener("input", paint);
    node.addEventListener("change", paint);
  });

  pick(root, "#social-csv").addEventListener("click", () => {
    const input = read();
    const model = calendarModel(input);
    const month = input.month;
    const header = "date,platform,time,type,caption,hashtags";
    const quote = (value) => `"${String(value).replace(/"/g, '""')}"`;
    const rows = model.posts.map((post) =>
      [String(post.date).padStart(2, "0"), post.platform, post.time, post.type, post.caption, post.hashtags]
        .map(quote)
        .join(","),
    );
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `leadpilot-content-${month}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  });

  paint();
}

/* ------------------------------------------------------------------ */
/* Content assistant                                                   */
/* ------------------------------------------------------------------ */

const CONTENT_LIMITS = { Instagram: 125, Facebook: 125, LinkedIn: 200, "WhatsApp Status": 200 };
const HASHTAGS = ["#smallbusiness", "#india", "#growth", "#marketing", "#localbusiness", "#reels", "#content", "#startup", "#supportlocal", "#offers"];

const CAPTION_BANK = {
  Friendly: {
    Awareness: (b, t) => `A quick look at ${t} at ${b}. We made it simple, the way we like it.`,
    Leads: (b, t) => `${t} is open at ${b}. Send one message and we will hold a slot for you.`,
    Sales: (b, t) => `This week at ${b}: ${t}. The first ten people get the better price.`,
  },
  Professional: {
    Awareness: (b, t) => `${b} now offers ${t}. Clear pricing, one point of contact, no hidden steps.`,
    Leads: (b, t) => `Planning ${t}? ${b} answers every enquiry within one working day.`,
    Sales: (b, t) => `${t} is available at ${b} until the end of the month. See the price list in the link.`,
  },
  Bold: {
    Awareness: (b, t) => `${t}. That is the whole point at ${b}. No filler, no fine print.`,
    Leads: (b, t) => `You want ${t}. ${b} has it. One message starts the conversation.`,
    Sales: (b, t) => `${t} at ${b}. Better price this week, then it goes back.`,
  },
};

function contentModel(input) {
  const business = input.business.trim() || "your business";
  const topic = input.topic.trim() || "this week's offer";
  const limit = CONTENT_LIMITS[input.platform];
  const make = CAPTION_BANK[input.tone][input.goal];
  const base = [make(business, topic), make(business, topic) + " Tap to know more.", `${topic} at ${business}. One message is enough.`];
  const variants = base.map((text, index) => {
    const trimmed = trimToLimit(text, limit);
    return { key: ["A", "B", "C"][index], ...trimmed, length: trimmed.text.length, limit };
  });
  return { business, topic, limit, variants, hashtags: HASHTAGS.slice(0, 10), platform: input.platform };
}

function contentHtml(model) {
  return `
  <div class="page-grid">
    <form class="glass card pad" id="content-form" autocomplete="off">
      <p class="card-title">Content inputs</p>
      <label class="field"><span>Business</span><input id="content-business" type="text" maxlength="60" value="${esc(model.business)}"></label>
      <label class="field"><span>What is the post about?</span><input id="content-topic" type="text" maxlength="140" value="${esc(model.topic)}"></label>
      <div class="field-row">
        <label class="field"><span>Tone</span><select id="content-tone"><option>Friendly</option><option>Professional</option><option>Bold</option></select></label>
        <label class="field"><span>Platform</span><select id="content-platform">${Object.keys(CONTENT_LIMITS).map((name) => `<option${name === model.platform ? " selected" : ""}>${name}</option>`).join("")}</select></label>
      </div>
      <label class="field"><span>Goal</span><select id="content-goal"><option>Awareness</option><option selected>Leads</option><option>Sales</option></select></label>
      <p class="hint">Change a field and the three captions rebuild.</p>
    </form>

    <div class="glass card pad">
      <p class="card-title">Caption variants <span class="muted small">with character limit</span></p>
      <div class="copy-grid" id="content-copy">${model.variants.map(copyCard).join("")}</div>
      <p class="source">Rules-based templates. Review before posting.</p>
    </div>
  </div>

  <div class="page-grid">
    <div class="glass card pad">
      <p class="card-title">Hashtags <span class="muted small">10 tags</span></p>
      <div class="tag-wrap" id="content-tags">${model.hashtags.map((tag) => `<button type="button" class="tag-chip" data-copy="${tag}">${tag}</button>`).join("")}</div>
      <p class="source">Tag bank. Copy one at a time or all.</p>
    </div>
    <div class="glass card pad">
      <p class="card-title">Reel ideas</p>
      <div id="content-reels"></div>
      <p class="source">Rules-based outline. No video is generated.</p>
    </div>
  </div>`;
}

export function renderContent() {
  const root = body("content");
  if (!root) return;
  let model = contentModel({ business: "Saffron Threads", topic: "Diwali gift box", tone: "Friendly", platform: "Instagram", goal: "Leads" });
  root.innerHTML = contentHtml(model);

  const read = () => ({
    business: pick(root, "#content-business").value,
    topic: pick(root, "#content-topic").value,
    tone: pick(root, "#content-tone").value,
    platform: pick(root, "#content-platform").value,
    goal: pick(root, "#content-goal").value,
  });

  const reels = (input) => {
    const topic = input.topic.trim() || "your offer";
    return [
      ["Hook: three seconds", `Show the ${topic} close up, say the price in one line.`],
      ["Hook: problem first", `Ask what people get wrong about ${topic}.`],
      ["Hook: proof first", `Show one customer holding the ${topic}. Say nothing for two seconds.`],
    ]
      .map(([title, line], index) => `<article class="reel">
        <h3>${title}</h3>
        <p>${esc(line)}</p>
        <ol><li>Open on the product.</li><li>Cut to the price and the offer.</li><li>End on one clear action.</li></ol>
        <span class="muted small">Reel ${index + 1} · 20 to 30 seconds</span>
      </article>`)
      .join("");
  };

  const paint = () => {
    const input = read();
    model = contentModel(input);
    pick(root, "#content-copy").innerHTML = model.variants.map(copyCard).join("");
    pick(root, "#content-reels").innerHTML = reels(input);
  };

  ["#content-business", "#content-topic", "#content-tone", "#content-platform", "#content-goal"].forEach((selector) => {
    const node = pick(root, selector);
    node.addEventListener("input", paint);
    node.addEventListener("change", paint);
  });
  root.addEventListener("click", (event) => {
    const copy = event.target.closest("[data-copy]");
    if (copy) copyText(copy.dataset.copy, copy);
  });
  pick(root, "#content-reels").innerHTML = reels(read());
}

/* ------------------------------------------------------------------ */
/* LinkedIn growth                                                     */
/* ------------------------------------------------------------------ */

const LINKEDIN_FORMATS = {
  Followers: ["Text", "Carousel", "Text", "Poll", "Video"],
  Leads: ["Carousel", "Text", "Carousel", "Text", "Poll"],
  Hiring: ["Text", "Video", "Text", "Carousel", "Text"],
};
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const SLOTS = ["08:30", "09:15", "12:30", "17:45", "18:30"];

function linkedinModel(input) {
  const topic = input.topic.trim() || "the work behind the product";
  const formats = LINKEDIN_FORMATS[input.goal];
  const hooks = [
    `One thing we got wrong with ${topic}.`,
    `Three numbers that changed how we see ${topic}.`,
    `The quiet part of ${topic} nobody shows.`,
    `A 60-second test we run before every ${topic} decision.`,
    `What we would tell a friend starting with ${topic}.`,
  ];
  const rows = DAYS.map((day, index) => ({
    day,
    slot: SLOTS[index],
    format: formats[index],
    hook: hooks[index],
    cta: index === 0 ? "Comment with your view" : index === 4 ? "Save this for Monday" : "Follow for the next part",
  }));
  const filled = [input.topic.trim(), input.goal, input.role, "5 days"].filter(Boolean).length;
  return {
    rows,
    completeness: Math.round((filled / 4) * 100),
    draft: `${hooks[0]}\n\nWe tested this on 12 leads last week. The result was simple: the first reply at 08:30 got the meeting.\n\nWhat time do you send yours?`,
    goal: input.goal,
    role: input.role,
  };
}

function linkedinHtml(model) {
  return `
  <div class="page-grid">
    <form class="glass card pad" id="linkedin-form" autocomplete="off">
      <p class="card-title">Plan inputs</p>
      <label class="field"><span>Topic</span><input id="linkedin-topic" type="text" maxlength="140" value="Why first replies win"></label>
      <div class="field-row">
        <label class="field"><span>Role</span><select id="linkedin-role"><option>Founder</option><option>Marketer</option><option selected>Sales</option><option>Other</option></select></label>
        <label class="field"><span>Goal</span><select id="linkedin-goal"><option>Followers</option><option selected>Leads</option><option>Hiring</option></select></label>
      </div>
      <p class="hint">The format rotation follows the goal. Monday takes the chosen format.</p>
    </form>

    <div class="glass card pad ring">
      <p class="card-title">Plan completeness</p>
      <div class="score-row">
        <span class="big-score" id="linkedin-score">${model.completeness}</span>
        <div class="meter" role="meter" aria-label="Plan completeness" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${model.completeness}"><span style="width:${model.completeness}%"></span></div>
      </div>
      <p class="muted small">Four inputs, four parts of a complete plan. This is not reach or engagement.</p>
    </div>
  </div>

  <div class="glass card pad">
    <p class="card-title">Monday to Friday</p>
    <div class="table-scroll">
      <table class="data-table" id="linkedin-table">
        <thead><tr><th>Day</th><th>Time</th><th>Format</th><th>Hook</th><th>Call to action</th></tr></thead>
        <tbody>${model.rows
          .map(
            (row, index) =>
              `<tr${index === 0 ? ' class="is-first"' : ""}><td>${row.day}</td><td>${row.slot}</td><td>${row.format}</td><td>${esc(row.hook)}</td><td>${row.cta}</td></tr>`,
          )
          .join("")}</tbody>
      </table>
    </div>
    <p class="source">Time slots are illustrative. No engagement prediction.</p>
  </div>

  <div class="glass card pad">
    <div class="brief-head">
      <p class="card-title">First post draft</p>
      <button type="button" class="btn tiny" id="linkedin-copy">Copy</button>
    </div>
    <p class="draft-box" id="linkedin-draft"></p>
    <p class="source">Rules-based draft. LeadPilot does not post to LinkedIn.</p>
  </div>`;
}

export function renderLinkedIn() {
  const root = body("linkedin");
  if (!root) return;
  let model = linkedinModel({ topic: "Why first replies win", role: "Sales", goal: "Leads" });
  root.innerHTML = linkedinHtml(model);
  pick(root, "#linkedin-draft").textContent = model.draft;

  const read = () => ({
    topic: pick(root, "#linkedin-topic").value,
    role: pick(root, "#linkedin-role").value,
    goal: pick(root, "#linkedin-goal").value,
  });

  const paint = () => {
    model = linkedinModel(read());
    pick(root, "#linkedin-score").textContent = String(model.completeness);
    pick(root, ".meter").setAttribute("aria-valuenow", String(model.completeness));
    pick(root, ".meter span").style.width = `${model.completeness}%`;
    pick(root, "#linkedin-table tbody").innerHTML = model.rows
      .map(
        (row, index) =>
          `<tr${index === 0 ? ' class="is-first"' : ""}><td>${row.day}</td><td>${row.slot}</td><td>${row.format}</td><td>${esc(row.hook)}</td><td>${row.cta}</td></tr>`,
      )
      .join("");
    pick(root, "#linkedin-draft").textContent = model.draft;
  };

  ["#linkedin-topic", "#linkedin-role", "#linkedin-goal"].forEach((selector) => {
    const node = pick(root, selector);
    node.addEventListener("input", paint);
    node.addEventListener("change", paint);
  });
  pick(root, "#linkedin-copy").addEventListener("click", (event) => copyText(pick(root, "#linkedin-draft").textContent, event.target));
}

export { clamp, reduceMotion };
