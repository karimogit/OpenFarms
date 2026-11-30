#!/usr/bin/env node
// Build an offline ZIM archive of OpenFarms directly from Eleventy (_site_zim)
// using zimwriterfs (local binary or Docker) and verify it with zimcheck.
//
// Usage:
//   node scripts/build_zim.mjs                  # builds openfarms_en_all_nopic_YYYY-MM.zim
//   node scripts/build_zim.mjs --flavor=maxi    # bundles Wikimedia Commons thumbnails locally
//   node scripts/build_zim.mjs --html-only      # build _site_zim only (skip zimwriterfs)
import { execFileSync, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./content.js";

const args = process.argv.slice(2);
const flavorArg = args.find((a) => a.startsWith("--flavor="));
const flavor = flavorArg ? flavorArg.split("=")[1] : "nopic";
if (flavor !== "nopic" && flavor !== "maxi") {
  console.error(`Unknown flavor "${flavor}" (use --flavor=nopic or --flavor=maxi)`);
  process.exit(2);
}
const htmlOnly = args.includes("--html-only");

const OUT_DIR = path.join(ROOT, "_site_zim");
const YM = new Date().toISOString().slice(0, 7);
const ZIM_NAME = `openfarms_en_all_${flavor}`;
const ZIM_FILE = `${ZIM_NAME}_${YM}.zim`;
const ZIM_PATH = path.join(ROOT, ZIM_FILE);

// 1. Clean and build Eleventy in ZIM mode (relative URLs, dynamic OPENFARM_BASE)
fs.rmSync(OUT_DIR, { recursive: true, force: true });
console.log(`Building Eleventy site for ZIM (${flavor})…`);
execFileSync("npx", ["@11ty/eleventy"], {
  cwd: ROOT,
  stdio: "inherit",
  env: { ...process.env, ZIM_BUILD: "1", ZIM_FLAVOR: flavor },
});

// Remove PWA files not used inside ZIM archives
for (const rel of ["sw.js", "manifest.webmanifest"]) {
  fs.rmSync(path.join(OUT_DIR, rel), { force: true });
}

// 2. For maxi flavor: download Wikimedia Commons images into _site_zim/assets/zim-img/
function walkHtml(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkHtml(full, out);
    else if (ent.name.endsWith(".html")) out.push(full);
  }
  return out;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchWithRetry(url, ua) {
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": ua } });
      if (r.ok) return Buffer.from(await r.arrayBuffer());
      if (r.status === 429 || r.status === 503) {
        const ra = Number(r.headers.get("retry-after"));
        const wait = Number.isFinite(ra) && ra > 0 ? Math.min(30000, ra * 1000) : Math.min(20000, 1500 * 2 ** attempt);
        await sleep(wait);
        continue;
      }
      return null;
    } catch {
      if (attempt < 5) await sleep(1000 * 2 ** attempt);
    }
  }
  return null;
}

async function bundleCommonsImages() {
  const htmlFiles = walkHtml(OUT_DIR);
  const urlRe = /https:\/\/upload\.wikimedia\.org\/[^"'\s,>]+/g;
  const urls = new Set();
  for (const f of htmlFiles) {
    let txt = fs.readFileSync(f, "utf8");
    if (!txt.includes("upload.wikimedia.org")) continue;
    // Drop multi-width srcset so each image is bundled once at a single thumbnail size.
    const stripped = txt.replace(/\s+srcset="[^"]*upload\.wikimedia\.org[^"]*"/g, "");
    if (stripped !== txt) { fs.writeFileSync(f, stripped); txt = stripped; }
    for (const m of txt.matchAll(urlRe)) urls.add(m[0]);
  }
  console.log(`Downloading ${urls.size} unique Wikimedia Commons image(s) for maxi ZIM…`);
  const imgDir = path.join(OUT_DIR, "assets/zim-img");
  fs.mkdirSync(imgDir, { recursive: true });
  const map = new Map();
  const list = [...urls];
  let idx = 0, ok = 0, failed = 0;
  const UA = "OpenFarms/1.0 (https://github.com/karimogit/OpenFarms; zim-builder)";

  await Promise.all(Array.from({ length: 2 }, async () => {
    while (idx < list.length) {
      const u = list[idx++];
      const extMatch = u.match(/\.([a-z0-9]{2,5})(?:$|\?)/i);
      const ext = extMatch ? extMatch[1].toLowerCase() : "jpg";
      const fname = `${crypto.createHash("sha1").update(u).digest("hex").slice(0, 14)}.${ext}`;
      const dest = path.join(imgDir, fname);
      const buf = await fetchWithRetry(u, UA);
      if (buf) {
        fs.writeFileSync(dest, buf);
        map.set(u, `assets/zim-img/${fname}`);
        ok++;
      } else {
        failed++;
      }
      await sleep(150);
    }
  }));
  console.log(`Bundled ${ok} image(s) (${failed} skipped).`);

  for (const f of htmlFiles) {
    const txt = fs.readFileSync(f, "utf8");
    if (!txt.includes("upload.wikimedia.org")) continue;
    const rel = path.relative(OUT_DIR, f);
    const depth = rel.split(path.sep).length - 1;
    const prefix = depth ? "../".repeat(depth) : "";
    const replaced = txt.replace(urlRe, (u) => (map.has(u) ? `${prefix}${map.get(u)}` : u));
    fs.writeFileSync(f, replaced);
  }
}

if (flavor === "maxi") {
  await bundleCommonsImages();
}

if (htmlOnly) {
  console.log(`✓ Built ZIM HTML tree in ${path.relative(ROOT, OUT_DIR)}`);
  process.exit(0);
}

// 3. Run zimwriterfs (native binary or Docker)
const hasBin = (cmd) => spawnSync("which", [cmd], { stdio: "ignore" }).status === 0;
const zimArgs = [
  "--welcome=index.html",
  "--illustration=assets/icon-48.png",
  "--language=eng",
  "--title=OpenFarms",
  "--description=Free and open growing guides, matched to your climate.",
  "--creator=OpenFarms contributors",
  "--publisher=OpenFarms",
  `--name=${ZIM_NAME}`,
  `--tags=_category:other;_pictures:${flavor === "maxi" ? "yes" : "no"};_videos:no;_ftindex:yes`,
];

fs.rmSync(ZIM_PATH, { force: true });
console.log(`Packing ${ZIM_FILE}…`);
if (hasBin("zimwriterfs")) {
  execFileSync("zimwriterfs", [...zimArgs, OUT_DIR, ZIM_PATH], { stdio: "inherit" });
} else if (hasBin("docker")) {
  execFileSync("docker", [
    "run", "--rm",
    "-v", `${ROOT}:/data`,
    "ghcr.io/openzim/zim-tools",
    "zimwriterfs",
    ...zimArgs,
    "/data/_site_zim",
    `/data/${ZIM_FILE}`,
  ], { stdio: "inherit" });
} else {
  console.error("Neither zimwriterfs nor docker is installed. Run with --html-only or install zim-tools / Docker.");
  process.exit(1);
}

// 4. Verify with zimcheck if available
if (hasBin("zimcheck")) {
  console.log(`Validating ${ZIM_FILE} with zimcheck…`);
  execFileSync("zimcheck", [ZIM_PATH], { stdio: "inherit" });
} else if (hasBin("docker")) {
  console.log(`Validating ${ZIM_FILE} with zimcheck (Docker)…`);
  execFileSync("docker", [
    "run", "--rm",
    "-v", `${ROOT}:/data`,
    "ghcr.io/openzim/zim-tools",
    "zimcheck",
    `/data/${ZIM_FILE}`,
  ], { stdio: "inherit" });
}

console.log(`✓ Created ${ZIM_FILE}`);
