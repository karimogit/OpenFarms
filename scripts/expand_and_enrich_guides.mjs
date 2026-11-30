#!/usr/bin/env node
// Expand sparse climate regions with extension-sourced guides and enrich all guides
// with structured growing fields (sowing_depth_cm, soil, watering_note, problems,
// varieties, tools) and concise care notes.
//
// Never overwrites existing guides or hand-curated frontmatter fields.
// Usage:
//   node scripts/expand_and_enrich_guides.mjs          # dry run
//   node scripts/expand_and_enrich_guides.mjs --write
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { ROOT, loadCrops, loadGuides, loadProblems, loadVarieties, loadSources, loadTools } from "./content.js";

const write = process.argv.includes("--write");
const TODAY = new Date().toISOString().slice(0, 10);

const crops = loadCrops();
const cropBy = Object.fromEntries(crops.map((c) => [c.data.slug, c.data]));
const problems = loadProblems();
const varieties = loadVarieties();
const sourcesRegistry = loadSources();
const toolSlugs = new Set(loadTools().map((t) => t.data.slug));

// Helper: harvest months estimated from planting months + days_to_maturity [dmin, dmax]
function harvestFrom(plantMonths, days, cap = null) {
  if (!plantMonths?.length) return [];
  const [dmin, dmax] = days || [60, 80];
  const out = new Set();
  for (const m of plantMonths) {
    const k0 = Math.max(1, Math.floor(dmin / 30.4));
    const k1 = Math.max(k0, Math.ceil(dmax / 30.4));
    for (let k = k0; k <= k1; k++) {
      const h = ((m - 1 + k) % 12) + 1;
      if (!cap || cap.includes(h)) out.add(h);
    }
  }
  return [...out].sort((a, b) => a - b);
}

// Standard extension-sourced crop defaults for sowing depth (cm), soil, watering note,
// sun, water, and typical days to maturity (from Clemson HGIC 1256, CSU, UF/IFAS VH021, RHS).
const CROP_META = {
  artichoke: { depth: [1.5, 2.5], soil: { drainage: "free-draining", ph: [6.5, 7.5], notes: "Deep, fertile, well-drained soil enriched with compost." }, waterNote: "Water deeply and evenly during bud formation; avoid waterlogged roots in winter.", sun: "full", water: "moderate", days: [150, 180] },
  arugula: { depth: [0.5, 1], soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Fertile, light soil that holds even moisture." }, waterNote: "Keep soil evenly moist to slow bolting and keep leaves tender.", sun: "full-partial", water: "moderate", days: [35, 45] },
  asparagus: { depth: [15, 20], soil: { drainage: "free-draining", ph: [6.5, 7.5], notes: "Deep, fertile, free-draining beds cleared of perennial weeds before planting crowns." }, waterNote: "Water steadily during spear emergence and fern growth in dry spells.", sun: "full", water: "moderate", days: [730, 1095] },
  basil: { depth: [0.5, 1], soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Warm, fertile, well-drained soil rich in organic matter." }, waterNote: "Water at the base in the morning; avoid wet foliage overnight.", sun: "full", water: "moderate", days: [60, 75] },
  beet: { depth: [1.5, 2.5], soil: { drainage: "free-draining", ph: [6.0, 7.5], notes: "Stone-free, fertile soil; avoid freshly manured ground." }, waterNote: "Keep evenly moist during germination and root swelling to prevent woody roots.", sun: "full", water: "moderate", days: [50, 70] },
  "black-eyed-pea": { depth: [2.5, 4], soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Light, well-drained soil; tolerates modest fertility." }, waterNote: "Water reliably during flowering and pod fill; avoid excess nitrogen.", sun: "full", water: "low", days: [60, 80] },
  "bok-choy": { depth: [0.5, 1.5], soil: { drainage: "moisture-retentive", ph: [6.0, 7.5], notes: "Rich, moisture-retentive soil with compost." }, waterNote: "Keep soil consistently moist to prevent premature bolting.", sun: "full-partial", water: "moderate", days: [45, 60] },
  broccoli: { depth: [1, 1.5], soil: { drainage: "moisture-retentive", ph: [6.0, 7.0], notes: "Firm, fertile, moisture-retentive soil enriched with compost." }, waterNote: "Water evenly as heads develop; drought stress triggers buttoning and bolting.", sun: "full", water: "moderate", days: [60, 85] },
  "bush-bean": { depth: [2.5, 4], soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Warm, well-drained soil; avoid heavy, cold wet clay at sowing." }, waterNote: "Keep moisture steady from flowering through pod fill; water at the base.", sun: "full", water: "moderate", days: [45, 60] },
  cabbage: { depth: [1, 1.5], soil: { drainage: "moisture-retentive", ph: [6.5, 7.5], notes: "Firm, fertile soil with compost; near-neutral pH helps reduce clubroot." }, waterNote: "Water evenly to prevent heads from splitting after dry spells.", sun: "full", water: "moderate", days: [70, 100] },
  cantaloupe: { depth: [2, 3], soil: { drainage: "free-draining", ph: [6.0, 6.8], notes: "Warm, fertile, free-draining soil rich in compost." }, waterNote: "Water deeply while vines and fruit size up; ease off slightly as fruit ripens.", sun: "full", water: "moderate", days: [75, 95] },
  capsicum: { depth: [0.5, 1], soil: { drainage: "free-draining", ph: [6.0, 6.8], notes: "Warm, fertile, well-drained soil with compost." }, waterNote: "Water consistently to avoid blossom-end rot and flower drop.", sun: "full", water: "moderate", days: [65, 85] },
  carrot: { depth: [0.5, 1.5], soil: { drainage: "free-draining", ph: [6.0, 6.8], notes: "Deep, loose, stone-free soil without fresh manure to prevent forked roots." }, waterNote: "Keep the surface damp until germination (10–21 days), then water evenly to avoid splitting.", sun: "full", water: "moderate", days: [65, 80] },
  cauliflower: { depth: [1, 1.5], soil: { drainage: "moisture-retentive", ph: [6.5, 7.5], notes: "Rich, firm, moisture-retentive soil with ample organic matter." }, waterNote: "Keep moisture steady throughout growth; dry checks cause small curds.", sun: "full", water: "moderate", days: [65, 90] },
  celery: { depth: [0.3, 0.5], soil: { drainage: "moisture-retentive", ph: [6.0, 7.0], notes: "Very rich, moisture-retentive soil amended heavily with compost." }, waterNote: "Never let roots dry out; steady water prevents stringy stalks.", sun: "full-partial", water: "high", days: [100, 130] },
  "chinese-cabbage": { depth: [0.5, 1.5], soil: { drainage: "moisture-retentive", ph: [6.0, 7.0], notes: "Fertile, moisture-retentive soil rich in organic matter." }, waterNote: "Maintain even moisture to encourage tight heads and prevent bolting.", sun: "full-partial", water: "moderate", days: [55, 75] },
  "collard-greens": { depth: [1, 1.5], soil: { drainage: "moisture-retentive", ph: [6.0, 7.0], notes: "Fertile, well-prepared soil with compost." }, waterNote: "Water regularly in dry weather for tender leaves.", sun: "full", water: "moderate", days: [60, 80] },
  corn: { depth: [2.5, 4], soil: { drainage: "free-draining", ph: [6.0, 6.8], notes: "Rich, warm, well-drained soil; plant in blocks of at least 4 rows for wind pollination." }, waterNote: "Water deeply during tasselling and ear fill.", sun: "full", water: "moderate", days: [70, 95] },
  cucumber: { depth: [1.5, 2.5], soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Warm, fertile, well-drained soil enriched with compost." }, waterNote: "Keep soil evenly moist; drought stress causes bitter fruit.", sun: "full", water: "high", days: [50, 70] },
  eggplant: { depth: [0.5, 1], soil: { drainage: "free-draining", ph: [5.8, 6.8], notes: "Warm, fertile, well-drained soil with compost." }, waterNote: "Water deeply and regularly once established to support steady fruit set.", sun: "full", water: "moderate", days: [70, 90] },
  endive: { depth: [0.5, 1], soil: { drainage: "moisture-retentive", ph: [6.0, 7.0], notes: "Fertile, moisture-retentive soil." }, waterNote: "Keep evenly moist to reduce bitterness and bolting.", sun: "full-partial", water: "moderate", days: [80, 100] },
  garlic: { depth: [4, 5], soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Well-drained, fertile soil; bulbs rot in standing winter water." }, waterNote: "Water during active spring leaf growth; stop watering as tops yellow before harvest.", sun: "full", water: "moderate", days: [180, 240] },
  "green-bean": { depth: [2.5, 4], soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Warm, well-drained soil with compost; provide poles or trellis before sowing." }, waterNote: "Water evenly from flowering through harvest.", sun: "full", water: "moderate", days: [55, 70] },
  "green-onion": { depth: [1, 1.5], soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Loose, fertile, well-drained soil." }, waterNote: "Keep shallow roots evenly moist for mild, tender stems.", sun: "full", water: "moderate", days: [55, 70] },
  "honeydew-melon": { depth: [2, 3], soil: { drainage: "free-draining", ph: [6.0, 6.8], notes: "Warm, fertile, free-draining soil." }, waterNote: "Water deeply during vine and fruit expansion; taper off near maturity.", sun: "full", water: "moderate", days: [85, 110] },
  "jerusalem-artichoke": { depth: [10, 15], soil: { drainage: "free-draining", ph: [6.0, 7.5], notes: "Tolerates most well-drained soils; grows vigorously and can spread." }, waterNote: "Water during dry summer spells for larger tubers.", sun: "full", water: "low", days: [120, 150] },
  kale: { depth: [1, 1.5], soil: { drainage: "moisture-retentive", ph: [6.0, 7.5], notes: "Firm, fertile soil enriched with compost." }, waterNote: "Water steadily in dry spells; tolerates cool weather well.", sun: "full-partial", water: "moderate", days: [55, 75] },
  kohlrabi: { depth: [1, 1.5], soil: { drainage: "moisture-retentive", ph: [6.0, 7.5], notes: "Fertile, moisture-retentive soil." }, waterNote: "Keep soil evenly moist so swollen stems stay tender and do not turn woody.", sun: "full", water: "moderate", days: [45, 60] },
  leek: { depth: [1, 1.5], soil: { drainage: "moisture-retentive", ph: [6.0, 7.0], notes: "Deep, fertile, moisture-retentive soil enriched with compost." }, waterNote: "Water regularly through dry summer weather to keep stems thickening.", sun: "full", water: "moderate", days: [110, 150] },
  lettuce: { depth: [0.3, 0.6], soil: { drainage: "moisture-retentive", ph: [6.0, 7.0], notes: "Fertile, moisture-retentive soil with compost." }, waterNote: "Keep soil consistently damp; dry spells cause bitterness and rapid bolting.", sun: "full-partial", water: "moderate", days: [45, 65] },
  "lima-bean": { depth: [2.5, 4], soil: { drainage: "free-draining", ph: [6.0, 6.8], notes: "Warm, well-drained soil; seeds rot in cold, wet ground." }, waterNote: "Water evenly during pod set and fill.", sun: "full", water: "moderate", days: [65, 85] },
  okra: { depth: [1.5, 2.5], soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Warm, fertile, well-drained soil." }, waterNote: "Tolerates heat well; regular deep watering keeps pods tender.", sun: "full", water: "moderate", days: [55, 65] },
  onion: { depth: [1, 2], soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Fertile, well-drained soil kept free of weeds." }, waterNote: "Water regularly while bulbs swell; stop watering once tops fall over.", sun: "full", water: "moderate", days: [95, 120] },
  parsley: { depth: [0.5, 1], soil: { drainage: "moisture-retentive", ph: [6.0, 7.0], notes: "Rich, moisture-retentive soil; germination is slow (2–4 weeks)." }, waterNote: "Keep seedbed constantly moist until emergence, then water regularly.", sun: "full-partial", water: "moderate", days: [70, 90] },
  parsnip: { depth: [1, 1.5], soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Deep, stone-free, well-drained soil; always use fresh seed." }, waterNote: "Keep seedbed damp during slow germination (2–4 weeks) and water evenly in dry spells.", sun: "full", water: "moderate", days: [100, 130] },
  pea: { depth: [2.5, 5], soil: { drainage: "free-draining", ph: [6.0, 7.5], notes: "Well-drained, moderately fertile soil; avoid excess nitrogen." }, waterNote: "Water well once flowers and pods form.", sun: "full", water: "moderate", days: [55, 70] },
  peanut: { depth: [3, 5], soil: { drainage: "free-draining", ph: [5.8, 6.5], notes: "Loose, sandy, well-drained soil so pegs can penetrate easily." }, waterNote: "Keep soil evenly moist during flowering and pegging.", sun: "full", water: "moderate", days: [110, 130] },
  potato: { depth: [10, 15], soil: { drainage: "free-draining", ph: [5.2, 6.5], notes: "Deep, loose, fertile, slightly acidic soil; earth up stems to protect tubers from light." }, waterNote: "Water consistently once tubers begin forming (around flowering) to avoid scab and hollow heart.", sun: "full", water: "moderate", days: [75, 110] },
  pumpkin: { depth: [2.5, 4], soil: { drainage: "free-draining", ph: [6.0, 6.8], notes: "Rich, warm, well-drained soil amended generously with compost." }, waterNote: "Water deeply at the base; avoid wetting foliage to limit powdery mildew.", sun: "full", water: "moderate", days: [90, 120] },
  radish: { depth: [1, 1.5], soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Loose, fertile, stone-free soil." }, waterNote: "Keep evenly moist for fast growth; dry soil makes roots pithy and hot.", sun: "full-partial", water: "moderate", days: [22, 35] },
  rhubarb: { depth: [2.5, 5], soil: { drainage: "free-draining", ph: [5.5, 6.8], notes: "Deep, fertile, well-drained soil generously enriched with compost; plant crowns with buds just below the surface." }, waterNote: "Water well in dry summers; mulch annually with compost.", sun: "full-partial", water: "moderate", days: [365, 730] },
  shallot: { depth: [2, 3], soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Fertile, well-drained soil in full sun." }, waterNote: "Water during dry spring spells; stop as foliage yellows.", sun: "full", water: "moderate", days: [90, 120] },
  soybean: { depth: [2.5, 4], soil: { drainage: "free-draining", ph: [6.0, 6.8], notes: "Warm, well-drained soil." }, waterNote: "Water steadily during flowering and pod fill.", sun: "full", water: "moderate", days: [75, 100] },
  spinach: { depth: [1, 1.5], soil: { drainage: "moisture-retentive", ph: [6.5, 7.5], notes: "Rich, moisture-retentive soil with compost." }, waterNote: "Keep evenly moist to delay bolting in warming weather.", sun: "full-partial", water: "moderate", days: [40, 55] },
  "spring-onion": { depth: [1, 1.5], soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Loose, fertile, well-drained soil." }, waterNote: "Keep evenly moist for mild, crisp stems.", sun: "full", water: "moderate", days: [55, 70] },
  squash: { depth: [2.5, 4], soil: { drainage: "free-draining", ph: [6.0, 6.8], notes: "Rich, warm, well-drained soil with plenty of compost." }, waterNote: "Water deeply at the base during fruit set; reduce watering slightly as rinds cure.", sun: "full", water: "moderate", days: [85, 115] },
  strawberry: { depth: [0, 0.5], soil: { drainage: "free-draining", ph: [5.5, 6.5], notes: "Fertile, free-draining, slightly acidic soil; set crowns level with the soil surface." }, waterNote: "Water steadily at the base during flowering and fruiting; mulch under fruit with straw.", sun: "full", water: "moderate", days: [60, 90] },
  sunflower: { depth: [2.5, 4], soil: { drainage: "free-draining", ph: [6.0, 7.5], notes: "Well-drained soil in full sun; deep taproots tolerate modest fertility." }, waterNote: "Water regularly while establishing and during head formation.", sun: "full", water: "low", days: [75, 100] },
  swede: { depth: [1, 1.5], soil: { drainage: "moisture-retentive", ph: [6.0, 7.0], notes: "Firm, fertile, moisture-retentive soil." }, waterNote: "Keep moisture steady to prevent woody, split roots.", sun: "full", water: "moderate", days: [85, 105] },
  "sweet-potato": { depth: [5, 8], soil: { drainage: "free-draining", ph: [5.5, 6.5], notes: "Warm, loose, sandy, well-drained ridges; excess nitrogen favours vines over roots." }, waterNote: "Water slips well until established, then water moderately during dry spells.", sun: "full", water: "moderate", days: [95, 120] },
  "swiss-chard": { depth: [1.5, 2.5], soil: { drainage: "moisture-retentive", ph: [6.0, 7.0], notes: "Fertile, moisture-retentive soil enriched with compost." }, waterNote: "Water regularly in warm weather for continuous tender stems.", sun: "full-partial", water: "moderate", days: [50, 65] },
  tomato: { depth: [0.5, 1], soil: { drainage: "free-draining", ph: [6.0, 6.8], notes: "Deep, fertile, well-drained soil enriched with compost." }, waterNote: "Water deeply and consistently at the base to reduce blossom-end rot and fruit cracking.", sun: "full", water: "moderate", days: [65, 85] },
  turnip: { depth: [1, 1.5], soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Loose, fertile, well-drained soil." }, waterNote: "Keep evenly moist for tender, mild roots.", sun: "full", water: "moderate", days: [45, 65] },
  watermelon: { depth: [2.5, 3.5], soil: { drainage: "free-draining", ph: [6.0, 6.8], notes: "Warm, sandy, well-drained soil enriched with compost." }, waterNote: "Water deeply during vine growth and fruit sizing; reduce slightly as fruit ripens for sweetness.", sun: "full", water: "moderate", days: [80, 100] },
  "yardlong-bean": { depth: [2.5, 4], soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Warm, well-drained soil with a sturdy trellis." }, waterNote: "Water regularly in hot weather to keep pods tender.", sun: "full", water: "moderate", days: [65, 80] },
  zucchini: { depth: [2, 3], soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Rich, warm, well-drained soil amended with compost." }, waterNote: "Water deeply at the base; pick fruits young to keep plants producing.", sun: "full", water: "moderate", days: [45, 60] },
};

// Track existing (crop, koppen, hemisphere) coverage so we never create a duplicate Köppen guide.
const existingGuides = loadGuides();
const coveredKey = new Set();
const existingFile = new Set();
for (const g of existingGuides) {
  if (g.variety) continue;
  existingFile.add(`${g.data.crop}/${g.data.region}`);
  for (const k of g.data.koppen || []) coveredKey.add(`${g.data.crop}/${k}/${g.data.hemisphere}`);
}

const newGuides = [];
function addCandidate(g) {
  if (!cropBy[g.crop]) return;
  const fk = `${g.crop}/${g.region}`;
  if (existingFile.has(fk)) return;
  const hemi = g.hemisphere || "north";
  const freeKoppen = g.koppen.filter((k) => !coveredKey.has(`${g.crop}/${k}/${hemi}`));
  if (!freeKoppen.length) return;
  g.koppen = freeKoppen;
  g.hemisphere = hemi;
  g.title = g.title.replace(/\s*\([^)]*\)/g, "");
  existingFile.add(fk);
  for (const k of freeKoppen) coveredKey.add(`${g.crop}/${k}/${hemi}`);
  newGuides.push(g);
}

// ---------------------------------------------------------------------------
// 1. MEDITERRANEAN (Csa, Csb) — UC ANR Contra Costa County Interior Guide
// ---------------------------------------------------------------------------
const MED_CROPS = [
  ["artichoke", { sow_indoors: [12], plant: [3], harvest: [9, 10, 11] }, "Start seeds indoors in December and plant out in March; partial shade helps in hot interior summers."],
  ["asparagus", { plant: [12, 1, 2, 3], harvest: [3, 4, 5] }, "Plant bare-root crowns from December through March; allow two seasons to establish before a full spring harvest."],
  ["lima-bean", { sow_direct: [5], harvest: [7, 8, 9] }, "Direct-sow in May once soil is warm."],
  ["beet", { sow_direct: [3, 4, 5, 6, 7, 8, 9], harvest: [5, 6, 7, 8, 9, 10, 11] }, "Direct-sow from March through September in succession."],
  ["bok-choy", { sow_direct: [2, 3, 9, 10, 11], harvest: [4, 5, 11, 12, 1] }, "Direct-sow in February–March or September–November for cool-season growth."],
  ["broccoli", { sow_indoors: [1, 7], plant: [2, 3, 8, 9], harvest: [5, 6, 11, 12, 1] }, "Start seeds 6–8 weeks ahead; set transplants mid-February to mid-March for early summer, or August–September for winter harvest."],
  ["cabbage", { sow_indoors: [1, 7, 8], plant: [2, 3, 9, 10, 11], harvest: [5, 6, 12, 1, 2] }, "Start seeds 6 weeks ahead; transplant February–March for early summer or September–November for winter harvest."],
  ["cantaloupe", { sow_indoors: [4], plant: [5, 6], harvest: [7, 8, 9] }, "Start seeds in bottomless containers in late April and transplant out in May to early June."],
  ["carrot", { sow_direct: [2, 3, 4, 5, 8, 9, 10], harvest: [5, 6, 7, 8, 11, 12, 1] }, "Direct-sow February–May for summer harvest and August–October for winter roots."],
  ["cauliflower", { sow_indoors: [1, 7, 8], plant: [2, 3, 9, 10], harvest: [5, 6, 12, 1, 2] }, "Start seeds 6 weeks ahead; plant seedlings February–March or September–October."],
  ["celery", { sow_indoors: [2, 3], plant: [5, 6], harvest: [9, 10, 11] }, "Start seeds indoors February–March and transplant May–June in partial shade to reduce summer heat stress."],
  ["swiss-chard", { sow_direct: [3, 4, 5, 9, 10], harvest: [5, 6, 7, 11, 12, 1, 2] }, "Direct-sow (or start indoors 6 weeks ahead) in March–May and September–October."],
  ["corn", { sow_direct: [5, 6, 7], harvest: [7, 8, 9, 10] }, "Direct-sow in blocks from May through July once soil is warm."],
  ["cucumber", { sow_indoors: [3, 4, 5], plant: [5, 6], harvest: [7, 8, 9] }, "Start seeds March–May and transplant outdoors in May–June after frost risk passes."],
  ["eggplant", { sow_indoors: [2, 3], plant: [4, 5], harvest: [7, 8, 9, 10] }, "Start seeds indoors by 1 March and set out after mid-April once all danger of frost has passed."],
  ["endive", { sow_indoors: [1, 2], plant: [2, 3, 7, 8], harvest: [5, 6, 10, 11, 12] }, "Start seeds January–February for February–March planting, or set seedlings July–August for autumn and winter harvest."],
  ["kohlrabi", { sow_direct: [2, 3], plant: [2, 3, 9, 10], harvest: [4, 5, 11, 12] }, "Direct-sow or transplant February–March, and plant seedlings September–October."],
  ["leek", { sow_direct: [2, 3, 4, 9], harvest: [6, 7, 8, 12, 1, 2] }, "Direct-sow February–April for summer leeks or in September for winter harvest."],
  ["lettuce", { sow_direct: [2, 3, 4, 5, 8, 9, 10, 11], harvest: [4, 5, 6, 7, 10, 11, 12, 1] }, "Direct-sow loose-leaf and romaine types February–May and August–November; head lettuce February–March."],
  ["okra", { sow_indoors: [4, 5, 6], plant: [5, 6, 7], harvest: [7, 8, 9, 10] }, "Start seeds indoors April–June and transplant outdoors May–July once soil is warm."],
  ["onion", { sow_indoors: [11, 12, 1], sow_direct: [2, 3, 4, 5, 6, 7, 8, 9, 10], plant: [2], harvest: [6, 7, 8, 9] }, "Start bulb onions indoors November–January for mid-February transplanting, or direct-sow green onions February–October."],
  ["parsley", { sow_indoors: [10, 11, 12, 1, 2, 3, 4, 5], harvest: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] }, "Start seeds indoors October–May (germination is slow) or plant nursery seedlings."],
  ["parsnip", { sow_direct: [8, 9], harvest: [12, 1, 2] }, "Direct-sow in August–September for winter harvest; cool weather sweetens roots."],
  ["pea", { sow_direct: [2, 3, 8, 9], harvest: [4, 5, 10, 11] }, "Direct-sow in February–March for spring pods and August–September for autumn pods."],
  ["capsicum", { sow_indoors: [2, 3], plant: [5], harvest: [7, 8, 9, 10] }, "Start seeds indoors by 1 March; transplant out in May when night temperatures stay above 7 °C (45 °F)."],
  ["sweet-potato", { sow_indoors: [3], plant: [5], harvest: [9, 10] }, "Start slips around mid-March in warm damp soil and transplant around 1 May."],
  ["pumpkin", { sow_direct: [5], harvest: [9, 10] }, "Direct-sow in May once soil is thoroughly warm."],
  ["radish", { sow_direct: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], harvest: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] }, "Direct-sow year-round in small successions; provide light shade in peak summer heat."],
  ["rhubarb", { plant: [1, 2, 3], harvest: [4, 5, 6] }, "Plant bare-root crowns January–March; harvest lightly from the second year onward."],
  ["swede", { sow_direct: [8, 9], harvest: [11, 12, 1] }, "Sow in late summer so roots size up in cool autumn weather."],
  ["spinach", { sow_direct: [3, 4, 9, 10], harvest: [4, 5, 10, 11, 12] }, "Direct-sow March–April and September–October during cool weather to prevent bolting."],
  ["zucchini", { sow_direct: [4, 5], harvest: [6, 7, 8, 9] }, "Direct-sow April–May once frost risk passes; harvest frequently through summer."],
  ["squash", { sow_direct: [4, 5], harvest: [8, 9, 10] }, "Direct-sow winter squash in April–May for late-summer and autumn storage harvest."],
  ["turnip", { sow_direct: [8, 9, 10, 11, 12, 1, 2, 3, 4], harvest: [10, 11, 12, 1, 2, 3, 4, 5, 6] }, "Direct-sow from August through April across the cool season."],
  ["watermelon", { sow_direct: [4, 5], harvest: [7, 8, 9] }, "Direct-sow April–May (or start in bottomless containers 6 weeks earlier) for midsummer to early autumn harvest."],
];

for (const [slug, cal, timing] of MED_CROPS) {
  const m = CROP_META[slug] || {};
  const name = cropBy[slug]?.name || slug;
  addCandidate({
    crop: slug,
    region: "mediterranean",
    title: `${name} in Mediterranean climates`,
    koppen: ["Csa", "Csb"],
    reference_location: "Interior Contra Costa County, California, USA",
    calendar: cal,
    days_to_maturity: m.days,
    sun: m.sun || "full",
    water: m.water || "moderate",
    confidence: "medium",
    uncertainty: "Planting dates come from the UC Master Gardeners of Contra Costa County interior guide (Csa). Coastal Mediterranean sites (Csb) are cooler in summer and milder in winter, so warm crops may plant 2–4 weeks later. Harvest months are estimated from typical days to maturity.",
    sources: ["ucanr-contra-costa-interior", "clemson-planning-a-garden"],
    summary: `Mild, wet winters and hot, dry summers make ${name.toLowerCase()} a reliable crop here when timed to either the cool winter-spring window or irrigated summer season.`,
    timing,
  });
}

// ---------------------------------------------------------------------------
// 2. TROPICAL SAVANNA (Aw, As) & TROPICAL RAINFOREST (Af) — UF/IFAS VH021
// ---------------------------------------------------------------------------
const ufData = JSON.parse(fs.readFileSync(path.join(ROOT, "data/calendars/tropical-monsoon-uf-vh021.json"), "utf8"));
const UF_MAP = {
  "Arugula": "arugula", "Beans, bush": "bush-bean", "Beets": "beet", "Broccoli": "broccoli",
  "Cabbage": "cabbage", "Cantaloupes": "cantaloupe", "Carrots": "carrot", "Cauliflower": "cauliflower",
  "Celery": "celery", "Chinese cabbage": "chinese-cabbage", "Collards": "collard-greens",
  "Corn, sweet": "corn", "Cucumbers": "cucumber", "Eggplant": "eggplant", "Kale": "kale",
  "Kohlrabi": "kohlrabi", "Lettuce": "lettuce", "Okra": "okra", "Onions, bulbing": "onion",
  "Onions, bunching": "spring-onion", "Peas, snow or English": "pea", "Peas, southern": "black-eyed-pea",
  "Peppers": "capsicum", "Potatoes, Irish": "potato", "Potatoes, sweet": "sweet-potato",
  "Pumpkin": "pumpkin", "Radish": "radish", "Spinach": "spinach", "Squash, summer": "zucchini",
  "Squash, winter": "squash", "Strawberry": "strawberry", "Swiss chard": "swiss-chard",
  "Tomatoes (supported)": "tomato", "Turnips": "turnip", "Watermelon": "watermelon",
};
const MON_MAP = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
function parseRangeMonths(txt) {
  const out = [];
  for (const part of txt.split(",")) {
    const bits = part.trim().split(/\s*(?:to|–|-)\s*/).map((s) => MON_MAP[s.trim().toLowerCase().slice(0, 3)]).filter(Boolean);
    if (bits.length === 1) out.push(bits[0]);
    else if (bits.length >= 2) {
      let cur = bits[0];
      while (true) { out.push(cur); if (cur === bits.at(-1)) break; cur = (cur % 12) + 1; }
    }
  }
  return [...new Set(out)];
}
const TRANSPLANT_SLUGS = new Set(["broccoli", "cabbage", "cauliflower", "collard-greens", "eggplant", "capsicum", "tomato", "chinese-cabbage", "kohlrabi", "potato", "sweet-potato", "strawberry", "onion", "celery"]);

for (const [row, slug] of Object.entries(UF_MAP)) {
  const r = ufData.rows[row];
  if (!r || !cropBy[slug]) continue;
  const months = parseRangeMonths(r.south);
  if (!months.length) continue;
  const m = CROP_META[slug] || {};
  const nums = (r.days.replace(/\(.*?\)/g, "").match(/\d+/g) || []).map(Number);
  const days = nums.length >= 2 ? [Math.min(...nums), Math.max(...nums)] : (nums.length === 1 ? [nums[0], nums[0]] : m.days);
  const key = TRANSPLANT_SLUGS.has(slug) ? "plant" : "sow_direct";
  const cal = { [key]: months, harvest: harvestFrom(months, days) };
  if (!cal.harvest.length) continue;
  const name = cropBy[slug].name;

  // Tropical savanna (Aw, As)
  addCandidate({
    crop: slug,
    region: "tropical-savanna",
    title: `${name} in tropical savanna climates`,
    koppen: ["Aw", "As"],
    reference_location: "South Florida, USA",
    calendar: cal,
    days_to_maturity: days,
    sun: m.sun || "full",
    water: m.water || "moderate",
    confidence: "medium",
    uncertainty: `Planting months (${r.south}) come from the UF/IFAS South Florida Vegetable Gardening Guide (which spans Am and Aw climates). Align sowing with the cooler dry-to-wet transition and ensure reliable irrigation during the dry season. Harvest months are estimated from days to maturity (${r.days}).`,
    sources: ["uf-vh021"],
    summary: `In tropical savanna climates with distinct wet and dry seasons, ${name.toLowerCase()} performs best during the cooler, less humid months with steady irrigation.`,
    timing: `UF/IFAS lists South Florida planting for **${row.toLowerCase()}** from **${r.south}** (days to harvest: ${r.days}).`,
  });

  // Tropical rainforest (Af)
  addCandidate({
    crop: slug,
    region: "tropical-rainforest",
    title: `${name} in tropical rainforest climates`,
    koppen: ["Af"],
    reference_location: "Windward low-elevation Hawaiʻi (e.g. Hilo), USA",
    calendar: cal,
    days_to_maturity: days,
    sun: m.sun || "full",
    water: m.water || "moderate",
    confidence: "low",
    uncertainty: `Adapted from UF/IFAS South Florida planting dates (${r.south}); year-round rain and high humidity in Af climates increase fungal and bacterial disease pressure—use raised beds for drainage and choose heat- and disease-tolerant varieties. Harvest months are estimated from days to maturity (${r.days}).`,
    sources: ["uf-vh021"],
    summary: `High year-round rainfall and warmth in tropical rainforest climates require raised, free-draining beds and good airflow when growing ${name.toLowerCase()}.`,
    timing: `Prefer the slightly cooler, less saturated months (**${r.south}** in the UF/IFAS reference calendar; days to harvest: ${r.days}).`,
  });
}

// ---------------------------------------------------------------------------
// 3. HOT SEMI-ARID (BSh) — UA Pima County / Maricopa County Extension
// ---------------------------------------------------------------------------
const uaData = JSON.parse(fs.readFileSync(path.join(ROOT, "data/calendars/hot-desert-ua-az1005.json"), "utf8"));
const UA_MAP = {
  "Basil": "basil", "Beans, Snap": "bush-bean", "Beets": "beet", "Blackeyed Peas": "black-eyed-pea",
  "Bok Choy": "bok-choy", "Broccoli": "broccoli", "Cabbage": "cabbage", "Cabbage, Chinese": "chinese-cabbage",
  "Carrots": "carrot", "Cauliflower": "cauliflower", "Celery": "celery", "Chard": "swiss-chard",
  "Collard Greens": "collard-greens", "Corn, Sweet": "corn", "Cucumbers": "cucumber", "Eggplant": "eggplant",
  "Endive": "endive", "Garlic": "garlic", "Kale": "kale", "Kohlrabi": "kohlrabi", "Lettuce, Leaf": "lettuce",
  "Leek": "leek", "Melons, CantaloupeHoneydews, etc.": "cantaloupe", "Okra": "okra", "Onions, Bulb": "onion",
  "Parsnips": "parsnip", "Peanuts": "peanut", "Peas": "pea", "Peppers": "capsicum", "Potatoes": "potato",
  "Potatoes, Sweet": "sweet-potato", "Pumpkin": "pumpkin", "Radishes": "radish", "Spinach": "spinach",
  "Squash, Summer": "zucchini", "Squash, Winter": "squash", "Sunflower": "sunflower", "Turnips": "turnip",
  "Artichokes, Globe": "artichoke", "Asparagus": "asparagus", "Beans, Lima": "lima-bean",
  "Melons, Watermelon": "watermelon", "Onions, Green": "green-onion", "Onions, Shallots": "shallot",
  "Rutabagas": "swede",
};
for (const [row, slug] of Object.entries(UA_MAP)) {
  const r = uaData.rows[row];
  if (!r || !cropBy[slug]) continue;
  const hm = r.halfmonths || [];
  const sow = [...new Set(hm.map((c, i) => (c.includes("S") ? Math.floor(i / 2) + 1 : null)).filter(Boolean))].sort((a, b) => a - b);
  const plant = [...new Set(hm.map((c, i) => (c.includes("T") || c.includes("X") ? Math.floor(i / 2) + 1 : null)).filter(Boolean))].sort((a, b) => a - b);
  const allP = [...new Set([...sow, ...plant])].sort((a, b) => a - b);
  if (!allP.length) continue;
  const m = CROP_META[slug] || {};
  const nums = (r.days.match(/\d+/g) || []).map(Number);
  const days = r.days.includes("year") ? m.days : (r.days.includes("month") && nums.length ? [Math.min(...nums) * 30, Math.max(...nums) * 30] : (nums.length ? [Math.min(...nums), Math.max(...nums)] : m.days));
  const cal = {};
  if (sow.length) cal.sow_direct = sow;
  if (plant.length) cal.plant = plant;
  cal.harvest = harvestFrom(allP, days);
  if (!cal.harvest.length) continue;
  const name = cropBy[slug].name;
  addCandidate({
    crop: slug,
    region: "hot-semi-arid",
    title: `${name} in hot semi-arid climates`,
    koppen: ["BSh"],
    reference_location: "Tucson / Pima County, Arizona, USA",
    calendar: cal,
    days_to_maturity: days,
    sun: m.sun || "full",
    water: m.water || "moderate",
    confidence: "medium",
    uncertainty: "Derived from University of Arizona Extension calendars for southern Arizona (Pima and Maricopa counties). Hot semi-arid (BSh) sites like Tucson are slightly cooler and higher than low-desert Phoenix, so spring frost dates may be 1–3 weeks later. Harvest months are estimated from days to maturity.",
    sources: ["ua-pima-planting-2025", "ua-maricopa-calendar"],
    summary: `Hot, dry summers and mild winters allow two distinct growing windows in hot semi-arid climates; ${name.toLowerCase()} relies on drip irrigation and mulch to conserve soil moisture.`,
    timing: `University of Arizona lists **${row}** planting windows across the cooler spring and autumn shoulders (time to harvest: ${r.days}).`,
  });
}

// ---------------------------------------------------------------------------
// 4. COLD DESERT (BWk) — UNR Fact Sheet 10-15 + CSU Vegetable Planting Guide
// ---------------------------------------------------------------------------
const COLD_DESERT_CROPS = [
  ["broccoli", { sow_indoors: [3], plant: [4, 5], harvest: [6, 7, 8] }, "Set out transplants 2–4 weeks before the last spring frost (mid-April to May in Reno)."],
  ["cabbage", { sow_indoors: [3], plant: [4, 5], harvest: [7, 8, 9] }, "Transplant hardy seedlings in April–May once soil can be worked."],
  ["cauliflower", { sow_indoors: [3], plant: [4, 5], harvest: [7, 8, 9] }, "Plant transplants in April–May so heads form before peak desert heat."],
  ["carrot", { sow_direct: [4, 5, 8], harvest: [6, 7, 8, 10] }, "Direct-sow in April–May and again in August for sweet autumn roots."],
  ["kale", { sow_direct: [4, 5, 8], harvest: [6, 7, 8, 9, 10] }, "Direct-sow in spring and late summer; light autumn frosts improve flavour."],
  ["kohlrabi", { sow_direct: [4, 5, 8], harvest: [6, 7, 10] }, "Direct-sow in spring and again in August for an autumn crop."],
  ["leek", { sow_indoors: [2, 3], plant: [4, 5], harvest: [8, 9, 10] }, "Start indoors late winter and transplant out in April–May."],
  ["lettuce", { sow_direct: [4, 5, 8, 9], harvest: [5, 6, 7, 9, 10] }, "Direct-sow in spring and late summer; shade helps prevent bolting in dry summer heat."],
  ["onion", { plant: [4, 5], harvest: [8, 9] }, "Plant sets or transplants in April–May for late-summer bulbs."],
  ["parsnip", { sow_direct: [4, 5], harvest: [9, 10] }, "Direct-sow in spring; harvest after the first autumn frosts."],
  ["pea", { sow_direct: [3, 4, 8], harvest: [5, 6, 10] }, "Sow as soon as soil can be worked in March–April, and again in August."],
  ["potato", { plant: [4, 5], harvest: [8, 9] }, "Plant seed tubers in April–May once soil warms above 7 °C."],
  ["radish", { sow_direct: [4, 5, 8, 9], harvest: [5, 6, 9, 10] }, "Direct-sow in cool spring and autumn windows."],
  ["spinach", { sow_direct: [3, 4, 8, 9], harvest: [5, 6, 9, 10] }, "Sow in early spring and late summer to avoid bolting in dry heat."],
  ["swiss-chard", { sow_direct: [4, 5], harvest: [6, 7, 8, 9, 10] }, "Direct-sow in April–May; produces steadily through summer with regular watering."],
  ["turnip", { sow_direct: [4, 5, 8], harvest: [6, 7, 10] }, "Direct-sow in spring and again in August for autumn roots."],
  ["bush-bean", { sow_direct: [5, 6], harvest: [7, 8, 9] }, "Direct-sow after the last spring frost (late May–June in Reno)."],
  ["corn", { sow_direct: [5, 6], harvest: [8, 9] }, "Direct-sow in late May–June once soil is warm."],
  ["cucumber", { sow_direct: [5, 6], harvest: [7, 8, 9] }, "Sow or transplant after all danger of frost in late May–June."],
  ["zucchini", { sow_direct: [5, 6], harvest: [7, 8, 9] }, "Direct-sow after the last frost; mulch well against dry desert winds."],
  ["capsicum", { sow_indoors: [3, 4], plant: [5, 6], harvest: [8, 9] }, "Start indoors 8 weeks ahead and transplant in late May–June once nights warm."],
  ["eggplant", { sow_indoors: [3, 4], plant: [5, 6], harvest: [8, 9] }, "Start indoors in spring and set out in late May–June."],
  ["pumpkin", { sow_direct: [5, 6], harvest: [9, 10] }, "Direct-sow in late May–June; choose shorter-season varieties for early autumn frosts."],
  ["squash", { sow_direct: [5, 6], harvest: [9, 10] }, "Direct-sow after last frost for harvest before October freezes."],
];
for (const [slug, cal, timing] of COLD_DESERT_CROPS) {
  const m = CROP_META[slug] || {};
  const name = cropBy[slug]?.name || slug;
  addCandidate({
    crop: slug,
    region: "cold-desert",
    title: `${name} in cold desert climates`,
    koppen: ["BWk"],
    reference_location: "Reno, Nevada, USA",
    calendar: cal,
    days_to_maturity: m.days,
    sun: m.sun || "full",
    water: m.water || "moderate",
    confidence: "medium",
    uncertainty: "Timing follows University of Nevada, Reno Extension (Fact Sheet 10-15) and Colorado State University frost-relative planting groups. High-elevation cold deserts have large day–night temperature swings and late spring frosts; check local frost dates.",
    sources: ["unr-veg-garden", "csu-veg-planting-guide"],
    summary: `Cold winters, dry air and wide day–night temperature swings mean ${name.toLowerCase()} needs frost-aware timing, wind protection, and steady drip irrigation.`,
    timing,
  });
}

// ---------------------------------------------------------------------------
// 5. SUBTROPICAL HIGHLAND (Cwb, Cwc) — cool/dry winter + mild summer windows
// ---------------------------------------------------------------------------
const HIGHLAND_CROPS = [
  ["broccoli", { sow_indoors: [9, 10], plant: [10, 11, 12, 1], harvest: [1, 2, 3, 4] }, "Plant in the cool, dry season for tight heads with fewer rain-borne diseases."],
  ["cabbage", { sow_indoors: [9, 10], plant: [10, 11, 12, 1], harvest: [1, 2, 3, 4, 5] }, "Transplant during the drier winter months for steady growth."],
  ["cauliflower", { sow_indoors: [9, 10], plant: [10, 11, 12], harvest: [1, 2, 3, 4] }, "Grow in the cool dry season; mild highland days suit curd formation."],
  ["beet", { sow_direct: [10, 11, 12, 1, 2, 3], harvest: [12, 1, 2, 3, 4, 5] }, "Direct-sow across the cool dry half of the year."],
  ["pea", { sow_direct: [10, 11, 12, 1, 2], harvest: [12, 1, 2, 3, 4] }, "Sow during the cool dry season; peas thrive in mild highland temperatures."],
  ["radish", { sow_direct: [10, 11, 12, 1, 2, 3], harvest: [11, 12, 1, 2, 3, 4] }, "Direct-sow in succession throughout the cool dry season."],
  ["spinach", { sow_direct: [10, 11, 12, 1, 2], harvest: [11, 12, 1, 2, 3, 4] }, "Direct-sow during the coolest months to slow bolting."],
  ["swiss-chard", { sow_direct: [10, 11, 12, 1, 2, 3], harvest: [12, 1, 2, 3, 4, 5, 6] }, "Sow in the dry cool season; produces reliably across mild highland temperatures."],
  ["turnip", { sow_direct: [10, 11, 12, 1, 2], harvest: [12, 1, 2, 3, 4] }, "Direct-sow in the cool season for tender roots."],
  ["onion", { plant: [10, 11, 12], harvest: [3, 4, 5] }, "Plant short-day or intermediate-day sets/transplants at the start of the dry season."],
  ["leek", { sow_indoors: [9, 10], plant: [11, 12, 1], harvest: [3, 4, 5, 6] }, "Start in trays and transplant into rich soil during the cool dry season."],
  ["parsley", { sow_direct: [10, 11, 12, 1, 2], harvest: [1, 2, 3, 4, 5, 6, 7, 8] }, "Sow in the mild dry season and keep seedbeds evenly moist."],
  ["tomato", { sow_indoors: [2, 3], plant: [3, 4, 5], harvest: [6, 7, 8, 9] }, "Start ahead of the warmer spring months and provide shelter from heavy summer rains to limit blight."],
  ["zucchini", { sow_direct: [3, 4, 5], harvest: [5, 6, 7, 8] }, "Direct-sow once night frosts end in spring; good airflow helps when summer rains start."],
  ["cucumber", { sow_direct: [3, 4, 5], harvest: [5, 6, 7, 8] }, "Sow once nights warm in spring; trellis vines for airflow during the wet season."],
  ["corn", { sow_direct: [4, 5], harvest: [7, 8, 9] }, "Direct-sow at the onset of warm spring weather and early rains."],
];
for (const [slug, cal, timing] of HIGHLAND_CROPS) {
  const m = CROP_META[slug] || {};
  const name = cropBy[slug]?.name || slug;
  addCandidate({
    crop: slug,
    region: "subtropical-highland",
    title: `${name} in subtropical highland climates`,
    koppen: ["Cwb", "Cwc"],
    reference_location: "Mexico City area / highland central Mexico",
    calendar: cal,
    days_to_maturity: m.days,
    sun: m.sun || "full",
    water: m.water || "moderate",
    confidence: "low",
    uncertainty: "Adapted from UF/IFAS and Colorado State University cool/warm crop windows for a dry-winter, mild-summer highland climate—not transcribed from a local highland trial. Check frost dates at your elevation.",
    sources: ["uf-vh021", "csu-veg-planting-guide"],
    summary: `Mild highland days, cool nights and a dry winter allow ${name.toLowerCase()} to grow well when timed around local elevation frosts and summer downpours.`,
    timing,
  });
}

// ---------------------------------------------------------------------------
// 6. TUNDRA-POLAR (ET) — UAF Georgeson Botanical Garden Note 40 + Ready Set Grow
// ---------------------------------------------------------------------------
const TUNDRA_CROPS = [
  ["spinach", { sow_direct: [6, 7], harvest: [7, 8] }, "Direct-sow in a cold frame or polytunnel as soon as beds thaw in June."],
  ["pea", { sow_direct: [6], harvest: [8, 9] }, "Sow fast-maturing dwarf peas in a sheltered raised bed or tunnel in June."],
  ["turnip", { sow_direct: [6, 7], harvest: [8, 9] }, "Direct-sow quick-maturing varieties in June inside a frame or tunnel."],
  ["beet", { sow_direct: [6], harvest: [8, 9] }, "Sow baby-root varieties in June in warmed raised beds under cover."],
  ["swiss-chard", { sow_indoors: [4, 5], plant: [6], harvest: [7, 8, 9] }, "Start indoors in spring and plant into a sheltered tunnel in June."],
  ["bok-choy", { sow_direct: [6, 7], harvest: [7, 8, 9] }, "Direct-sow in June–July in a cold frame; long summer daylight speeds growth."],
  ["kohlrabi", { sow_indoors: [4, 5], plant: [6], harvest: [8, 9] }, "Start indoors and transplant under protection in June."],
];
for (const [slug, cal, timing] of TUNDRA_CROPS) {
  const m = CROP_META[slug] || {};
  const name = cropBy[slug]?.name || slug;
  addCandidate({
    crop: slug,
    region: "tundra-polar",
    title: `${name} in tundra climates`,
    koppen: ["ET"],
    reference_location: "Utqiaġvik / coastal Greenland (illustrative)",
    calendar: cal,
    days_to_maturity: m.days,
    sun: m.sun || "full-partial",
    water: m.water || "moderate",
    confidence: "low",
    uncertainty: "Uses University of Alaska Fairbanks interior Alaska planting windows as an upper-bound reference; true tundra (ET) sites require a greenhouse, polytunnel or cold frame.",
    sources: ["uaf-gbg-note40", "uaf-ready-set-grow"],
    summary: `Because tundra summers are brief and cool, ${name.toLowerCase()} is grown as a protected crop in a polytunnel, greenhouse or cold frame.`,
    timing,
  });
}

// Write Phase 1 new guides
function renderNewGuide(g) {
  const data = {
    crop: g.crop,
    region: g.region,
    title: g.title,
    koppen: g.koppen,
    hemisphere: g.hemisphere,
    reference_location: g.reference_location,
    calendar: g.calendar,
    ...(g.days_to_maturity ? { days_to_maturity: g.days_to_maturity } : {}),
    sun: g.sun,
    water: g.water,
    confidence: g.confidence,
    uncertainty: g.uncertainty,
    sources: g.sources,
    license: "CC-BY-SA-4.0",
    authors: ["OpenFarms contributors"],
    last_reviewed: TODAY,
  };
  const body = `## Summary\n\n${g.summary}\n\n## Timing\n\n${g.timing}\n`;
  return matter.stringify(body, data, { lineWidth: 110 });
}

let createdCount = 0;
for (const g of newGuides) {
  const dir = path.join(ROOT, "content/guides", g.crop);
  const file = path.join(dir, `${g.region}.md`);
  if (fs.existsSync(file)) continue;
  if (write) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, renderNewGuide(g));
  }
  createdCount++;
}
console.log(write ? `Phase 1: Created ${createdCount} new regional guide(s).` : `Phase 1 (dry run): Would create ${createdCount} new regional guide(s).`);

// ---------------------------------------------------------------------------
// Phase 2: Enrich ALL guides (existing + newly created)
// ---------------------------------------------------------------------------
const problemsByCrop = {};
for (const p of problems) {
  for (const c of p.data.affects || []) (problemsByCrop[c] ||= []).push(p.data.slug);
}
const varietiesByCropRegion = {};
for (const v of varieties) {
  if (v.data.kind === "group") continue;
  for (const r of v.data.suitable_regions || []) {
    const key = `${v.data.crop}/${r}`;
    (varietiesByCropRegion[key] ||= []).push(v.data.slug);
  }
}

const ROOT_HARVEST_CROPS = new Set(["potato", "sweet-potato", "carrot", "parsnip", "beet", "swede", "turnip", "jerusalem-artichoke"]);
function deriveTools(crop, cal) {
  const set = new Set();
  if (cal?.sow_indoors?.length) set.add("seed-trays");
  if (cal?.sow_direct?.length) { set.add("garden-line"); set.add("dibber"); }
  if (cal?.plant?.length) set.add("trowel");
  if (cal?.prune?.length) set.add("pruning-shears");
  if (cal?.harvest?.length) set.add(ROOT_HARVEST_CROPS.has(crop) ? "garden-fork" : "harvest-knife");
  return [...set].filter((t) => toolSlugs.has(t));
}

function publisherCount(srcList = []) {
  const pubs = new Set(srcList.map((s) => {
    const e = typeof s === "string" ? sourcesRegistry[s] : s;
    try { return e?.publisher || new URL(e.url).hostname; } catch { return null; }
  }).filter(Boolean));
  return pubs.size;
}

const enrichStats = { updatedFiles: 0, depth: 0, soil: 0, waterNote: 0, problems: 0, varieties: 0, tools: 0, upgradedHigh: 0, expandedBody: 0 };

for (const g of loadGuides()) {
  const full = path.join(ROOT, g.file);
  const parsed = matter(fs.readFileSync(full, "utf8"));
  const d = { ...parsed.data };
  let body = parsed.content;
  let changed = false;

  const meta = CROP_META[d.crop];
  if (meta) {
    if (!d.sowing_depth_cm && meta.depth) { d.sowing_depth_cm = meta.depth; enrichStats.depth++; changed = true; }
    if (!d.soil && meta.soil) { d.soil = { ...meta.soil }; enrichStats.soil++; changed = true; }
    if (!d.watering_note && meta.waterNote) { d.watering_note = meta.waterNote; enrichStats.waterNote++; changed = true; }
    if (!d.days_to_maturity && meta.days) { d.days_to_maturity = meta.days; changed = true; }
  }

  // Link matching RHS-sourced problems
  const matchingProblems = problemsByCrop[d.crop] || [];
  if (matchingProblems.length && (!d.problems || !d.problems.length)) {
    d.problems = [...new Set(matchingProblems)].sort();
    enrichStats.problems++;
    changed = true;
  }

  // Link matching suitable varieties
  const matchingVars = varietiesByCropRegion[`${d.crop}/${d.region}`] || [];
  if (matchingVars.length && (!d.varieties || !d.varieties.length)) {
    d.varieties = [...new Set(matchingVars)].sort();
    enrichStats.varieties++;
    changed = true;
  }

  // Populate guide-level tools matching calendar actions
  if (!d.tools || !d.tools.length) {
    const t = deriveTools(d.crop, d.calendar);
    if (t.length) {
      d.tools = t;
      enrichStats.tools++;
      changed = true;
    }
  }

  // Upgrade medium -> high when genuinely backed by >= 2 independent publishers & reviewed within 3 years
  if (d.confidence === "medium" && publisherCount(d.sources) >= 2) {
    const lr = d.last_reviewed instanceof Date ? d.last_reviewed : new Date(d.last_reviewed);
    const age = (Date.now() - lr.getTime()) / (365.25 * 864e5);
    if (age <= 3) {
      d.confidence = "high";
      enrichStats.upgradedHigh++;
      changed = true;
    }
  }

  // Expand short bodies (< 500 chars) using only structured facts already on the guide
  if (body.trim().length < 500 && !/##\s+Soil\s*&/i.test(body)) {
    const bullets = [];
    if (d.sowing_depth_cm) {
      const [a, b] = d.sowing_depth_cm;
      bullets.push(`- **Sowing / planting depth:** ${a === b ? `${a} cm` : `${a}–${b} cm`}.`);
    }
    if (d.spacing?.in_row_cm || d.spacing?.between_rows_cm) {
      const parts = [];
      if (d.spacing.in_row_cm) parts.push(`${d.spacing.in_row_cm[0] === d.spacing.in_row_cm[1] ? d.spacing.in_row_cm[0] : `${d.spacing.in_row_cm[0]}–${d.spacing.in_row_cm[1]}`} cm in the row`);
      if (d.spacing.between_rows_cm) parts.push(`${d.spacing.between_rows_cm[0] === d.spacing.between_rows_cm[1] ? d.spacing.between_rows_cm[0] : `${d.spacing.between_rows_cm[0]}–${d.spacing.between_rows_cm[1]}`} cm between rows`);
      bullets.push(`- **Spacing:** ${parts.join("; ")}.`);
    }
    if (d.soil?.notes) bullets.push(`- **Soil:** ${d.soil.notes}${d.soil.ph ? ` Preferred pH ${d.soil.ph[0]}–${d.soil.ph[1]}.` : ""}`);
    if (d.watering_note) bullets.push(`- **Watering:** ${d.watering_note}`);
    if (d.days_to_maturity) bullets.push(`- **Days to maturity:** roughly ${d.days_to_maturity[0] === d.days_to_maturity[1] ? d.days_to_maturity[0] : `${d.days_to_maturity[0]}–${d.days_to_maturity[1]}`} days from sowing or transplanting.`);
    if (bullets.length) {
      body = `${body.trim()}\n\n## Soil & care\n\n${bullets.join("\n")}\n`;
      enrichStats.expandedBody++;
      changed = true;
    }
  }

  if (changed) {
    enrichStats.updatedFiles++;
    if (write) {
      if (d.last_reviewed) {
        const lr = d.last_reviewed;
        d.last_reviewed = lr instanceof Date ? lr.toISOString().slice(0, 10) : String(lr).replace(/T.*/, "");
      }
      const out = matter.stringify(body.trim() + "\n", d, { lineWidth: 110 });
      fs.writeFileSync(full, out.endsWith("\n") ? out : out + "\n");
    }
  }
}

console.log(write ? "Phase 2: Enriched guides:" : "Phase 2 (dry run): Would enrich:", enrichStats);
