// Offline full-catalog + gazetteer search for the /search/ page inside ZIM archives (and offline fallback).
import { BASE, INDEX, $, esc, pageHref, locationHref, loadOfflineSearch, searchOffline, loadPlaces, searchPlaces, placeLabel, debounce } from "./common.js";
import { flagImg } from "./icons.js";

const KIND_LABELS = {
  crop: "Crop",
  variety: "Variety",
  guide: "Guide",
  region: "Region",
  problem: "Problem",
  tool: "Tool",
  zone: "Zone",
  country: "Country",
};

const form = $("#offline-search-form");
const input = $("#offline-q");
const resultsEl = $("#offline-search-results");
const statusEl = $("#offline-search-status");
const filterBar = $("#offline-search-filters");

if (form && input && resultsEl) {
  let activeKind = "";
  let searchSeq = 0;

  async function runSearch(q) {
    const seq = ++searchSeq;
    const trimmed = q.trim();
    if (trimmed.length < 2) {
      if (statusEl) statusEl.textContent = "Type at least 2 characters to search crops, varieties, guides, regions, problems, tools, or any of 34,000+ cities offline.";
      resultsEl.innerHTML = "";
      return;
    }
    if (statusEl) statusEl.textContent = "Searching…";
    await Promise.all([loadOfflineSearch(), loadPlaces()]);
    if (seq !== searchSeq) return;

    const catalogHits = activeKind === "place"
      ? searchOffline(trimmed, 10, "country")
      : searchOffline(trimmed, 40, activeKind || null);
    const placeHits = (!activeKind || activeKind === "place")
      ? searchPlaces(trimmed, activeKind === "place" ? 30 : 12).filter((p) => p.type === "city")
      : [];

    const total = catalogHits.length + placeHits.length;
    if (statusEl) {
      statusEl.textContent = total
        ? `${total} result${total === 1 ? "" : "s"} for “${trimmed}”`
        : `No offline matches for “${trimmed}”. Try a shorter word, scientific name, or nearby city.`;
    }

    let html = "";
    if (catalogHits.length) {
      html += `<ul class="offline-search-list">` + catalogHits.map((it) => `
        <li>
          <a href="${esc(pageHref(it.u))}">
            <span class="os-badge">${esc(KIND_LABELS[it.k] || it.k)}</span>
            <strong>${esc(it.t)}</strong>
            ${it.s ? `<span class="muted small">${esc(it.s)}</span>` : ""}
          </a>
        </li>`).join("") + `</ul>`;
    }
    if (placeHits.length) {
      html += `<h2 class="group">Places</h2><ul class="offline-search-list">` + placeHits.map((it) => {
        const label = placeLabel(it);
        const page = it.slug && INDEX.placePages?.[it.slug];
        const href = page ? pageHref(page) : locationHref(it.lat, it.lon, it.slug);
        return `
        <li>
          <a href="${esc(href)}">
            <span class="os-badge">Place</span>
            <span>${flagImg(it.cc, BASE)} <strong>${esc(label)}</strong></span>
          </a>
        </li>`;
      }).join("") + `</ul>`;
    }
    resultsEl.innerHTML = html;
  }

  function syncUrl(val) {
    try {
      const qs = val.trim() ? `?q=${encodeURIComponent(val.trim())}` : location.pathname;
      history.replaceState(null, "", qs);
    } catch {}
  }
  const debouncedRun = debounce((val) => {
    syncUrl(val);
    runSearch(val);
  }, 150);

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    debouncedRun.cancel();
    syncUrl(input.value);
    runSearch(input.value);
  });
  input.addEventListener("input", () => debouncedRun(input.value));

  if (filterBar) {
    filterBar.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-kind]");
      if (!btn) return;
      activeKind = btn.dataset.kind || "";
      filterBar.querySelectorAll("[data-kind]").forEach((b) => b.setAttribute("aria-pressed", b === btn ? "true" : "false"));
      runSearch(input.value);
    });
  }

  const initialQ = new URLSearchParams(location.search).get("q") || "";
  if (initialQ) {
    input.value = initialQ;
    runSearch(initialQ);
  }
}
