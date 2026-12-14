// Page wiring: load the exported model, run it on every change, paint the UI.

import { createEngine } from "./engine.js";
import { renderPages } from "./pages.js?v=8";

const $ = (selector) => document.querySelector(selector);
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const state = {
  engine: null,
  model: null,
  categories: [],
  channel: "whatsapp",
  scene: null,
  picking: false,
};

let scenePromise = null;

function loadScene() {
  if (!scenePromise) {
    scenePromise = import("./scene.js?v=11")
      .then((module) => {
        const scene = module.createScene($("#nucleus"));
        if (!scene) {
          $("#nucleus")?.classList.remove("is-live");
          initStaticHooks();
          return null;
        }
        $("#nucleus")?.classList.add("is-live");
        state.scene = scene;
        return scene;
      })
      .catch(() => {
        // Static CSS layout stays. No console noise.
        $("#nucleus")?.classList.remove("is-live");
        initStaticHooks();
        return null;
      });
  }
  return scenePromise;
}

const countTokens = new WeakMap();

function countUp(element, from, to, duration = 450) {
  if (!element) {
    return;
  }
  const begin = Number(from) || 0;
  const finish = Number(to) || 0;
  const token = (countTokens.get(element) || 0) + 1;
  countTokens.set(element, token);
  if (reduceMotion) {
    element.textContent = String(Math.round(finish));
    return;
  }
  const start = performance.now();
  function step(now) {
    if (countTokens.get(element) !== token) {
      return;
    }
    const t = Math.min((now - start) / duration, 1);
    const eased = 1 - (1 - t) ** 3;
    element.textContent = String(Math.round(begin + (finish - begin) * eased));
    if (t < 1) {
      requestAnimationFrame(step);
    }
  }
  requestAnimationFrame(step);
}

function setChip(element, band, text) {
  element.className = `chip ${band}`;
  element.textContent = text || band;
}

function bandLabel(band) {
  return band === "hot" ? "Hot lead" : band === "warm" ? "Warm lead" : "Cold lead";
}

function readForm() {
  return {
    name: $("#name").value.trim() || "Unnamed lead",
    source: $("#source").value,
    status: $("#status").value,
    company_size: Number($("#size").value),
    days_since_contact: Number($("#days").value),
    touchpoints: Number($("#touch").value),
    asked_pricing: $("#pricing").checked,
    budget_mentioned: $("#budget").checked,
  };
}

function fillForm(lead) {
  state.picking = true;
  try {
    $("#name").value = lead.name || "";
    $("#source").value = lead.source;
    $("#status").value = lead.status || "new";
    $("#size").value = String(lead.company_size);
    $("#days").value = String(Math.min(lead.days_since_contact, 90));
    $("#touch").value = String(Math.min(lead.touchpoints, 12));
    $("#pricing").checked = Boolean(lead.asked_pricing);
    $("#budget").checked = Boolean(lead.budget_mentioned);
  } finally {
    state.picking = false;
  }
  syncOutputs();
}

function syncOutputs() {
  const size = Number($("#size").value);
  const days = Number($("#days").value);
  const touch = Number($("#touch").value);
  $("#size-out").textContent = String(size);
  $("#days-out").textContent = String(days);
  $("#touch-out").textContent = String(touch);
  $("#name-out").textContent = $("#name").value.trim();
  [["#size", size, 1, 500], ["#days", days, 0, 90], ["#touch", touch, 0, 12]].forEach(
    ([selector, value, min, max]) => {
      const input = $(selector);
      input.style.setProperty("--fill", `${((value - min) / (max - min)) * 100}%`);
    },
  );
}

function projected(lead, patch) {
  return Math.round(state.engine.probability({ ...lead, ...patch }) * 100);
}

function renderInsight(lead, result) {
  const score = result.score;
  const first = lead.name.split(" ")[0];
  const candidates = [
    {
      label: "Call today",
      patch: { days_since_contact: 0 },
      skip: lead.days_since_contact === 0,
    },
    {
      label: "One more touchpoint",
      patch: { touchpoints: Math.min(lead.touchpoints + 1, 12) },
      skip: lead.touchpoints >= 12,
    },
    {
      label: "Ask about pricing",
      patch: { asked_pricing: true },
      skip: Boolean(lead.asked_pricing),
    },
    {
      label: "Ask about budget",
      patch: { budget_mentioned: true },
      skip: Boolean(lead.budget_mentioned),
    },
  ];

  const all = candidates
    .filter((item) => !item.skip)
    .map((item) => ({ ...item, projected: projected(lead, item.patch) }))
    .map((item) => ({ ...item, delta: item.projected - score }))
    .sort((a, b) => b.delta - a.delta);
  const status = String(lead.status || "new").toLowerCase();
  const closed = status === "won" || status === "lost";
  const stageOrder = ["new", "contacted", "interested", "closed"];
  const stageIndex = closed ? 3 : Math.max(stageOrder.indexOf(status), 0);
  document.querySelectorAll("#stage-track li").forEach((item, index) => {
    item.classList.toggle("is-active", index === stageIndex);
    item.classList.toggle("is-done", index < stageIndex);
  });

  const levers = closed ? [] : all.filter((item) => item.delta > 0).slice(0, 3);
  const best = levers[0];

  const stageWord =
    status === "new" ? "New lead" : status === "contacted" ? "In contact" : "Interested";

  let line;
  if (status === "won") {
    line = `${first} is won. Nothing more to do here.`;
  } else if (status === "lost") {
    line = `${first} is lost. Keep the record and move on.`;
  } else if (score >= 85) {
    line = `${stageWord}. ${first} is ready to buy.`;
  } else if (best) {
    line = `${stageWord}. ${best.label} adds ${best.delta} points.`;
  } else {
    line = `${stageWord}. No listed action moves the score.`;
  }
  $("#verdict").textContent = line;

  $("#lift-chart").innerHTML = levers.length
    ? levers
        .map((item) => {
          const width = Math.max(item.projected - score, 0);
          return `<li class="lift-row">
            <span class="lift-label">${item.label}</span>
            <span class="lift-track" aria-hidden="true">
              <span class="lift-base" style="width:${score}%"></span>
              <span class="lift-gain" style="left:${score}%;width:${width}%"></span>
              <span class="lift-now" style="left:${score}%"></span>
            </span>
            <span class="lift-value">+${item.delta}</span>
          </li>`;
        })
        .join("")
    : '<li class="lift-row is-empty">No listed action moves the score.</li>';

  document.querySelector(".lift").hidden = closed;
  document.querySelector(".draft").hidden = closed;
}

let lastScore = 0;

function render(lead) {
  const result = state.engine.score(lead);
  const score = result.score;

  countUp($("#result-score"), lastScore, score);
  $("#stage-score").textContent = String(score);
  lastScore = score;

  const circumference = 326.7;
  const gauge = $("#gauge-fill");
  gauge.style.strokeDashoffset = String(circumference * (1 - score / 100));
  gauge.style.stroke =
    result.band === "hot" ? "var(--good)" : result.band === "warm" ? "var(--warn)" : "var(--cold)";

  const status = String(lead.status || "new").toLowerCase();
  if (status === "won" || status === "lost") {
    const chip = $("#result-band");
    chip.className = `chip ${status === "won" ? "hot" : "cold"}`;
    chip.textContent = status === "won" ? "Won" : "Lost";
  } else {
    setChip($("#result-band"), result.band, bandLabel(result.band));
  }
  setChip($("#stage-band"), result.band, bandLabel(result.band));

  $("#result-name").textContent = lead.name;

  $("#reason-chips").innerHTML = result.reasons
    .slice(0, 2)
    .map((reason) => `<span class="reason">${reason.text}</span>`)
    .join("");

  renderInsight(lead, result);

  $("#draft-text").textContent = state.channel === "email" ? result.email : result.draft;
  $("#stage-name").textContent = `${lead.name} · ${lead.source.replace("_", " ")}`;

  if (state.scene) {
    state.scene.setScore(score);
  }
  syncPickedCard(lead);
}

function syncPickedCard(lead) {
  document.querySelectorAll(".lead-card").forEach((card) => {
    card.classList.toggle(
      "is-picked",
      card.dataset.name === lead.name && card.dataset.source === lead.source,
    );
  });
}

let frame = 0;
function scheduleRender() {
  if (state.picking || frame) {
    return;
  }
  frame = requestAnimationFrame(() => {
    frame = 0;
    render(readForm());
  });
}

function buildControls(model) {
  const source = $("#source");
  source.innerHTML = model.sources
    .map((item) => `<option value="${item}">${item.replace("_", " ")}</option>`)
    .join("");

  const status = $("#status");
  status.innerHTML = ["new", "contacted", "interested", "won", "lost"]
    .map((item) => `<option value="${item}">${item}</option>`)
    .join("");

  const pick = $("#lead-pick");
  pick.innerHTML =
    '<option value="">— build my own lead —</option>' +
    model.leads
      .map(
        (lead, index) =>
          `<option value="${index}">${lead.name} · ${lead.score} · ${lead.source.replace("_", " ")}</option>`,
      )
      .join("");
}

function buildLeads(model) {
  const list = $("#lead-list");
  list.innerHTML = model.leads
    .map(
      (lead) => `<button type="button" class="lead-card" data-name="${lead.name}" data-source="${lead.source}">
        <span class="lead-card-top">
          <span class="lead-card-name">${lead.name}</span>
          <span class="lead-card-score">${lead.score}</span>
        </span>
        <span class="lead-card-meta">
          <span>${lead.source.replace("_", " ")}</span>
          <span>·</span>
          <span>${lead.status}</span>
        </span>
        <span class="lead-card-why">${lead.reasons[0] || ""}</span>
      </button>`,
    )
    .join("");

  list.addEventListener("click", (event) => {
    const card = event.target.closest(".lead-card");
    if (!card) {
      return;
    }
    const name = card.dataset.name;
    const source = card.dataset.source;
    const lead = model.leads.find((item) => item.name === name && item.source === source);
    if (!lead) {
      return;
    }
    $("#lead-pick").value = String(model.leads.indexOf(lead));
    fillForm(lead);
    render(readForm());
    $("#demo").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  });
}

function buildSummary(model) {
  const summary = model.summary;
  const metrics = model.metrics;
  $("#hero-stats").innerHTML = [
    ["Held-out AUC", Number(metrics.auc).toFixed(3)],
    ["Training rows", Number(metrics.n_train).toLocaleString("en-US")],
    ["Won leads", summary.won],
  ]
    .map(([label, value]) => `<div><span>${label}</span><strong>${value}</strong></div>`)
    .join("");

  $("#lead-kpis").innerHTML = [
    ["Leads scored", summary.leads],
    ["Hot leads", summary.hot],
    ["Closed leads", summary.closed],
    ["Closed won", summary.won],
    ["Win rate", `${summary.win_rate}%`],
  ]
    .map(([label, value]) => `<div><span>${label}</span><strong>${value}</strong></div>`)
    .join("");

  $("#nav-auc").textContent = Number(metrics.auc).toFixed(2);

  $("#metrics").innerHTML = [
    ["Model AUC", Number(metrics.auc).toFixed(3), "held-out"],
    ["Baseline AUC", Number(metrics.baseline_auc).toFixed(3), "logistic"],
    ["Precision", Number(metrics.precision).toFixed(3), "at 0.5"],
    ["Recall", Number(metrics.recall).toFixed(3), "at 0.5"],
    ["Training rows", Number(metrics.n_train).toLocaleString("en-US"), "leads"],
    ["Test rows", Number(metrics.n_test).toLocaleString("en-US"), "leads"],
  ]
    .map(
      ([label, value, note]) =>
        `<div><dt>${label}</dt><dd>${value}<em>${note}</em></dd></div>`,
    )
    .join("");
}

function buildCharts(model) {
  const counts = model.dataset.histogram;
  const max = Math.max(...counts);
  const histogram = $("#histogram");
  histogram.innerHTML = counts
    .map(
      (count, index) =>
        `<span data-count="${count}" title="${index * 10}–${index * 10 + 9}: ${count} leads"></span>`,
    )
    .join("");
  $("#chart-note").textContent = `${Number(model.dataset.rows).toLocaleString("en-US")} training leads · ${model.dataset.win_rate}% won`;

  const winMax = Math.max(
    ...Object.values(model.dataset.by_source).map((item) => item.win_rate),
    1,
  );
  $("#source-bars").innerHTML = Object.entries(model.dataset.by_source)
    .map(
      ([name, item]) => `<li>
        <span>${name.replace("_", " ")}</span>
        <span class="track"><span class="fill" data-width="${(item.win_rate / winMax) * 100}"></span></span>
        <b>${item.win_rate}%</b>
      </li>`,
    )
    .join("");

  const animate = () => {
    histogram.querySelectorAll("span").forEach((bar) => {
      bar.style.height = `${(Number(bar.dataset.count) / max) * 100}%`;
    });
    $("#source-bars").querySelectorAll(".fill").forEach((fill) => {
      fill.style.width = `${fill.dataset.width}%`;
    });
  };

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          animate();
          observer.disconnect();
        }
      });
    },
    { threshold: 0.3 },
  );
  observer.observe($("#model"));
  if (reduceMotion) {
    animate();
  }
}

function watchNav() {
  const nav = $("#nav");
  const links = Array.from(document.querySelectorAll("[data-nav]"));
  const sections = links
    .map((link) => document.querySelector(link.getAttribute("href")))
    .filter(Boolean);

  const setActive = (id) => {
    links.forEach((link) => {
      link.classList.toggle("is-active", link.getAttribute("href") === `#${id}`);
    });
  };

  const spy = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          setActive(entry.target.id);
        }
      });
    },
    { rootMargin: "-45% 0px -50% 0px" },
  );
  sections.forEach((section) => spy.observe(section));

  const onScroll = () => nav.classList.toggle("is-stuck", window.scrollY > 12);
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
}

function watchReveals() {
  const items = document.querySelectorAll(".reveal");
  if (reduceMotion) {
    items.forEach((item) => item.classList.add("is-in"));
    return;
  }
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry, index) => {
        if (entry.isIntersecting) {
          window.setTimeout(() => entry.target.classList.add("is-in"), index * 70);
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.2 },
  );
  items.forEach((item) => observer.observe(item));
}

function bindEvents(model) {
  ["#source", "#status"].forEach((selector) => {
    $(selector).addEventListener("change", () => {
      $("#lead-pick").value = "";
      scheduleRender();
    });
  });
  ["#name", "#size", "#days", "#touch", "#pricing", "#budget"].forEach((selector) => {
    const onEdit = () => {
      $("#lead-pick").value = "";
      syncOutputs();
      scheduleRender();
    };
    $(selector).addEventListener("input", onEdit);
    $(selector).addEventListener("change", onEdit);
  });

  const pickLead = (event) => {
    const index = event.target.value;
    if (index === "") {
      return;
    }
    const lead = model.leads[Number(index)];
    if (!lead) {
      return;
    }
    fillForm(lead);
    render(readForm());
  };
  $("#lead-pick").addEventListener("change", pickLead);
  $("#lead-pick").addEventListener("input", pickLead);

  $("#presets").addEventListener("click", (event) => {
    const button = event.target.closest("[data-preset]");
    if (!button) {
      return;
    }
    const presets = {
      hot: {
        name: "Divya Mehta",
        source: "referral",
        status: "interested",
        company_size: 480,
        days_since_contact: 1,
        touchpoints: 9,
        asked_pricing: true,
        budget_mentioned: true,
      },
      warm: {
        name: "Karan Singh",
        source: "whatsapp",
        status: "contacted",
        company_size: 24,
        days_since_contact: 12,
        touchpoints: 3,
        asked_pricing: false,
        budget_mentioned: true,
      },
      cold: {
        name: "Rahul Joshi",
        source: "cold_call",
        status: "new",
        company_size: 30,
        days_since_contact: 40,
        touchpoints: 0,
        asked_pricing: false,
        budget_mentioned: false,
      },
    };
    const preset = presets[button.dataset.preset];
    $("#lead-pick").value = "";
    fillForm(preset);
    render(readForm());
  });

  $("#channel-tabs").addEventListener("click", (event) => {
    const tab = event.target.closest("[data-channel]");
    if (!tab) {
      return;
    }
    state.channel = tab.dataset.channel;
    $("#channel-tabs")
      .querySelectorAll("[data-channel]")
      .forEach((item) => item.setAttribute("aria-selected", String(item === tab)));
    render(readForm());
  });

  $("#copy-draft").addEventListener("click", async () => {
    const text = $("#draft-text").textContent;
    try {
      await navigator.clipboard.writeText(text);
      $("#copy-state").textContent = "Copied.";
    } catch {
      $("#copy-state").textContent = "Select the text and copy it.";
    }
    window.setTimeout(() => {
      $("#copy-state").textContent = "";
    }, 2200);
  });
}

const ROUTE_TITLES = {
  overview: "Overview",
};

// No WebGL: keep the nine links and their hooks usable without the 3D scene.
function initStaticHooks() {
  const nucleus = $("#nucleus");
  const panel = $("#hook-panel");
  if (!nucleus || !panel || state.scene) {
    return;
  }
  const label = $("#hook-label");
  const text = $("#hook-text");
  const line = $("#hook-line");
  let current = null;

  const open = (node) => {
    if (!node) {
      return;
    }
    current = node;
    label.textContent = node.dataset.title || node.textContent.trim();
    text.textContent = node.dataset.hook || "";
    panel.dataset.route = node.dataset.sat || "";
    panel.classList.add("is-open", "is-instant");
    panel.setAttribute("aria-hidden", "false");
    node.classList.add("is-hot");
  };
  const close = () => {
    if (!current) {
      return;
    }
    current.classList.remove("is-hot");
    current = null;
    panel.classList.remove("is-open");
    panel.setAttribute("aria-hidden", "true");
    line?.classList.remove("is-open");
  };

  document.querySelectorAll("[data-sat]").forEach((node) => {
    node.addEventListener("focus", () => open(node));
    node.addEventListener("blur", (event) => {
      if (!panel.contains(event.relatedTarget)) {
        close();
      }
    });
    node.addEventListener("mouseenter", () => open(node));
    node.addEventListener("mouseleave", () => {
      if (!panel.contains(document.activeElement)) {
        close();
      }
    });
  });
  $("#hook-open")?.addEventListener("click", () => {
    if (panel.dataset.route) {
      window.location.hash = `#/${panel.dataset.route}`;
    }
    close();
  });
  $("#hook-close")?.addEventListener("click", () => {
    const node = current;
    close();
    node?.focus({ preventScroll: true });
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && current) {
      const node = current;
      close();
      node.focus({ preventScroll: true });
    }
  });
}

function applyCategories(categories) {
  state.categories = categories;
  const sat = (route) => document.querySelector(`[data-sat="${route}"]`);
  categories.forEach((category) => {
    document.querySelectorAll(`[data-route-link="${category.route}"] span`).forEach((node) => {
      node.textContent = category.label;
    });
    const view = document.querySelector(`.view[data-route="${category.route}"]`);
    const heading = view?.querySelector(":scope > h1");
    if (heading) {
      heading.textContent = category.label;
    }
    const eyebrow = view?.querySelector(":scope > .eyebrow");
    if (eyebrow) {
      eyebrow.textContent = category.group;
    }
    const node = sat(category.route);
    if (node) {
      node.dataset.title = category.label;
      node.dataset.hook = category.hook;
      node.dataset.shape = category.shape;
      node.setAttribute("aria-label", category.aria);
      const name = node.querySelector(".sat-name");
      if (name) {
        name.textContent = category.short;
      }
    }
    ROUTE_TITLES[category.route] = category.label;
  });
  document.title = `LeadPilot · ${ROUTE_TITLES[window.location.hash.slice(2) || "overview"] || "Overview"}`;
}

function initRouter() {
  const views = Array.from(document.querySelectorAll("[data-route]"));
  const links = Array.from(document.querySelectorAll("[data-route-link]"));

  const routeFromHash = () =>
    window.location.hash.startsWith("#/")
      ? window.location.hash.slice(2).split("?")[0] || "overview"
      : null;

  const show = () => {
    const requested = routeFromHash();
    if (requested === null) {
      return;
    }
    const known = views.some((view) => view.dataset.route === requested);
    const route = known ? requested : "overview";
    if (!known) {
      window.history.replaceState(null, "", "#/overview");
    }
    views.forEach((view) => {
      view.hidden = view.dataset.route !== route;
    });
    links.forEach((link) => {
      const on = link.dataset.routeLink === route;
      link.classList.toggle("is-active", on);
      if (on) {
        link.setAttribute("aria-current", "page");
      } else {
        link.removeAttribute("aria-current");
      }
    });
    document.title = `LeadPilot · ${ROUTE_TITLES[route] || "Overview"}`;
    document.querySelector(`[data-route="${route}"] h1`)?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "auto" });
  };

  window.addEventListener("hashchange", show);
  if (!window.location.hash.startsWith("#/")) {
    window.history.replaceState(null, "", "#/overview");
  }
  show();
}

function initSidebar() {
  const app = $("#app");
  const scrim = $("#scrim");
  const button = $("#menu-toggle");
  if (!app || !button) {
    return;
  }
  const isMobile = () => window.matchMedia("(max-width: 1023px)").matches;

  if (localStorage.getItem("leadpilot.sidebar.v1") === "closed" && !isMobile()) {
    app.classList.add("is-collapsed");
  }

  const paint = () => {
    const drawer = app.classList.contains("is-drawer");
    const collapsed = app.classList.contains("is-collapsed");
    button.setAttribute("aria-expanded", String(isMobile() ? drawer : !collapsed));
  };

  const closeDrawer = () => {
    app.classList.remove("is-drawer");
    scrim.hidden = true;
    paint();
  };

  button.addEventListener("click", () => {
    if (isMobile()) {
      app.classList.toggle("is-drawer");
      scrim.hidden = !app.classList.contains("is-drawer");
    } else {
      app.classList.toggle("is-collapsed");
      localStorage.setItem("leadpilot.sidebar.v1", app.classList.contains("is-collapsed") ? "closed" : "open");
    }
    paint();
  });

  scrim?.addEventListener("click", closeDrawer);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeDrawer();
    }
  });
  document.querySelectorAll("[data-route-link]").forEach((link) => {
    link.addEventListener("click", () => {
      if (isMobile()) {
        closeDrawer();
      }
    });
  });
  window.addEventListener("resize", () => {
    if (!isMobile()) {
      closeDrawer();
    }
    paint();
  });
  paint();
}

async function start() {
  const html = document.documentElement;
  initSidebar();
  initRouter();

  // Motion toggle: on unless reduced motion is set.
  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const storedMotion = localStorage.getItem("leadpilot.motion.v1");
  let motionOn = storedMotion ? storedMotion === "on" : !prefersReduced;
  const motionToggle = $("#motion-toggle");
  const paintMotion = () => {
    html.setAttribute("data-motion", motionOn ? "on" : "off");
    if (motionToggle) {
      motionToggle.setAttribute("aria-pressed", String(!motionOn));
      motionToggle.textContent = motionOn ? "Motion: on" : "Motion: off";
    }
    if (state.scene) {
      state.scene.setMotion(motionOn);
    }
  };
  paintMotion();
  motionToggle?.addEventListener("click", () => {
    motionOn = !motionOn;
    localStorage.setItem("leadpilot.motion.v1", motionOn ? "on" : "off");
    paintMotion();
  });

  try {
    const [modelResponse, categoriesResponse] = await Promise.all([
      fetch("./model.json"),
      fetch("./data/categories.json"),
    ]);
    state.model = await modelResponse.json();
    const categoryData = await categoriesResponse.json();
    applyCategories(categoryData.categories);
  } catch (error) {
    console.error("Could not load the model export:", error);
    $("#stage-name").textContent = "Model export not found.";
    $("#result-name").textContent = "Run python scripts/export_site.py";
    return;
  }

  state.engine = await createEngine(state.model);
  buildControls(state.model);
  buildSummary(state.model);
  buildLeads(state.model);
  buildCharts(state.model);
  bindEvents(state.model);
  try {
    renderPages(state.model, state.categories);
  } catch (error) {
    console.error("Route pages could not render:", error);
  }
  watchNav();
  watchReveals();
  loadScene().then((scene) => {
    if (scene) {
      scene.setMotion(motionOn);
      scene.setScore(lastScore);
    }
  });

  const first = state.model.leads[0];
  fillForm(first);
  render(readForm());
  $("#lead-pick").value = "0";
}

start();
