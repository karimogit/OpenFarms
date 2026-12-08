// Regressions from the code review: city picks must keep a climate class,
// reminder rows must use icons, and a missing hardiness bound must not compare as zone 0.
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./content.js";

const store = new Map();
const ls = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(String(k), String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};
const listeners = {};
const rootAttrs = {};
const doc = {
  documentElement: {
    getAttribute: (k) => rootAttrs[k] ?? null,
    setAttribute: (k, v) => { rootAttrs[k] = String(v); },
    removeAttribute: (k) => { delete rootAttrs[k]; },
  },
  getElementById: (id) => {
    if (id === "of-index") return { textContent: JSON.stringify({ regions: [{ slug: "temperate-oceanic", name: "Temperate oceanic", koppen: ["Cfb"], color: "#64ff50", similar: [] }], guides: [], varieties: [] }) };
    if (id === "of-koppen") return { textContent: JSON.stringify({ classes: [] }) };
    if (id === "save-status") return { hidden: true, textContent: "", classList: { add() {}, remove() {} } };
    return null;
  },
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener: (t, fn) => { (listeners[t] ||= []).push(fn); },
  dispatchEvent: (e) => { for (const fn of listeners[e.type] || []) fn(e); return true; },
  createElement: () => ({ click() {}, setAttribute() {}, append() {} }),
  body: { append() {}, classList: { toggle() {} } },
};
globalThis.addEventListener = (t, fn) => { (listeners[t] ||= []).push(fn); };
globalThis.dispatchEvent = (e) => { for (const fn of listeners[e.type] || []) fn(e); return true; };
globalThis.window = globalThis;
globalThis.document = doc;
globalThis.localStorage = ls;
globalThis.sessionStorage = { clear() {}, getItem() { return null; }, setItem() {}, removeItem() {} };
globalThis.Event = class Event { constructor(type) { this.type = type; } };
globalThis.CustomEvent = class CustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.fetch = async () => ({ ok: false, json: async () => ({}) });

const { completeLocation, zoneIndex, matchGuides, profileCSV, thumbHTML, pageHref, getTheme, setTheme, setUnits, getUnits, dayLengthHours, photoperiodInfo, computeFrostWindow, frostLine } = await import("../site/assets/js/common.js");
const { flagImg } = await import("../site/assets/js/icons.js");
const { default: buildDb } = await import("../site/_data/db.js");

let failed = 0;
function ok(cond, msg) { if (!cond) { failed++; console.error("FAIL:", msg); } else console.log("ok:", msg); }

const city = completeLocation(
  { lat: 52.37403, lon: 4.88969, label: "Amsterdam, The Netherlands", country: "NL" },
  { symbol: "Cfb", region: { slug: "temperate-oceanic" } },
);
ok(city.lat === 52.374 && city.lon === 4.8897, `coordinates are rounded to 4 decimals (got ${city.lat}, ${city.lon})`);
ok(city.symbol === "Cfb" && city.region === "temperate-oceanic" && city.country === "NL",
  "a place-page pick keeps the Köppen class and climate region");
ok(city.label.startsWith("Amsterdam"), "label is kept");

const kept = completeLocation(
  { lat: 1.2, lon: 3.4, label: "X", symbol: "Cfb", region: "temperate-oceanic", country: "NL" },
  null,
);
ok(kept.symbol === "Cfb" && kept.region === "temperate-oceanic", "a failed lookup does not wipe a known climate");

ok(zoneIndex("7b") != null && zoneIndex("8a") === zoneIndex("7b") + 1, "half-zones stay in order");
ok(zoneIndex("b") == null && zoneIndex("") == null && zoneIndex("undefinedb") == null,
  "a missing hardiness bound is not a zone index");

// Explicit-crop rotation groups (roots, flexible) must attach to their crops in db.js.
const db = buildDb();
ok(db.cropBy.carrot?.rotationGroup?.slug === "roots", "carrot gets the roots rotation group from rotation.yaml");
ok(db.cropBy.cucumber?.rotationGroup?.slug === "flexible", "cucumber gets the flexible rotation group from rotation.yaml");
ok((db.cropBy.carrot?.rotationRules || []).length > 0, "carrot inherits rotation rules for the roots group");

// flagImg validates codes and escapes title attributes.
ok(flagImg('nl" onerror="alert(1)', "/", "NL") === "", "flagImg rejects invalid country codes");
ok(flagImg("nl", "/", 'A "quote" & <tag>').includes('title="A &quot;quote&quot; &amp; &lt;tag&gt;"'), "flagImg escapes title attribute");

// profileCSV neutralizes spreadsheet formula prefixes.
globalThis.location = { origin: "https://example.test" };
const csv = profileCSV({
  version: 1,
  location: null,
  favourites: { crops: [], varieties: [], guides: [], tools: [] },
  growing: [{ id: "x1", crop: "tomato", variety: null, sown: "", planted: "", bed: "=SUM(A1)", quantity: "+1", status: "planned", notes: "@cmd" }],
});
ok(csv.includes("\"'=SUM(A1)\"") && csv.includes("\"'+1\"") && csv.includes("\"'@cmd\""), "profileCSV neutralizes formula prefixes");

// ZIM image resolution and dynamic pageHref helpers.
ok(thumbHTML({ src: "assets/zim-img/abc.jpg", w: 250, h: 250 }).includes('src="/assets/zim-img/abc.jpg"'),
  "thumbHTML prefixes ZIM-relative image paths with BASE");
ok(thumbHTML({ src: "https://example.test/a.jpg", w: 250, h: 250 }).includes('src="https://example.test/a.jpg"'),
  "thumbHTML keeps external HTTPS image URLs unchanged");
ok(pageHref("regions/mediterranean/") === "/regions/mediterranean/",
  "pageHref preserves clean directory URLs outside ZIM mode");

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const common = read("site/assets/js/common.js");
const pick = common.slice(common.indexOf("async function pick"), common.indexOf("input.addEventListener(\"input\""));
ok(pick.includes("lookup(") && pick.includes("completeLocation("), "header place picks look up climate before saving");
ok(!/setLocation\(\{\s*lat:/.test(pick), "header place picks do not save a coordinate-only location");
ok(common.includes("icon(x.icon)") && !common.includes(">${x.icon}<"), "reminder rows render an icon, not the icon name");
ok(common.includes("z == null || lo == null || hi == null"), "hardiness warning skips the comparison when a bound is missing");
ok(!common.includes("function renderHere"), "unused renderHere dead code removed");
ok(common.includes("!g.variety") && typeof matchGuides === "function", "matchGuides skips variety-specific guides");
ok(common.includes('data-lat="${esc(it.lat)}"'), "Nominatim coordinates are escaped in header search attributes");

const base = read("site/_includes/base.njk");
ok(base.includes('u.indexOf("/places/") == 0'), "place pages count as the Region section in the header");
ok(read("site/_includes/guide-tile.njk").includes('data-fav="guide:{{ g.favId }}"'), "guide cards favourite the guide's own id");
const home = read("site/assets/js/home.js");
ok(home.includes("if (!kg?.region)"), "home map does not assume every land class has a region");
ok(home.includes("Number.isFinite(latN)") && home.includes("chooseSeq"), "home map validates coordinates and guards async choose()");
ok(read("site/assets/js/profile.js").includes("regionOf(loc.symbol)"), "profile uses the Köppen class when the stored region slug is missing");
ok(!read("site/assets/js/country-map.js").includes("esc(card.dataset.hzMin)"), "country-map does not double-escape textContent");
const guideTpl = read("site/guide.njk");
ok(!guideTpl.includes("{{ g.hemisphere }}ern hemisphere{% if"), "guide.njk does not render 'anyern hemisphere'");
ok(guideTpl.includes("{% if g.variety %}/{{ g.variety }}{% endif %}"), "guide.njk includes variety in data-grow");
const buildZim = read("scripts/build_zim.mjs");
ok(buildZim.includes("assets/of-index.js") && buildZim.includes("of-catalog") && buildZim.includes('"-X"'),
  "build_zim.mjs rewrites of-index.js and #of-catalog images and checks external dependencies");
ok(read("eleventy.config.js").includes("window.OPENFARM_ZIM = true;"), "eleventy.config.js sets window.OPENFARM_ZIM in ZIM builds");
ok(Array.isArray(db.searchIndex) && db.searchIndex.length > 1000, `db.searchIndex covers the full catalog (${db.searchIndex?.length} items)`);
ok(read("site/search.njk").includes("offline-search.js"), "search.njk renders interactive offline search in ZIM mode");

// Region searchIndex entries must index example cities as words, not spread character-by-character.
const tropRegion = db.searchIndex.find((x) => x.k === "region" && x.u === "/regions/tropical-rainforest/");
ok(tropRegion && tropRegion.x.includes("Singapore") && !tropRegion.x.includes("S i n g a p o r e"),
  "region searchIndex keeps example city names intact");

// Guides inherit crop-level problems (e.g. new non-chemical pest pages) without duplicating slugs.
const cabGuide = db.guides.find((g) => g.crop === "cabbage" && g.region === "temperate-oceanic");
const oniGuide = db.guides.find((g) => g.crop === "onion" && g.region === "temperate-oceanic");
const appGuide = db.guides.find((g) => g.crop === "apple" && g.region === "temperate-oceanic");
ok(cabGuide?.problemList.some((p) => p.slug === "flea-beetles"), "cabbage guide inherits flea-beetles from crop problems");
ok(oniGuide?.problemList.some((p) => p.slug === "onion-fly"), "onion guide inherits onion-fly from crop problems");
ok(appGuide?.problemList.some((g) => g.slug === "codling-moth"), "apple guide inherits codling-moth from crop problems");
ok(db.problems.every((p) => typeof p.prevention === "string" && p.prevention.trim().length > 10),
  `all ${db.problems.length} problems include a concise non-chemical prevention summary`);
ok(db.cropBy.endive?.rotationGroup?.slug === "flexible" && db.cropBy.watermelon?.rotationGroup?.slug === "flexible",
  "cucurbit melons and chicory/endive salads inherit the flexible RHS rotation group");
ok(base.includes('"/problems/"'), "base layout links to /problems/ in navigation and footer");

// Theme defaults to light and toggles cleanly via setTheme without clobbering units.
ok(getTheme() === "light" && doc.documentElement.getAttribute("data-theme") === null,
  "theme defaults to light (white background) with no data-theme attribute");
setUnits("imperial");
setTheme("dark");
ok(getTheme() === "dark" && doc.documentElement.getAttribute("data-theme") === "dark" && getUnits() === "imperial",
  "setTheme('dark') enables dark theme while preserving saved units");
setTheme("light");
ok(getTheme() === "light" && doc.documentElement.getAttribute("data-theme") === null && getUnits() === "imperial",
  "setTheme('light') restores default light theme");
ok((base.match(/data-theme-toggle/g) || []).length >= 2, "base.njk exposes theme toggle in header and footer");
setUnits("metric");

// All 15 climate regions have primary sourced guides (including subpolar-oceanic Cfc), and staple crops are curated.
ok(db.stats.regionsWithGuides === 15 && db.regionBy["subpolar-oceanic"]?.guides.some((x) => x.primary),
  `all 15 climate regions have primary sourced guides (subpolar-oceanic has ${db.regionBy["subpolar-oceanic"]?.guides.filter((x) => x.primary).length})`);
ok(db.stats.curated >= 100 && ["onion", "pea", "basil", "parsley", "carrot", "lettuce", "cabbage", "broccoli"].every((s) => db.cropBy[s]?.origin === "curated"),
  `core staple crops promoted to origin: curated (${db.stats.curated} curated total)`);
ok(!read("README.md").includes("## Roadmap") && !read("site/contribute.njk").includes('id="roadmap"'),
  "Roadmap section removed from README.md and About page");

// Offline day-length / photoperiod hints & median 1991–2020 frost window calculations.
const amsPhoto = photoperiodInfo(52.374, new Date("2026-06-21T12:00:00Z"));
const eqPhoto = photoperiodInfo(0.0, new Date("2026-06-21T12:00:00Z"));
const sydPhoto = photoperiodInfo(-33.868, new Date("2026-12-21T12:00:00Z"));
ok(amsPhoto.summerH > 16.5 && amsPhoto.winterH < 8.1 && amsPhoto.band === "long-day summer",
  `Amsterdam photoperiod is long-day summer (${amsPhoto.summerH.toFixed(1)}h / ${amsPhoto.winterH.toFixed(1)}h)`);
ok(Math.abs(eqPhoto.summerH - 12.1) < 0.25 && eqPhoto.band === "short-day year-round",
  `Equatorial photoperiod is short-day year-round (${eqPhoto.summerH.toFixed(2)}h)`);
ok(sydPhoto.todayH > 14.2 && dayLengthHours(-33.868, 355) > dayLengthHours(-33.868, 172),
  "Southern Hemisphere summer peak occurs in December");
ok(db.placeBySlug["amsterdam-nl"]?.daylight?.band === "long-day summer",
  "standing city pages precompute daylight bounds and photoperiod band");

const mkSeries = (startYear, years, fn) => {
  const times = [], mins = [];
  for (let y = startYear; y < startYear + years; y++) {
    for (let d = 0; d < 365; d++) {
      const dt = new Date(Date.UTC(y, 0, 1 + d));
      const iso = dt.toISOString().slice(0, 10);
      times.push(iso);
      mins.push(fn(dt.getUTCMonth() + 1, dt.getUTCDate()));
    }
  }
  return { times, mins };
};
const nh = mkSeries(2000, 20, (m, d) => ((m < 4 || (m === 4 && d <= 15) || m > 10 || (m === 10 && d >= 20)) ? -2 : 8));
const nhFrost = computeFrostWindow(nh.times, nh.mins, 52.37);
ok(nhFrost?.kind === "window" && nhFrost.last === "Apr 15" && nhFrost.first === "Oct 20" && nhFrost.frostFreeDays > 180,
  `Northern Hemisphere frost window extracted (${nhFrost?.last} .. ${nhFrost?.first}, ${nhFrost?.frostFreeDays}d)`);
ok(frostLine({ frost: nhFrost }).includes("last ~Apr 15") && frostLine({ frost: nhFrost }).includes("first ~Oct 20"),
  "frostLine formats spring and autumn median frost dates");

const sh = mkSeries(2000, 22, (m, d) => ((m >= 6 && m <= 8 && !(m === 8 && d > 25)) ? -1.5 : 9));
const shFrost = computeFrostWindow(sh.times, sh.mins, -43.53);
ok(shFrost?.kind === "window" && shFrost.last === "Aug 25" && shFrost.first === "Jun 1" && shFrost.frostFreeDays > 270,
  `Southern Hemisphere frost window crosses Jan cleanly (${shFrost?.last} .. ${shFrost?.first}, ${shFrost?.frostFreeDays}d)`);

const trop = mkSeries(2000, 20, () => 22);
ok(computeFrostWindow(trop.times, trop.mins, 1.35)?.kind === "rare",
  "frost-free tropical series classifies as kind: rare");

if (failed) { console.error(`\n${failed} review-fix test(s) failed.`); process.exit(1); }
console.log("✓ review-fix tests passed");
