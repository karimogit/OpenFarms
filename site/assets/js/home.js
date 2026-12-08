// Home page: the "your details" panel (location search, map, climate region) and the guide cards.
import { BASE, IS_ZIM, pageHref, INDEX, $, esc, lookup, matchGuides, addGuideUrl, setLocation, getLocation, swatch, thumbHTML, MONTHS, hardinessZone, hardinessLine, daylightLine, loadPlaces, searchPlaces, placeLabel, resolvePlace, locationSearch, locationHref, nearestPlace, nearestPlacePage, guideHref } from "./common.js";
import { flagImg } from "./icons.js";
import { attachClimateOverlay } from "./climate-overlay.js";
import { CITY_ZOOM } from "./map-view.js";

if (L?.Icon?.Default) {
  L.Icon.Default.mergeOptions({ imagePath: BASE + "assets/vendor/leaflet/images/" });
}
const map = L.map("map", { worldCopyJump: true, zoomControl: true }).setView([30, 10], 1);
if (!IS_ZIM) {
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 12, attribution: "© OpenStreetMap contributors" }).addTo(map);
}
// Climate overlay is off by default on the web, and on by default in the offline ZIM archive.
const overlay = attachClimateOverlay(map, BASE + "assets/koppen-mercator.png", { opacity: IS_ZIM ? 0.9 : 0.6, attribution: "Köppen-Geiger: Beck et al. 2018 (CC BY 4.0)" });
let marker = null;
let lastView = null;
let chooseSeq = 0;
const mobile = () => matchMedia("(max-width: 860px)").matches;
const panel = document.getElementById("details-panel");
function refitHomeMap() {
  map.invalidateSize();
  if (lastView) map.setView(lastView.center, lastView.zoom);
}
if (panel) panel.addEventListener("toggle", () => { if (panel.open) setTimeout(refitHomeMap, 50); });
window.addEventListener("resize", refitHomeMap);


async function countryOf(lat, lon) {
  if (IS_ZIM) return null;
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=3&lat=${lat}&lon=${lon}`);
    return (await r.json()).address?.country_code?.toUpperCase() || null;
  } catch { return null; }
}

// "Mar–May, Sep" from [3,4,5,9]
function monthRanges(ms = []) {
  const s = [...new Set(ms)].sort((a, b) => a - b), out = [];
  for (let i = 0; i < s.length; i++) {
    let j = i; while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    out.push(j > i ? `${MONTHS[s[i] - 1]}–${MONTHS[s[j] - 1]}` : MONTHS[s[i] - 1]); i = j;
  }
  return out.join(", ");
}

function card({ g, kind, via, calendar, shifted }, region) {
  const href = guideHref(g);
  const sow = [...(calendar.sow_indoors || []), ...(calendar.sow_direct || []), ...(calendar.plant || [])];
  const when = [sow.length ? `Sow/plant ${monthRanges(sow)}` : "", calendar.harvest ? `Harvest ${monthRanges(calendar.harvest)}` : ""].filter(Boolean).join(" · ");
  const flag = kind === "similar" ? `<span class="note-flag">nearest region: ${esc(via.name.toLowerCase())}</span>`
    : shifted ? `<span class="note-flag">months shifted +6 – unverified</span>` : "";
  return `<li><a href="${href}">${thumbHTML(g.img)}
      <strong class="name">${esc(g.name)}</strong><em class="sci1">${g.sci ? esc(g.sci) : "&nbsp;"}</em>
      <span class="gtitle">${esc(when)}</span>
      <span class="badges">${flag}</span></a>
    <button class="fav card-fav" type="button" data-fav="guide:${g.favId || (g.variety ? `${g.crop}/${g.variety}/${g.region}` : `${g.crop}/${g.region}`)}" aria-pressed="false" title="Add to favourites">♡</button></li>`;
}

async function choose(lat, lon, label, country, placeSlug) {
  const latN = Number(lat), lonN = Number(lon);
  if (!Number.isFinite(latN) || !Number.isFinite(lonN) || Math.abs(latN) > 90 || Math.abs(lonN) > 180) return;
  const seq = ++chooseSeq;
  lat = +latN.toFixed(4); lon = +lonN.toFixed(4);
  $("#lat").value = lat; $("#lon").value = lon;
  if (marker) marker.setLatLng([lat, lon]); else marker = L.marker([lat, lon]).addTo(map);
  // Always zoom to a city-scale view. Math.max(getZoom(), 5) left the map at
  // zoom 5 (western Europe) when starting from the default world view, and
  // never zoomed in when a named city was chosen.
  lastView = { center: [lat, lon], zoom: CITY_ZOOM };
  map.invalidateSize();
  map.setView([lat, lon], CITY_ZOOM);
  await loadPlaces();
  if (seq !== chooseSeq) return;
  const nearby = placeSlug ? null : nearestPlace(lat, lon);
  const slug = placeSlug || (nearby?.near ? nearby.place.slug : "");
  if (!label && nearby?.near) label = placeLabel(nearby.place);
  if (!country && nearby?.near && nearby.place.cc) country = nearby.place.cc;
  try { history.replaceState(null, "", locationSearch(lat, lon, slug || undefined)); } catch {}
  const kg = await lookup(lat, lon);
  if (seq !== chooseSeq) return;
  if ($("#climate")) $("#climate").hidden = false;
  if (!kg?.region) {
    marker.unbindTooltip();
    const box = $("#climate-box");
    if (box) {
      box.hidden = false;
      box.innerHTML = !kg
        ? `<p>No land climate found near ${lat}, ${lon}. Try a point on land.</p>`
        : `<p>Köppen ${esc(kg.symbol)} near ${lat}, ${lon} is not mapped to a climate region yet.</p>`;
    }
    const list = $("#match-list");
    if (list) list.innerHTML = "";
    return;
  }
  const region = kg.region;
  marker.bindTooltip(`${swatch(region)} <strong>${esc(region.name)}</strong> <span class="kg">${kg.symbol}</span>`,
    { permanent: true, direction: "top", offset: [-14, -14], className: "region-tip" }).openTooltip();
  const place = (label || "").split(",")[0];

  const directPage = slug && INDEX.placePages?.[slug] ? pageHref(INDEX.placePages[slug]) : null;
  const nearPage = directPage ? null : await nearestPlacePage(lat, lon, kg.symbol);
  if (seq !== chooseSeq) return;
  const cityPageLine = directPage
    ? `<p class="small">Full city page &amp; calendar: <a href="${esc(directPage)}"><strong>${esc(place || slug)}</strong></a></p>`
    : nearPage
      ? `<p class="small">Nearest city page in your climate: <a href="${esc(nearPage.url)}"><strong>${esc(nearPage.place.name)}</strong></a> (${Math.round(nearPage.km)} km · same climate)</p>`
      : "";

  if ($("#climate-box")) $("#climate-box").hidden = false;
  $("#climate-box").innerHTML = `
    <p class="kg-big"><span class="swatch" style="background:${region.color}"></span>
      <a href="${pageHref(`regions/${region.slug}/`)}"><strong>${esc(region.name)}</strong></a></p>
    <p class="small">${place ? `${esc(place)} · ` : ""}Köppen <a class="kg" href="${pageHref("help/#koppen")}" title="Köppen ${kg.symbol}: ${esc(kg.name)}">${kg.symbol}</a> ${esc(kg.name)} – ${esc(kg.desc)}</p>
    ${cityPageLine}
    ${daylightLine(lat)}
    <div id="hz-box">${IS_ZIM ? "" : `<p class="small muted">Hardiness &amp; frost dates: working it out…</p>`}</div>
    <p class="hint">${lat}, ${lon}${nearby && !nearby.near ? ` · nearest listed city ${esc(nearby.place.name)} (${Math.round(nearby.km)} km)` : ""}${kg.nearest ? " · nearest land cell used" : ""}. 0.5° grid (~50 km) – mountains and coasts can differ.</p>`;
  if (!IS_ZIM) {
    hardinessZone(lat, lon).then((h) => { if (seq !== chooseSeq) return; const b = $("#hz-box"); if (b) b.innerHTML = h ? hardinessLine(h) : ""; })
      .catch(() => { if (seq !== chooseSeq) return; const b = $("#hz-box"); if (b) b.innerHTML = `<p class="small muted">Hardiness zone unavailable right now.</p>`; });
  }
  $("#details-summary").innerHTML = `<span>${esc(place || `${lat}, ${lon}`)} · ${swatch(region)}${esc(region.name)}</span><span class="chg">change</span>`;
  if (mobile()) $("#details-panel").open = false;

  const loc = { lat, lon, label: label || "", symbol: kg.symbol, region: region.slug, country: country || null };
  setLocation(loc);
  if (!country) countryOf(lat, lon).then((cc) => { if (seq === chooseSeq && cc) setLocation({ ...loc, country: cc }); });

  const list = matchGuides(kg.symbol, lat);
  const own = list.filter((m) => m.kind !== "similar"), near = list.filter((m) => m.kind === "similar");
  const curM = new Date().getMonth() + 1;
  const activePool = own.length ? own : near;
  const monthGroups = [
    ["sow_indoors", "Sow indoors"],
    ["sow_direct", "Sow outside"],
    ["plant", "Plant out"],
    ["prune", "Prune"],
    ["harvest", "Harvest"],
  ].map(([k, lbl]) => ({
    k, lbl,
    items: activePool.filter((m) => (m.calendar[k] || []).includes(curM)),
  })).filter((g) => g.items.length);

  let h = `<p class="small muted">For ${swatch(region)}<strong>${esc(region.name)}</strong>${place ? ` (${esc(place)})` : ""}.</p>`;
  if (monthGroups.length) {
    h += `<div class="this-month"><h3>What to do in ${MONTHS[curM - 1]}</h3><dl class="tm-list">` +
      monthGroups.map(({ k, lbl, items }) =>
        `<div><dt><i class="on ${k}"></i>${lbl}</dt><dd>${items.slice(0, 14).map((m) => `<a class="chip" href="${guideHref(m.g)}">${esc(m.g.name)}</a>`).join(" ")}${items.length > 14 ? ` <span class="small muted">+${items.length - 14} more</span>` : ""}</dd></div>`
      ).join("") + `</dl></div>`;
  }
  if (own.length) h += `<ul class="crop-grid guide-grid">${own.map((m) => card(m, region)).join("")}</ul>`;
  else h += `<p>No guides are written for the ${esc(region.name.toLowerCase())} region yet.</p>`;
  if (near.length) h += `<h3 class="group">From the nearest region – not written for yours</h3>
    <ul class="crop-grid guide-grid">${near.map((m) => card(m, region)).join("")}</ul>`;
  const vars = INDEX.varieties.filter((v) => v.regions.includes(region.slug));
  if (vars.length) h += `<h3 class="group">Varieties recommended for your region</h3><p>${vars.map((v) => `<a class="chip" href="${pageHref(`crops/${v.crop}/${v.slug}/`)}">${esc(v.name)} <small>${esc(v.cropName)}</small></a>`).join(" ")}</p>`;
  h += `<p class="small">Know a crop that grows well here? <a href="${pageHref(`regions/${region.slug}/#help`)}">Add a guide for ${esc(region.name.toLowerCase())}</a>.</p>`;
  $("#match-list").innerHTML = h;
  document.dispatchEvent(new CustomEvent("openfarm:profile"));
}

map.on("click", (e) => choose(e.latlng.lat, L.Util.wrapNum(e.latlng.lng, [-180, 180], true)));
$("#overlay").checked = IS_ZIM;
const overlayLabel = $("#overlay-label");
const setOverlayLabel = (on) => { if (overlayLabel) overlayLabel.textContent = on ? "Hide climate map" : "Show climate map"; };
if (IS_ZIM) overlay.addTo(map);
setOverlayLabel(IS_ZIM);
$("#overlay").addEventListener("change", (e) => {
  if (e.target.checked) overlay.addTo(map); else overlay.remove();
  setOverlayLabel(e.target.checked);
});
$("#coords").addEventListener("submit", (e) => { e.preventDefault(); choose($("#lat").value, $("#lon").value); });
$("#geo").addEventListener("click", () => navigator.geolocation?.getCurrentPosition((p) => choose(p.coords.latitude, p.coords.longitude, "Your location")));

// Place search: offline GeoNames gazetteer (34,000+ cities & 252 countries).
let placeSearchSeq = 0, placeSearchTimer = 0;
async function runPlaceSearch(q, showEmpty = true) {
  const ul = $("#results");
  const trimmed = q.trim();
  if (trimmed.length < 2) { ul.hidden = true; ul.innerHTML = ""; return; }
  const seq = ++placeSearchSeq;
  ul.hidden = false;
  if (showEmpty) ul.innerHTML = "<li>Searching…</li>";
  try {
    await loadPlaces();
    if (seq !== placeSearchSeq) return;
    const hits = searchPlaces(trimmed, 8);
    if (!hits.length && !showEmpty) { ul.hidden = true; ul.innerHTML = ""; return; }
    ul.innerHTML = hits.length ? "" : "<li>No matching cities in the offline list – try a bigger city, or coordinates below the map.</li>";
    for (const it of hits) {
      const label = placeLabel(it);
      const li = document.createElement("li"); const b = document.createElement("button");
      b.type = "button"; b.innerHTML = `${flagImg(it.cc, BASE)} ${esc(label)}`;
      b.onclick = () => { ul.hidden = true; choose(it.lat, it.lon, label, it.cc, it.slug); };
      li.append(b); ul.append(li);
    }
  } catch { ul.innerHTML = "<li>Search unavailable – enter coordinates below the map.</li>"; }
}
$("#search").addEventListener("submit", (e) => {
  e.preventDefault();
  clearTimeout(placeSearchTimer);
  runPlaceSearch($("#q").value, true);
});
$("#q").addEventListener("input", () => {
  clearTimeout(placeSearchTimer);
  placeSearchTimer = setTimeout(() => runPlaceSearch($("#q").value, false), 180);
});

const p = new URLSearchParams(location.search);
const saved = getLocation();
(async () => {
  if (p.has("place")) {
    await loadPlaces();
    const hit = resolvePlace(p.get("place"));
    if (hit) {
      choose(hit.lat, hit.lon, placeLabel(hit), hit.cc, hit.slug);
      return;
    }
  }
  if (p.has("lat") && p.has("lon")) {
    const same = saved && Math.abs(saved.lat - p.get("lat")) < 1e-3 && Math.abs(saved.lon - p.get("lon")) < 1e-3;
    choose(p.get("lat"), p.get("lon"), same ? saved.label : (p.get("label") || ""), same ? saved.country : null);
  } else if (saved) choose(saved.lat, saved.lon, saved.label, saved.country);
})();
