// Runs the trained LeadPilot model in the browser.
//
// The trees, thresholds, leaf values, cover values and phrases all come from
// site/model.json, which scripts/export_site.py writes from the real
// models/lead_scorer.json. No score in the page is typed by hand.
//
// SHAP here is the exact Shapley value of the tree path expectations, the same
// quantity tree SHAP computes. With 10 features the brute-force sum is cheap.

const SOURCE_KEYS = ["referral", "whatsapp", "indiamart", "instagram", "cold_call"];

export function createEngine(model) {
  const trees = model.trees;
  const baseMargin = model.base_margin;
  const features = model.features;
  const featureCount = features.length;
  const hot = model.thresholds.hot;
  const warm = model.thresholds.warm;

  const factorial = [1];
  for (let i = 1; i <= featureCount; i += 1) {
    factorial[i] = factorial[i - 1] * i;
  }
  const total = factorial[featureCount];
  const weights = [];
  for (let size = 0; size < featureCount; size += 1) {
    weights[size] = (factorial[size] * factorial[featureCount - size - 1]) / total;
  }

  function toVector(lead) {
    const source = String(lead.source || "").toLowerCase();
    const row = SOURCE_KEYS.map((key) => (source === key ? 1 : 0));
    row.push(Number(lead.company_size));
    row.push(Number(lead.days_since_contact));
    row.push(Number(lead.touchpoints));
    row.push(lead.asked_pricing ? 1 : 0);
    row.push(lead.budget_mentioned ? 1 : 0);
    return row;
  }

  function leafOf(tree, x) {
    let node = 0;
    while (tree.left[node] !== -1) {
      const feature = tree.feature[node];
      node = x[feature] < tree.threshold[node] ? tree.left[node] : tree.right[node];
    }
    return tree.leaf[node];
  }

  function marginOf(x) {
    let sum = baseMargin;
    for (let t = 0; t < trees.length; t += 1) {
      sum += leafOf(trees[t], x);
    }
    return sum;
  }

  // Expected tree output when only the features in `mask` are known.
  function expect(tree, x, mask, node) {
    if (tree.left[node] === -1) {
      return tree.leaf[node];
    }
    const bit = 1 << tree.feature[node];
    if ((mask & bit) !== 0) {
      return x[tree.feature[node]] < tree.threshold[node]
        ? expect(tree, x, mask, tree.left[node])
        : expect(tree, x, mask, tree.right[node]);
    }
    const left = tree.left[node];
    const right = tree.right[node];
    const coverLeft = tree.cover[left];
    const coverRight = tree.cover[right];
    const coverNode = coverLeft + coverRight || 1;
    return (
      (coverLeft * expect(tree, x, mask, left) +
        coverRight * expect(tree, x, mask, right)) /
      coverNode
    );
  }

  function subsetValues(x) {
    const values = new Float64Array(1 << featureCount);
    for (let mask = 0; mask < values.length; mask += 1) {
      let sum = 0;
      for (let t = 0; t < trees.length; t += 1) {
        sum += expect(trees[t], x, mask, 0);
      }
      values[mask] = sum;
    }
    return values;
  }

  function shapValues(x) {
    const values = subsetValues(x);
    const phi = new Float64Array(featureCount);
    for (let mask = 0; mask < values.length; mask += 1) {
      const size = popcount(mask);
      if (size >= featureCount) {
        continue;
      }
      const weight = weights[size];
      const base = values[mask];
      for (let j = 0; j < featureCount; j += 1) {
        const bit = 1 << j;
        if ((mask & bit) === 0) {
          phi[j] += weight * (values[mask | bit] - base);
        }
      }
    }
    return { phi, baseline: values[0] + baseMargin };
  }

  function popcount(value) {
    let count = 0;
    let current = value;
    while (current) {
      current &= current - 1;
      count += 1;
    }
    return count;
  }

  // The five source columns are one feature. Move their combined value onto
  // the lead's real source, like leadpilot.explain does.
  function collapseSource(phi, x) {
    const out = Array.from(phi);
    let total = 0;
    let active = 0;
    for (let i = 0; i < SOURCE_KEYS.length; i += 1) {
      total += out[i];
      if (x[i] === 1) {
        active = i;
      }
      out[i] = 0;
    }
    out[active] = total;
    return out;
  }

  function band(score) {
    if (score >= hot) {
      return "hot";
    }
    if (score >= warm) {
      return "warm";
    }
    return "cold";
  }

  function reasons(phi, x) {
    const collapsed = collapseSource(phi, x);
    const order = collapsed
      .map((value, index) => ({ value, index }))
      .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
      .slice(0, 2);
    return order.map(({ value, index }) => {
      const name = features[index];
      const phrase = value >= 0 ? model.phrases.up[name] : model.phrases.down[name];
      return {
        feature: name,
        value,
        text: `${value >= 0 ? "Raises" : "Lowers"} odds: ${phrase}`,
      };
    });
  }

  function draft(lead, score, channel = "whatsapp") {
    const chosen = band(score);
    const status = String(lead.status || "new").toLowerCase();
    const candidates = model.templates.filter(
      (item) => item.band === chosen && item.channel === channel,
    );
    const exact = candidates.find((item) => item.status === status);
    const any = candidates.find((item) => item.status === "any");
    const template = exact || any || candidates[0] || model.templates[0];
    const name = String(lead.name || "").trim();
    const first = name ? name.split(/\s+/)[0] : "there";
    const sourcePhrase =
      model.source_phrases[String(lead.source || "").toLowerCase()] || "you contacted us";
    const days = Number(lead.days_since_contact);
    const daysText =
      days === 0 ? "less than a day" : days === 1 ? "1 day" : `${days} days`;
    return template.text
      .replaceAll("{first_name}", first)
      .replaceAll("{source_phrase}", sourcePhrase)
      .replaceAll("{days}", daysText);
  }

  function score(lead) {
    const x = toVector(lead);
    const margin = marginOf(x);
    const probability = 1 / (1 + Math.exp(-margin));
    const value = Math.round(probability * 100);
    const { phi, baseline } = shapValues(x);
    const collapsed = collapseSource(phi, x);
    return {
      score: value,
      probability,
      margin,
      band: band(value),
      baseline,
      baselineScore: Math.round((1 / (1 + Math.exp(-baseline))) * 100),
      reasons: reasons(phi, x),
      contributions: features.map((name, index) => ({
        name,
        value: collapsed[index],
      })),
      draft: draft(lead, value, "whatsapp"),
      email: draft(lead, value, "email"),
    };
  }

  return { score, toVector, band, draft, features };
}
