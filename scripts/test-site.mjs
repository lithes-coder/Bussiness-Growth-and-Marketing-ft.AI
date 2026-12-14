// Node checks for the overview nucleus, the menu labels and the demo numbers.
// Run: node scripts/test-site.mjs

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  createOrbitPlan,
  minimumGapDeg,
  minimumDistance,
  MIN_GAP_DEG,
} from "../site/orbit.js";
import {
  FOG_TIMING,
  phaseAt,
  createFogClock,
  tapDecision,
  createTapState,
} from "../site/hook.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(root, path), "utf8");
const readJson = (path) => JSON.parse(read(path));

const categories = readJson("site/data/categories.json").categories;
const html = read("site/index.html");
const app = read("site/app.js");
const model = readJson("site/model.json");

const checks = [];
function check(name, fn) {
  checks.push([name, fn]);
}

const TABLE = [
  ["discover", "Discover", "wireframe-icosahedron", "Pick a role, then pick what to plan."],
  ["leads", "Lead Management", "tetrahedron", "Who to call next, and why."],
  ["dashboard", "Analytics Dashboard", "octahedron", "Your numbers, by source and campaign."],
  ["meta-ads", "Meta Ads Planner", "cone", "Plan a Meta campaign in six tabs."],
  ["campaign", "Campaign Brief", "slab", "One brief across channels, with a Meta link."],
  ["social-planner", "Social Planner", "torus", "A 30-day calendar, exported as CSV."],
  ["content", "Content Assistant", "dodecahedron", "Captions, hashtags, and reel ideas."],
  ["linkedin", "LinkedIn Growth", "capsule", "A five-post plan for the week."],
  ["quant-lab", "Quant Lab", "torus-knot", "Risk and sizing. Education only."],
];

const satellites = categories.filter((item) => item.satellite);

check("nine satellites, in angular order", () => {
  assert.equal(satellites.length, 9);
  assert.deepEqual(satellites.map((item) => item.route), TABLE.map((row) => row[0]));
});

check("labels and hooks come from categories.json and match the table", () => {
  satellites.forEach((item, index) => {
    const [route, label, shape, hook] = TABLE[index];
    assert.equal(item.route, route);
    assert.equal(item.short, label);
    assert.equal(item.shape, shape);
    assert.equal(item.hook, hook);
  });
});

check("every satellite route exists in the router", () => {
  satellites.forEach((item) => {
    assert.ok(html.includes(`data-route="${item.route}"`), `${item.route} view missing`);
    assert.ok(html.includes(`data-sat="${item.route}"`), `${item.route} satellite missing`);
  });
});

check("menu labels are written from one file, not typed twice", () => {
  assert.equal(categories.find((item) => item.route === "leads").label, "Intelligent Lead Management");
  assert.equal(categories.find((item) => item.route === "meta-ads").label, "AI Marketing Campaign Generator");
  assert.ok(app.includes("applyCategories"));
  assert.ok(!app.includes('leads: "Intelligent Lead Management"'));
});

check("satellite orbits keep the minimum angular gap for 60 seconds", () => {
  const plan = createOrbitPlan(9);
  let smallest = 360;
  let closest = Infinity;
  for (let time = 0; time <= 60; time += 0.05) {
    smallest = Math.min(smallest, minimumGapDeg(plan, time));
    closest = Math.min(closest, minimumDistance(plan, time));
  }
  assert.ok(smallest >= MIN_GAP_DEG, `gap ${smallest.toFixed(2)} deg`);
  assert.ok(closest >= 0.3, `distance ${closest.toFixed(2)} units`);
});

check("satellite periods are all different, 18 to 40 seconds", () => {
  const periods = createOrbitPlan(9).map((orbit) => orbit.period);
  assert.equal(new Set(periods).size, periods.length);
  periods.forEach((period) => assert.ok(period >= 18 && period <= 40));
});

check("fog timing matches the spec", () => {
  assert.equal(FOG_TIMING.fadeIn, 600);
  assert.ok(FOG_TIMING.hold >= 3000 && FOG_TIMING.hold <= 4000);
  assert.equal(FOG_TIMING.fadeOut, 1200);
  assert.equal(FOG_TIMING.resumeHold, 2000);
  assert.equal(phaseAt(0), "fade-in");
  assert.equal(phaseAt(599), "fade-in");
  assert.equal(phaseAt(600), "hold");
  assert.equal(phaseAt(600 + 3500 - 1), "hold");
  assert.equal(phaseAt(600 + 3500), "fade-out");
  assert.equal(phaseAt(600 + 3500 + 1200), "gone");
});

check("fog clock pauses and restarts its hold", async () => {
  const timing = { fadeIn: 10, hold: 400, fadeOut: 300, resumeHold: 300 };
  const phases = [];
  const clock = createFogClock({ onPhase: (phase) => phases.push(phase) }, timing);
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  clock.start();
  await wait(60);
  clock.pause();
  await wait(80);
  assert.equal(clock.phase, "paused");
  clock.resume();
  await wait(60);
  assert.equal(clock.phase, "hold");
  await wait(360);
  assert.equal(clock.phase, "fade-out");
  await wait(320);
  assert.equal(clock.phase, "gone");
  assert.ok(phases.includes("paused"));
  assert.ok(phases.includes("fade-out"));
});

check("a single touch tap opens the hook and never navigates", () => {
  assert.equal(tapDecision({ pointerType: "touch", onOpenControl: false }), "hook");
  assert.equal(tapDecision({ pointerType: "touch", onOpenControl: true }), "navigate");
  assert.equal(tapDecision({ pointerType: "mouse", onOpenControl: false }), "navigate");
  const taps = createTapState();
  assert.equal(taps.tap({ pointerType: "touch" }), "hook");
  assert.equal(taps.opened, true);
  assert.equal(taps.tap({ pointerType: "touch", onOpenControl: true }), "navigate");
});

check("closed leads are won plus lost, and won is separate", () => {
  const won = model.leads.filter((lead) => lead.status === "won").length;
  const lost = model.leads.filter((lead) => lead.status === "lost").length;
  assert.equal(model.summary.won, won);
  assert.equal(model.summary.closed, won + lost);
  assert.ok(app.includes('["Closed leads", summary.closed]'));
  assert.ok(app.includes('["Closed won", summary.won]'));
  assert.ok(!app.includes("Closed / won"));
});

check("the lead card never promises a score drop from waiting", () => {
  assert.ok(!app.includes("Wait two weeks"));
  assert.ok(!app.includes("lift-note"));
  assert.ok(html.indexOf('id="lift-note"') === -1);
});

let passed = 0;
for (const [name, fn] of checks) {
  await fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

console.log(`\n${passed} checks passed`);
