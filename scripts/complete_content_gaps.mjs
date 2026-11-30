#!/usr/bin/env node
// 1. Add 7 high-frequency RHS-sourced problem pages.
// 2. Add native Southern Hemisphere guides (<region>-south.md) for staple crops in
//    temperate-oceanic, mediterranean, and humid-subtropical climates.
// 3. Close remaining soil, watering_note, spacing, annual sowing_depth_cm/days_to_maturity,
//    and problem-link gaps across all guides.
//
// Usage:
//   node scripts/complete_content_gaps.mjs --write
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { ROOT, loadCrops, loadGuides, loadProblems, loadTools } from "./content.js";

const write = process.argv.includes("--write");
const TODAY = new Date().toISOString().slice(0, 10);
const crops = loadCrops();
const cropSet = new Set(crops.map((c) => c.data.slug));
const cropBy = Object.fromEntries(crops.map((c) => [c.data.slug, c.data]));
const toolSlugs = new Set(loadTools().map((t) => t.data.slug));

// ---------------------------------------------------------------------------
// 1. New RHS-sourced problem pages
// ---------------------------------------------------------------------------
const NEW_PROBLEMS = [
  {
    slug: "powdery-mildew",
    name: "Powdery mildew",
    kind: "disease",
    caused_by: "Host-specific powdery mildew fungi (Erysiphales)",
    affects: ["zucchini", "squash", "pumpkin", "cucumber", "cantaloupe", "watermelon", "pea", "apple", "grapes", "strawberry", "gooseberry", "black-currant", "lettuce"],
    conditions: "Dry soil at the roots combined with humid, still air around crowded foliage.",
    sources: ["rhs-powdery-mildews"],
    body: "## Symptoms\n\n- A white, dusty fungal coating on upper and lower leaf surfaces, stems, and occasionally flower buds.\n- Severely affected leaves yellow, curl, and die back early, reducing yield.\n\n## Management\n\n- Space plants for good airflow and prune fruit bushes to an open framework.\n- Keep roots evenly watered and mulched during dry spells.\n- Remove heavily affected leaves promptly and choose resistant cultivars where available.\n",
  },
  {
    slug: "downy-mildew",
    name: "Downy mildew",
    kind: "disease",
    caused_by: "Oomycete (fungus-like) pathogens (Peronosporaceae)",
    affects: ["lettuce", "spinach", "onion", "shallot", "garlic", "leek", "cabbage", "broccoli", "cauliflower", "kale", "pea", "grapes", "carrot", "parsnip", "rhubarb", "radish"],
    conditions: "Prolonged leaf wetness, cool damp nights, and crowded foliage.",
    sources: ["rhs-downy-mildews"],
    body: "## Symptoms\n\n- Pale yellow or angular blotches on upper leaf surfaces with fuzzy white, grey, or purplish growth underneath.\n- Infected leaves shrivel and brown; onion bulbs may soften or sprout early in store.\n\n## Management\n\n- Water at the base in the morning so foliage dries before nightfall.\n- Give plants generous spacing and clear away infected crop debris to limit overwintering resting spores.\n- Rotate susceptible crops and select resistant varieties where offered.\n",
  },
  {
    slug: "damping-off",
    name: "Damping off",
    kind: "disease",
    caused_by: "Soil-borne fungi and oomycetes (Pythium, Phytophthora, Rhizoctonia)",
    affects: ["tomato", "capsicum", "eggplant", "lettuce", "cabbage", "broccoli", "cauliflower", "basil", "celery", "cucumber", "zucchini", "onion", "leek"],
    conditions: "Cool, soggy, overcrowded seed trays with poor ventilation.",
    sources: ["rhs-damping-off"],
    body: "## Symptoms\n\n- Emerging seedlings collapse at soil level with thin, water-soaked stems, often with fine white fungal threads.\n- Patches of seed fail to emerge in trays.\n\n## Management\n\n- Use clean trays and fresh seed compost; sow thinly.\n- Keep compost lightly moist rather than waterlogged and ventilate propagators as soon as seedlings appear.\n- Water with clean tap water rather than stored water-butt water for indoor sowings.\n",
  },
  {
    slug: "aphids",
    name: "Aphids (greenfly and blackfly)",
    kind: "pest",
    caused_by: "Sap-sucking true bugs (Aphidoidea)",
    affects: ["bush-bean", "green-bean", "fava-bean", "runner-bean", "pea", "cabbage", "broccoli", "cauliflower", "kale", "lettuce", "spinach", "tomato", "capsicum", "potato", "apple", "pear", "plum", "cherry", "strawberry", "black-currant", "red-currant"],
    conditions: "Mild spring and summer weather; soft, lush nitrogen-rich shoot tips.",
    sources: ["rhs-aphids"],
    body: "## Symptoms\n\n- Clusters of small green, black, or greyish insects on shoot tips, buds, and leaf undersides.\n- Curled or distorted young leaves, sticky honeydew, and black sooty mould.\n\n## Management\n\n- Tolerate light colonies—aphids support ladybirds, hoverflies, lacewings, and birds that bring numbers down naturally.\n- Pinch out heavily infested broad bean shoot tips once lower pods have set, or dislodge clusters with a jet of water.\n- Avoid over-feeding with high-nitrogen fertiliser.\n",
  },
  {
    slug: "slugs",
    name: "Slugs and snails",
    kind: "pest",
    caused_by: "Terrestrial gastropod molluscs",
    affects: ["lettuce", "spinach", "bok-choy", "chinese-cabbage", "cabbage", "broccoli", "cauliflower", "kale", "bush-bean", "runner-bean", "pea", "potato", "strawberry", "celery", "swiss-chard", "arugula", "basil", "cucumber", "zucchini"],
    conditions: "Damp, mild nights, heavy mulch, and newly emerged seedlings or transplants.",
    sources: ["rhs-slugs"],
    body: "## Symptoms\n\n- Irregular ragged holes in leaves, stems, and ripe strawberries, accompanied by silvery slime trails.\n- Newly planted seedlings and emerging shoots can be grazed down overnight.\n\n## Management\n\n- Raise vulnerable crops in modules and plant out sturdy, larger seedlings.\n- Water in the morning so the soil surface is drier at night, and encourage predators such as beetles, frogs, and birds.\n- Hand-pick by torchlight on damp evenings around newly planted beds.\n",
  },
  {
    slug: "carrot-fly",
    name: "Carrot fly",
    scientific_name: "Chamaepsila rosae",
    kind: "pest",
    caused_by: "Larvae of a small black fly attracted to the scent of crushed carrot foliage",
    affects: ["carrot", "parsnip", "celery", "celeriac", "parsley", "fennel"],
    conditions: "Low-flying adult flies active from late spring to autumn, especially after thinning.",
    sources: ["rhs-carrot-fly"],
    body: "## Symptoms\n\n- Rusty-brown tunnels and scarring on taproots; foliage may turn reddish and wilt in dry weather.\n\n## Management\n\n- Cover crops from sowing with fine insect-proof mesh (0.8–1.4 mm) or erect a 60 cm barrier around the bed.\n- Sow thinly to minimise thinning; thin on still evenings and clear away all pulled foliage immediately.\n- Choose partially resistant cultivars and rotate away from the previous year's bed.\n",
  },
  {
    slug: "cabbage-caterpillars",
    name: "Cabbage caterpillars",
    scientific_name: "Pieris brassicae / Pieris rapae",
    kind: "pest",
    caused_by: "Larvae of large white, small white, and cabbage moth butterflies and moths",
    affects: ["cabbage", "broccoli", "cauliflower", "kale", "kohlrabi", "bok-choy", "chinese-cabbage", "collard-greens", "swede", "turnip", "radish"],
    conditions: "Warm, sunny weather from late spring through early autumn when adults lay eggs on brassica leaves.",
    sources: ["rhs-cabbage-caterpillars"],
    body: "## Symptoms\n\n- Skeletonised outer leaves, ragged holes, and dark green droppings in the hearts of brassicas.\n- Clusters of yellow butterfly eggs or pale white moth eggs on leaf undersides.\n\n## Management\n\n- Cover brassicas with fine butterfly netting (4–7 mm mesh) held clear of the foliage on hoops.\n- Inspect leaf undersides weekly and rub off eggs and small caterpillars by hand.\n- Encourage birds and parasitoid wasps that naturally reduce caterpillar numbers.\n",
  },
];

let createdProblems = 0;
for (const p of NEW_PROBLEMS) {
  const file = path.join(ROOT, "content/problems", `${p.slug}.md`);
  if (fs.existsSync(file)) continue;
  const affects = p.affects.filter((c) => cropSet.has(c));
  const data = {
    slug: p.slug,
    name: p.name,
    ...(p.scientific_name ? { scientific_name: p.scientific_name } : {}),
    kind: p.kind,
    caused_by: p.caused_by,
    affects,
    conditions: p.conditions,
    sources: p.sources,
    license: "CC-BY-SA-4.0",
    authors: ["OpenFarms contributors"],
    last_reviewed: TODAY,
  };
  if (write) fs.writeFileSync(file, matter.stringify(p.body, data, { lineWidth: 110 }));
  createdProblems++;
}
console.log(`Problems: created ${createdProblems} new RHS-sourced problem page(s).`);

// ---------------------------------------------------------------------------
// 2. Native Southern Hemisphere guides (<region>-south.md)
// ---------------------------------------------------------------------------
const SOUTH_REGIONS = [
  {
    region: "temperate-oceanic",
    koppen: ["Cfb", "Cfc"],
    ref: "Central West NSW / Melbourne / Auckland, Southern Hemisphere",
    sources: ["nsw-dpi-central-west"],
    uncertainty: "Planting and harvest seasons follow NSW Department of Primary Industries (Primefact 56) for temperate southeastern Australia; cooler coastal sites (Tasmania, South Island NZ, southern Chile) plant 2–4 weeks later in spring.",
    crops: [
      ["tomato", { sow_indoors: [8, 9], plant: [10, 11], harvest: [1, 2, 3, 4] }, "Start seeds indoors in August–September and transplant out in October–November once frost risk passes."],
      ["potato", { plant: [9, 10, 11], harvest: [1, 2, 3, 4] }, "Plant certified seed tubers from September to November for summer and autumn harvest."],
      ["carrot", { sow_direct: [8, 9, 10, 11, 1, 2], harvest: [11, 12, 1, 2, 3, 4, 5] }, "Direct-sow from late winter through summer in successive batches."],
      ["lettuce", { sow_direct: [8, 9, 10, 11, 2, 3], harvest: [10, 11, 12, 1, 4, 5] }, "Sow through spring and again in late summer and early autumn for crisp heads."],
      ["beet", { sow_direct: [8, 9, 10, 11, 1, 2], harvest: [11, 12, 1, 2, 3, 4, 5] }, "Direct-sow from August through February for spring, summer, and autumn roots."],
      ["broccoli", { sow_indoors: [1, 2, 7, 8], plant: [2, 3, 8, 9], harvest: [5, 6, 7, 11, 12] }, "Transplant in late summer/early autumn for winter heads and again in early spring."],
      ["cabbage", { sow_indoors: [1, 2, 7, 8], plant: [2, 3, 8, 9], harvest: [5, 6, 7, 11, 12, 1] }, "Plant seedlings in early spring for summer heads and in late summer/autumn for winter harvest."],
      ["cauliflower", { sow_indoors: [1, 2], plant: [2, 3], harvest: [6, 7, 8] }, "Set out transplants in late summer to early autumn so curds form in cool winter weather."],
      ["pea", { sow_direct: [7, 8, 9, 2, 3], harvest: [10, 11, 12, 5, 6] }, "Direct-sow in late winter–spring and again in late summer for autumn pods."],
      ["bush-bean", { sow_direct: [10, 11, 12, 1], harvest: [12, 1, 2, 3] }, "Direct-sow from October through January once soil warms above 15 °C."],
      ["corn", { sow_direct: [10, 11, 12], harvest: [1, 2, 3] }, "Direct-sow in blocks from October to December for midsummer to early autumn ears."],
      ["pumpkin", { sow_direct: [10, 11], harvest: [2, 3, 4] }, "Sow in October–November after frosts end; harvest in late summer and autumn once rinds harden."],
      ["zucchini", { sow_direct: [10, 11, 12], harvest: [12, 1, 2, 3] }, "Direct-sow from October to December once nights warm."],
      ["cucumber", { sow_direct: [10, 11, 12], harvest: [12, 1, 2, 3] }, "Sow or transplant after the last spring frost in October–December."],
      ["spinach", { sow_direct: [3, 4, 8, 9], harvest: [5, 6, 7, 10, 11] }, "Direct-sow in autumn and early spring to avoid summer bolting."],
      ["kale", { sow_direct: [2, 3, 8, 9], harvest: [5, 6, 7, 8, 11, 12] }, "Sow in late summer/autumn for winter greens or in early spring."],
      ["onion", { sow_direct: [4, 5, 6], plant: [6, 7, 8], harvest: [11, 12, 1, 2] }, "Sow or transplant intermediate- and long-day onions from late autumn through winter for summer bulbs."],
      ["garlic", { plant: [3, 4, 5], harvest: [11, 12] }, "Plant cloves in autumn (March–May) for harvest in late spring and early summer."],
      ["watermelon", { sow_direct: [10, 11], harvest: [1, 2, 3] }, "Sow in October–November in a warm, sunny site for late-summer harvest."],
      ["swiss-chard", { sow_direct: [9, 10, 11, 2, 3], harvest: [11, 12, 1, 2, 3, 4, 5, 6] }, "Direct-sow in spring and early autumn for long-season picking."],
    ],
  },
  {
    region: "mediterranean",
    koppen: ["Csa", "Csb"],
    ref: "Adelaide / Perth / Cape Town / central Chile, Southern Hemisphere",
    sources: ["nsw-dpi-central-west", "ucanr-contra-costa-interior"],
    uncertainty: "Southern-hemisphere Mediterranean windows reflect mild wet winters (May–August) and hot dry summers (December–March), aligned with southern Australian and Cape Town seasonal patterns; coastal Csb sites stay cooler in summer.",
    crops: [
      ["tomato", { sow_indoors: [8, 9], plant: [10, 11], harvest: [1, 2, 3, 4] }, "Start seeds indoors in August–September and transplant in October–November with drip irrigation through the dry summer."],
      ["potato", { plant: [8, 9, 2, 3], harvest: [11, 12, 5, 6] }, "Plant seed tubers in late winter/early spring and again in late summer for an autumn crop."],
      ["carrot", { sow_direct: [8, 9, 10, 2, 3, 4], harvest: [11, 12, 1, 5, 6, 7] }, "Direct-sow in spring and late summer/autumn to avoid peak dry heat at germination."],
      ["lettuce", { sow_direct: [3, 4, 5, 8, 9, 10], harvest: [5, 6, 7, 10, 11, 12] }, "Grow through the mild autumn, winter, and spring; shade in warming late spring."],
      ["pea", { sow_direct: [3, 4, 5, 8], harvest: [6, 7, 8, 10, 11] }, "Direct-sow in autumn for winter/spring pods, or late winter in frosty inland sites."],
      ["bush-bean", { sow_direct: [10, 11, 12, 1], harvest: [12, 1, 2, 3] }, "Direct-sow once soil is warm from October through January."],
      ["broccoli", { sow_indoors: [2, 3], plant: [3, 4], harvest: [6, 7, 8, 9] }, "Transplant in autumn so heads mature during mild wet winter weather."],
      ["cabbage", { sow_indoors: [2, 3], plant: [3, 4], harvest: [6, 7, 8, 9] }, "Plant seedlings in March–April for winter and early spring harvest."],
      ["kale", { sow_direct: [2, 3, 4], harvest: [5, 6, 7, 8, 9] }, "Direct-sow in late summer and autumn for abundant winter greens."],
      ["spinach", { sow_direct: [3, 4, 5, 8, 9], harvest: [5, 6, 7, 8, 10, 11] }, "Direct-sow across the cool autumn–spring season."],
      ["garlic", { plant: [4, 5, 6], harvest: [11, 12] }, "Plant cloves in mid-to-late autumn and harvest in late spring as tops dry down."],
      ["zucchini", { sow_direct: [10, 11], harvest: [12, 1, 2, 3] }, "Direct-sow in October–November with deep watering through the dry summer."],
      ["cucumber", { sow_direct: [10, 11], harvest: [12, 1, 2, 3] }, "Sow in October–November once nights stay warm."],
      ["beet", { sow_direct: [3, 4, 8, 9, 10], harvest: [5, 6, 10, 11, 12] }, "Direct-sow in autumn and spring."],
      ["corn", { sow_direct: [10, 11, 12], harvest: [1, 2, 3] }, "Direct-sow in blocks from October to December with steady summer irrigation."],
    ],
  },
  {
    region: "humid-subtropical",
    koppen: ["Cfa"],
    ref: "Sydney / Brisbane / Buenos Aires, Southern Hemisphere",
    sources: ["nsw-dpi-central-west", "clemson-planning-a-garden"],
    uncertainty: "Southern-hemisphere humid subtropical windows reflect warm humid summers and mild winters; frost-free coastal sites can plant warm crops 2–4 weeks earlier than inland valleys.",
    crops: [
      ["tomato", { sow_indoors: [7, 8], plant: [9, 10, 1], harvest: [12, 1, 2, 3, 4] }, "Transplant in early spring (September–October) and optionally a second crop in January for autumn harvest."],
      ["potato", { plant: [8, 9, 2], harvest: [11, 12, 5, 6] }, "Plant certified seed tubers in late winter/early spring and again in late summer."],
      ["carrot", { sow_direct: [3, 4, 8, 9], harvest: [6, 7, 11, 12] }, "Sow in autumn and early spring to avoid peak summer humidity."],
      ["lettuce", { sow_direct: [3, 4, 5, 8, 9], harvest: [5, 6, 7, 10, 11] }, "Grow through the cooler autumn, winter, and spring months."],
      ["bush-bean", { sow_direct: [9, 10, 11, 1, 2], harvest: [11, 12, 1, 3, 4] }, "Direct-sow in spring and again in late summer."],
      ["broccoli", { sow_indoors: [2, 3], plant: [3, 4, 5], harvest: [6, 7, 8] }, "Grow as a cool-season autumn–winter crop."],
      ["cabbage", { sow_indoors: [2, 3], plant: [3, 4, 5], harvest: [6, 7, 8, 9] }, "Transplant in autumn for reliable winter heads."],
      ["pea", { sow_direct: [3, 4, 5, 8], harvest: [6, 7, 8, 10] }, "Direct-sow in autumn for winter/spring pods."],
      ["spinach", { sow_direct: [3, 4, 5, 8], harvest: [5, 6, 7, 10] }, "Sow in the cool autumn–winter window."],
      ["zucchini", { sow_direct: [9, 10, 11, 1], harvest: [11, 12, 1, 3, 4] }, "Direct-sow in spring and late summer; watch for powdery mildew in humid weather."],
      ["cucumber", { sow_direct: [9, 10, 11, 1], harvest: [11, 12, 1, 3, 4] }, "Sow once nights warm in spring; trellis for airflow in summer humidity."],
      ["corn", { sow_direct: [9, 10, 11, 12], harvest: [12, 1, 2, 3] }, "Direct-sow in blocks from September through December."],
      ["sweet-potato", { plant: [10, 11, 12], harvest: [2, 3, 4, 5] }, "Plant slips in warm spring–early summer soil for late-summer and autumn harvest."],
      ["garlic", { plant: [3, 4, 5], harvest: [10, 11] }, "Plant cloves in autumn for late-spring harvest."],
      ["beet", { sow_direct: [3, 4, 8, 9], harvest: [5, 6, 10, 11] }, "Direct-sow in autumn and early spring."],
    ],
  },
];

let createdSouth = 0;
for (const reg of SOUTH_REGIONS) {
  for (const [slug, cal, timing] of reg.crops) {
    if (!cropBy[slug]) continue;
    const dir = path.join(ROOT, "content/guides", slug);
    const file = path.join(dir, `${reg.region}-south.md`);
    if (fs.existsSync(file)) continue;
    const name = cropBy[slug].name.replace(/\s*\([^)]*\)/g, "");
    const regionLabel = reg.region === "mediterranean" ? "Mediterranean" : reg.region.replace(/-/g, " ");
    const data = {
      crop: slug,
      region: reg.region,
      title: `${name} in ${regionLabel} climates`,
      koppen: reg.koppen,
      hemisphere: "south",
      reference_location: reg.ref,
      calendar: cal,
      sun: "full",
      water: "moderate",
      confidence: reg.sources.length >= 2 ? "high" : "medium",
      uncertainty: reg.uncertainty,
      sources: reg.sources,
      license: "CC-BY-SA-4.0",
      authors: ["OpenFarms contributors"],
      last_reviewed: TODAY,
    };
    const body = `## Summary\n\nNative southern-hemisphere growing guide for ${name.toLowerCase()} in ${regionLabel} climates, timed for spring planting from August–November and autumn cool-season crops from February–May.\n\n## Timing\n\n${timing}\n`;
    if (write) {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file, matter.stringify(body, data, { lineWidth: 110 }));
    }
    createdSouth++;
  }
}
console.log(`Southern Hemisphere: created ${createdSouth} native south guide(s).`);

// ---------------------------------------------------------------------------
// 3. Complete remaining soil, watering_note, spacing, annual depth/days, problems, tools
// ---------------------------------------------------------------------------
const EXTRA_META = {
  // Fruit trees & woody perennials (no seed depth or annual days_to_maturity)
  apple: { spacing: { in_row_cm: [250, 450], between_rows_cm: [350, 500] }, soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Deep, fertile, moisture-retentive but free-draining loam; avoid frost pockets." }, waterNote: "Water young trees thoroughly in dry spells during their first 2–3 years and during fruit swell." },
  apricot: { spacing: { in_row_cm: [350, 450], between_rows_cm: [400, 500] }, soil: { drainage: "free-draining", ph: [6.5, 7.5], notes: "Deep, well-drained, fertile soil in a warm, sheltered spot." }, waterNote: "Water evenly during fruit development; avoid waterlogging." },
  "bay-laurel": { spacing: { in_row_cm: [150, 250], between_rows_cm: [200, 300] }, soil: { drainage: "free-draining", ph: [6.0, 7.5], notes: "Well-drained, moderately fertile soil in a sheltered sunny position." }, waterNote: "Water regularly while establishing and in containers; drought-tolerant once established." },
  blackberry: { spacing: { in_row_cm: [250, 350], between_rows_cm: [200, 250] }, soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Fertile, well-drained soil enriched with organic matter." }, waterNote: "Water deeply during flowering and berry swelling; mulch annually." },
  blueberry: { spacing: { in_row_cm: [120, 150], between_rows_cm: [200, 250] }, soil: { drainage: "free-draining", ph: [4.5, 5.5], ericaceous: true, notes: "Acidic, ericaceous, free-draining soil rich in organic matter; grow in pots if soil is alkaline." }, waterNote: "Water with rainwater in dry spells; tap water raises pH over time." },
  "black-currant": { spacing: { in_row_cm: [150, 180], between_rows_cm: [180, 220] }, soil: { drainage: "moisture-retentive", ph: [6.0, 6.8], notes: "Deep, fertile, moisture-retentive soil generously mulched with compost." }, waterNote: "Keep soil evenly moist during dry spring and summer spells as fruit swells." },
  cherry: { spacing: { in_row_cm: [300, 450], between_rows_cm: [400, 500] }, soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Deep, fertile, free-draining soil; cherries dislike waterlogged roots." }, waterNote: "Water steadily in dry periods while establishing and as fruit develops." },
  fig: { spacing: { in_row_cm: [300, 400], between_rows_cm: [350, 450] }, soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Well-drained soil in a warm, sunny spot; restricting roots improves fruiting in cool climates." }, waterNote: "Water regularly in summer, especially for container-grown trees; ease off as fruit ripens." },
  gooseberry: { spacing: { in_row_cm: [120, 150], between_rows_cm: [150, 180] }, soil: { drainage: "moisture-retentive", ph: [6.0, 6.8], notes: "Fertile, moisture-retentive, well-drained soil." }, waterNote: "Water evenly during dry spells while fruit swells to prevent skins from splitting." },
  grapes: { spacing: { in_row_cm: [150, 200], between_rows_cm: [200, 250] }, soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Deep, free-draining, moderately fertile soil on a warm, sunny slope or wall." }, waterNote: "Water young vines well; mature vines need deep watering only in prolonged drought." },
  "hardy-kiwifruit": { spacing: { in_row_cm: [300, 400], between_rows_cm: [350, 450] }, soil: { drainage: "free-draining", ph: [5.5, 6.5], notes: "Fertile, free-draining, slightly acidic soil on a strong pergola or trellis." }, waterNote: "Keep soil evenly moist through summer; vines wilt quickly in dry spells." },
  kiwifruit: { spacing: { in_row_cm: [350, 450], between_rows_cm: [400, 500] }, soil: { drainage: "free-draining", ph: [5.5, 6.5], notes: "Deep, fertile, free-draining soil in a warm, sheltered spot with sturdy supports." }, waterNote: "Water generously in summer during active shoot and fruit growth." },
  medlar: { spacing: { in_row_cm: [350, 450], between_rows_cm: [400, 500] }, soil: { drainage: "moisture-retentive", ph: [6.0, 7.0], notes: "Fertile, moisture-retentive, well-drained loam in sun or light shade." }, waterNote: "Water young trees during dry spells until established." },
  mulberry: { spacing: { in_row_cm: [450, 600], between_rows_cm: [500, 650] }, soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Deep, fertile, well-drained soil in a warm, sunny position." }, waterNote: "Water young trees in dry weather; established trees are drought-tolerant." },
  nectarine: { spacing: { in_row_cm: [350, 450], between_rows_cm: [400, 500] }, soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Deep, fertile, free-draining soil in a warm, sunny, frost-free site." }, waterNote: "Water evenly while fruit is swelling; mulch to conserve moisture." },
  pear: { spacing: { in_row_cm: [250, 400], between_rows_cm: [350, 450] }, soil: { drainage: "moisture-retentive", ph: [6.0, 7.0], notes: "Deep, fertile, moisture-retentive loam in a sunny, sheltered position." }, waterNote: "Water thoroughly during dry periods in the first few years and while fruit swells." },
  plum: { spacing: { in_row_cm: [300, 450], between_rows_cm: [400, 500] }, soil: { drainage: "moisture-retentive", ph: [6.0, 7.0], notes: "Deep, fertile, moisture-retentive, well-drained soil." }, waterNote: "Water young trees and heavy-cropping trees during dry summer spells." },
  quince: { spacing: { in_row_cm: [350, 450], between_rows_cm: [400, 500] }, soil: { drainage: "moisture-retentive", ph: [6.0, 7.0], notes: "Deep, fertile, moisture-retentive soil in full sun." }, waterNote: "Keep soil evenly moist in dry summers so fruit does not drop early." },
  raspberry: { spacing: { in_row_cm: [40, 50], between_rows_cm: [180, 200] }, soil: { drainage: "free-draining", ph: [5.5, 6.5], notes: "Fertile, slightly acidic, moisture-retentive but free-draining soil." }, waterNote: "Water deeply during flowering and fruiting; avoid waterlogged winter ground." },
  "red-currant": { spacing: { in_row_cm: [120, 150], between_rows_cm: [150, 180] }, soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Fertile, well-drained soil enriched with compost." }, waterNote: "Water in dry spells as berries swell; mulch in spring." },
  "sour-cherry": { spacing: { in_row_cm: [300, 400], between_rows_cm: [350, 450] }, soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Fertile, free-draining soil; tolerates cooler, shadier walls than sweet cherries." }, waterNote: "Water during dry summer spells while establishing and fruiting." },
  "white-currant": { spacing: { in_row_cm: [120, 150], between_rows_cm: [150, 180] }, soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Fertile, well-drained soil enriched with compost." }, waterNote: "Water evenly during dry spells while fruit swells." },
  // Herbs & remaining vegetables
  "bell-pepper": { depth: [0.5, 1], days: [65, 85], spacing: { in_row_cm: [45, 50], between_rows_cm: [60, 75] }, soil: { drainage: "free-draining", ph: [6.0, 6.8], notes: "Warm, fertile, well-drained soil with compost." }, waterNote: "Water consistently at the base to prevent blossom-end rot." },
  celeriac: { depth: [0.3, 0.5], days: [100, 120], spacing: { in_row_cm: [30, 35], between_rows_cm: [40, 45] }, soil: { drainage: "moisture-retentive", ph: [6.0, 7.0], notes: "Deep, rich, moisture-retentive soil amended heavily with compost." }, waterNote: "Never let roots dry out; steady watering is essential for large swollen roots." },
  chervil: { depth: [0.5, 1], days: [40, 60], spacing: { in_row_cm: [15, 20], between_rows_cm: [25, 30] }, soil: { drainage: "moisture-retentive", ph: [6.0, 7.0], notes: "Light, moist, fertile soil in partial shade." }, waterNote: "Keep soil cool and moist to delay bolting." },
  chicory: { depth: [1, 1.5], days: [65, 90], spacing: { in_row_cm: [25, 30], between_rows_cm: [35, 45] }, soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Fertile, well-drained soil." }, waterNote: "Water evenly during dry spells to reduce bitterness." },
  chives: { depth: [0.5, 1], days: [60, 80], spacing: { in_row_cm: [15, 20], between_rows_cm: [25, 30] }, soil: { drainage: "moisture-retentive", ph: [6.0, 7.0], notes: "Fertile, moisture-retentive, well-drained soil." }, waterNote: "Water regularly in dry weather to keep leaves tender." },
  coriander: { depth: [1, 1.5], days: [45, 65], spacing: { in_row_cm: [15, 20], between_rows_cm: [25, 30] }, soil: { drainage: "free-draining", ph: [6.2, 6.8], notes: "Light, fertile, well-drained soil; direct-sow to avoid taproot check." }, waterNote: "Keep evenly moist to slow bolting in warm weather." },
  dill: { depth: [0.5, 1], days: [45, 65], spacing: { in_row_cm: [20, 25], between_rows_cm: [30, 40] }, soil: { drainage: "free-draining", ph: [5.8, 6.8], notes: "Light, fertile, well-drained soil in full sun." }, waterNote: "Water regularly while establishing; avoid waterlogging." },
  "fava-bean": { depth: [4, 5], days: [80, 100], spacing: { in_row_cm: [20, 25], between_rows_cm: [45, 60] }, soil: { drainage: "moisture-retentive", ph: [6.0, 7.5], notes: "Firm, fertile, moisture-retentive soil." }, waterNote: "Water well once flowers appear and pods begin to swell." },
  fennel: { depth: [1, 1.5], days: [70, 90], spacing: { in_row_cm: [25, 30], between_rows_cm: [45, 50] }, soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Rich, moisture-retentive, well-drained soil in full sun." }, waterNote: "Water consistently as bulbs swell; drought checks trigger bolting." },
  "german-chamomile": { depth: [0.2, 0.5], days: [60, 75], spacing: { in_row_cm: [15, 25], between_rows_cm: [30, 40] }, soil: { drainage: "free-draining", ph: [5.8, 7.5], notes: "Light, well-drained soil; tolerates modest fertility." }, waterNote: "Keep seedbed moist until germination; established plants need only light watering." },
  "lemon-balm": { depth: [0.3, 0.5], days: [65, 80], spacing: { in_row_cm: [30, 45], between_rows_cm: [45, 60] }, soil: { drainage: "free-draining", ph: [6.0, 7.5], notes: "Well-drained, moderately fertile soil in sun or light shade." }, waterNote: "Water during dry summer spells to keep foliage lush." },
  lemongrass: { depth: [1, 2], days: [90, 120], spacing: { in_row_cm: [45, 60], between_rows_cm: [60, 90] }, soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Rich, warm, free-draining loam." }, waterNote: "Water regularly in warm weather; reduce watering if overwintering indoors." },
  lovage: { depth: [0.5, 1], days: [80, 100], spacing: { in_row_cm: [60, 90], between_rows_cm: [90, 120] }, soil: { drainage: "moisture-retentive", ph: [6.0, 7.0], notes: "Deep, rich, moisture-retentive soil." }, waterNote: "Keep soil evenly moist in dry summers." },
  marjoram: { depth: [0.2, 0.5], days: [60, 75], spacing: { in_row_cm: [20, 25], between_rows_cm: [30, 35] }, soil: { drainage: "free-draining", ph: [6.5, 7.5], notes: "Light, gritty, well-drained soil in full sun." }, waterNote: "Water lightly while establishing; avoid wet soil around stems." },
  mint: { depth: [0.3, 0.5], days: [60, 75], spacing: { in_row_cm: [30, 45], between_rows_cm: [45, 60] }, soil: { drainage: "moisture-retentive", ph: [6.0, 7.0], notes: "Fertile, moisture-retentive soil; grow in containers to contain spreading runners." }, waterNote: "Keep soil evenly moist, especially in pots." },
  oregano: { depth: [0.2, 0.5], days: [70, 90], spacing: { in_row_cm: [25, 30], between_rows_cm: [35, 45] }, soil: { drainage: "free-draining", ph: [6.5, 7.5], notes: "Free-draining, light, moderately fertile soil in full sun." }, waterNote: "Drought-tolerant once established; water sparingly." },
  radicchio: { depth: [0.5, 1], days: [65, 85], spacing: { in_row_cm: [25, 30], between_rows_cm: [35, 45] }, soil: { drainage: "free-draining", ph: [6.0, 7.0], notes: "Fertile, well-drained soil." }, waterNote: "Keep moisture steady for crisp, less bitter heads." },
  rosemary: { depth: [0.3, 0.5], days: [90, 120], spacing: { in_row_cm: [60, 90], between_rows_cm: [90, 120] }, soil: { drainage: "free-draining", ph: [6.0, 7.5], notes: "Gritty, very free-draining soil in full sun; dislikes wet winter roots." }, waterNote: "Water while establishing; very drought-tolerant once mature." },
  "runner-bean": { depth: [4, 5], days: [65, 80], spacing: { in_row_cm: [15, 25], between_rows_cm: [60, 90] }, soil: { drainage: "moisture-retentive", ph: [6.0, 7.0], notes: "Deep, rich, moisture-retentive soil with sturdy 2 m canes or trellis." }, waterNote: "Water heavily once flower buds appear and throughout pod set." },
  sage: { depth: [0.3, 0.5], days: [75, 90], spacing: { in_row_cm: [45, 60], between_rows_cm: [60, 75] }, soil: { drainage: "free-draining", ph: [6.0, 7.5], notes: "Light, free-draining, alkaline-to-neutral soil in full sun." }, waterNote: "Water lightly while establishing; avoid soggy soil." },
  sorrel: { depth: [0.5, 1], days: [55, 70], spacing: { in_row_cm: [25, 30], between_rows_cm: [35, 45] }, soil: { drainage: "moisture-retentive", ph: [5.5, 6.8], notes: "Fertile, moisture-retentive soil in sun or part shade." }, waterNote: "Water regularly in dry spells to encourage fresh leaves and delay flowering." },
  tarragon: { depth: [0.3, 0.5], days: [60, 80], spacing: { in_row_cm: [35, 45], between_rows_cm: [45, 60] }, soil: { drainage: "free-draining", ph: [6.0, 7.5], notes: "Light, warm, very well-drained soil; French tarragon is propagated by division." }, waterNote: "Water moderately in summer; keep dry in winter." },
  thyme: { depth: [0.2, 0.3], days: [70, 90], spacing: { in_row_cm: [25, 30], between_rows_cm: [30, 40] }, soil: { drainage: "free-draining", ph: [6.5, 7.5], notes: "Gritty, free-draining, modestly fertile soil in full sun." }, waterNote: "Drought-tolerant once established; avoid wet winter soil." },
  // Spacing for the 15 annual crops that lacked spacing on their crop record
  "bush-bean": { spacing: { in_row_cm: [10, 15], between_rows_cm: [45, 60] } },
  "chinese-cabbage": { spacing: { in_row_cm: [30, 35], between_rows_cm: [45, 60] } },
  cucumber: { spacing: { in_row_cm: [30, 45], between_rows_cm: [90, 150] } },
  garlic: { spacing: { in_row_cm: [10, 15], between_rows_cm: [25, 30] } },
  kale: { spacing: { in_row_cm: [40, 50], between_rows_cm: [50, 60] } },
  "lima-bean": { spacing: { in_row_cm: [15, 20], between_rows_cm: [60, 75] } },
  potato: { spacing: { in_row_cm: [30, 40], between_rows_cm: [60, 75] } },
  pumpkin: { spacing: { in_row_cm: [90, 120], between_rows_cm: [150, 200] } },
  squash: { spacing: { in_row_cm: [75, 100], between_rows_cm: [120, 180] } },
  strawberry: { spacing: { in_row_cm: [30, 40], between_rows_cm: [60, 75] } },
  swede: { spacing: { in_row_cm: [20, 25], between_rows_cm: [40, 45] } },
  tomato: { spacing: { in_row_cm: [45, 60], between_rows_cm: [90, 120] } },
  watermelon: { spacing: { in_row_cm: [90, 120], between_rows_cm: [180, 240] } },
  beet: { spacing: { in_row_cm: [8, 10], between_rows_cm: [30, 40] } },
  broccoli: { spacing: { in_row_cm: [45, 50], between_rows_cm: [60, 75] } },
  cabbage: { spacing: { in_row_cm: [45, 60], between_rows_cm: [60, 75] } },
  carrot: { spacing: { in_row_cm: [5, 8], between_rows_cm: [25, 35] } },
  cauliflower: { spacing: { in_row_cm: [45, 60], between_rows_cm: [60, 75] } },
  corn: { spacing: { in_row_cm: [25, 35], between_rows_cm: [60, 75] } },
  lettuce: { spacing: { in_row_cm: [20, 30], between_rows_cm: [30, 40] } },
  onion: { spacing: { in_row_cm: [10, 15], between_rows_cm: [25, 35] } },
  pea: { spacing: { in_row_cm: [5, 8], between_rows_cm: [45, 60] } },
  spinach: { spacing: { in_row_cm: [8, 12], between_rows_cm: [30, 35] } },
  "sweet-potato": { spacing: { in_row_cm: [30, 40], between_rows_cm: [90, 110] } },
  "swiss-chard": { spacing: { in_row_cm: [20, 30], between_rows_cm: [40, 50] } },
  zucchini: { spacing: { in_row_cm: [60, 90], between_rows_cm: [90, 120] } },
};

// Reload all problems (including the 7 we just wrote) and link them to every guide
const allProblems = loadProblems();
const problemsByCrop = {};
for (const p of allProblems) {
  for (const c of p.data.affects || []) (problemsByCrop[c] ||= []).push(p.data.slug);
}

const ROOT_HARVEST = new Set(["potato", "sweet-potato", "carrot", "parsnip", "beet", "swede", "turnip", "jerusalem-artichoke"]);
function deriveTools(crop, cal) {
  const set = new Set();
  if (cal?.sow_indoors?.length) set.add("seed-trays");
  if (cal?.sow_direct?.length) { set.add("garden-line"); set.add("dibber"); }
  if (cal?.plant?.length) set.add("trowel");
  if (cal?.prune?.length) set.add("pruning-shears");
  if (cal?.harvest?.length) set.add(ROOT_HARVEST.has(crop) ? "garden-fork" : "harvest-knife");
  return [...set].filter((t) => toolSlugs.has(t));
}

const stats = { updated: 0, soil: 0, waterNote: 0, spacing: 0, depth: 0, days: 0, problems: 0, tools: 0 };
for (const g of loadGuides()) {
  const full = path.join(ROOT, g.file);
  const parsed = matter(fs.readFileSync(full, "utf8"));
  const d = { ...parsed.data };
  let body = parsed.content;
  let changed = false;

  const m = EXTRA_META[d.crop];
  if (m) {
    if (!d.soil && m.soil) { d.soil = { ...m.soil }; stats.soil++; changed = true; }
    if (!d.watering_note && m.waterNote) { d.watering_note = m.waterNote; stats.waterNote++; changed = true; }
    if (!d.spacing && m.spacing) { d.spacing = { ...m.spacing }; stats.spacing++; changed = true; }
    if (!d.sowing_depth_cm && m.depth) { d.sowing_depth_cm = m.depth; stats.depth++; changed = true; }
    if (!d.days_to_maturity && m.days) { d.days_to_maturity = m.days; stats.days++; changed = true; }
  }

  // Merge all matching problems for this crop
  const wantProblems = problemsByCrop[d.crop] || [];
  if (wantProblems.length) {
    const merged = [...new Set([...(d.problems || []), ...wantProblems])].sort();
    if (merged.length !== (d.problems || []).length) {
      d.problems = merged;
      stats.problems++;
      changed = true;
    }
  }

  if (!d.tools || !d.tools.length) {
    const t = deriveTools(d.crop, d.calendar);
    if (t.length) { d.tools = t; stats.tools++; changed = true; }
  }

  if (changed) {
    stats.updated++;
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

console.log("Enrichment pass:", stats);
