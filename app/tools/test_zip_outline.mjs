// A picked US ZIP draws the Census ZCTA outline and fits the map to it.
// Serves app/public, proxies the live snapshot, and answers the three
// us-zcta5-2024 PMTiles from data/postal/zcta-pmtiles (Range required).
import assert from "node:assert/strict";
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const PUB = join(ROOT, "app/public");
const TILES = process.env.UDX_ZCTA_TILES || join(ROOT, "data/postal/zcta-pmtiles");
const ORIGIN = process.env.UDX_ORIGIN || "https://ultredex-v4a.ge0r9b.workers.dev";
const SHOT = process.env.UDX_ZIP_SHOT || "";

const TILE_RE = /^\/snap\/[^/]+\/postal\/tiles\/(us-zcta5-2024-[047]-[0-9])\.pmtiles$/;

function sendRange(req, res, file) {
  const st = statSync(file);
  const range = req.headers.range;
  res.setHeader("accept-ranges", "bytes");
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("content-type", "application/vnd.pmtiles");
  if (!range) {
    res.writeHead(200, { "content-length": st.size });
    createReadStream(file).pipe(res);
    return;
  }
  const m = /^bytes=(\d+)-(\d+)?$/.exec(range);
  if (!m) {
    res.writeHead(416);
    res.end();
    return;
  }
  const start = Number(m[1]);
  const end = m[2] ? Number(m[2]) : st.size - 1;
  res.writeHead(206, {
    "content-length": end - start + 1,
    "content-range": `bytes ${start}-${end}/${st.size}`,
  });
  createReadStream(file, { start, end }).pipe(res);
}

async function start() {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://127.0.0.1");
      const path = decodeURIComponent(url.pathname);
      const tile = TILE_RE.exec(path);
      if (tile) {
        const file = join(TILES, tile[1] + ".pmtiles");
        if (!existsSync(file)) {
          res.writeHead(404);
          res.end("missing tile");
          return;
        }
        sendRange(req, res, file);
        return;
      }
      // Live ultredex-v4a is on udx047. The repo shell still names udx046, so
      // this check loads the live Directory and only substitutes the ZCTA tiles.
      if (path === "/" || path === "/index.html" || path === "/current.json" || path.startsWith("/snap/") || path === "/valid-to.json" || path.startsWith("/app.dex") || path.startsWith("/wadm.dex")) {
        const upstream = await fetch(ORIGIN + path + url.search, { headers: { "user-agent": "Mozilla/5.0" } });
        const buf = Buffer.from(await upstream.arrayBuffer());
        res.writeHead(upstream.status, {
          "content-type": upstream.headers.get("content-type") || "application/octet-stream",
          "cache-control": "no-cache",
        });
        res.end(buf);
        return;
      }
      const rel = path === "/" ? "index.html" : path.replace(/^\/+/, "");
      const file = join(PUB, rel);
      if (!file.startsWith(PUB) || !existsSync(file) || !statSync(file).isFile()) {
        const upstream = await fetch(ORIGIN + path, { headers: { "user-agent": "Mozilla/5.0" } });
        const buf = Buffer.from(await upstream.arrayBuffer());
        res.writeHead(upstream.status, { "content-type": upstream.headers.get("content-type") || "application/octet-stream" });
        res.end(buf);
        return;
      }
      const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
      const ext = file.slice(file.lastIndexOf("."));
      res.writeHead(200, { "content-type": types[ext] || "application/octet-stream", "cache-control": "no-cache" });
      createReadStream(file).pipe(res);
    } catch (err) {
      res.writeHead(502);
      res.end(String(err && err.message || err));
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, port: server.address().port };
}

for (const name of ["us-zcta5-2024-0-3.pmtiles", "us-zcta5-2024-4-6.pmtiles", "us-zcta5-2024-7-9.pmtiles"]) {
  assert.ok(existsSync(join(TILES, name)), "missing " + name + " — run tools/postal/build_us_zcta_pmtiles.sh");
}

const { server, port } = await start();
const browser = await chromium.launch({ executablePath: process.env.CHROME || "/opt/google/chrome/chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.body && (document.body.dataset.full === "1" || window.__map || window.L), null, { timeout: 45000 });
  await page.waitForTimeout(1500);
  const picked = await page.evaluate(async () => {
    const gq = document.getElementById("gq");
    gq.focus();
    gq.value = "10001";
    gq.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste", data: "10001" }));
    const t0 = Date.now();
    let key = "";
    while (Date.now() - t0 < 20000) {
      const row = document.querySelector("#geoMenu .mi, #geofsList .mi");
      key = (row && row.dataset.k) || "";
      if (key.startsWith("postal:")) break;
      await new Promise((r) => setTimeout(r, 80));
    }
    gq.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    return key;
  });
  assert.ok(String(picked).startsWith("postal:us:10001"), "first row " + picked);
  const shape = await page.waitForFunction(() => {
    const id = document.body.dataset.pcshape || "";
    const hook = window.__pcShape;
    if (id === "postal:us:10001" && hook && hook.id === "postal:us:10001") return { id, bbox: hook.bbox, file: hook.file };
    if (id === "none") return { id, bbox: null };
    return false;
  }, null, { timeout: 25000 }).then((h) => h.jsonValue());
  assert.equal(shape.id, "postal:us:10001", JSON.stringify(shape));
  assert.ok(Array.isArray(shape.bbox) && shape.bbox.length === 4, "bbox " + JSON.stringify(shape.bbox));
  const [w, s, e, n] = shape.bbox;
  assert.ok(w < -73.99 && e > -73.99 && s < 40.75 && n > 40.75, "10001 bbox " + shape.bbox);
  const chip = await page.locator("#pcPick").innerText();
  assert.match(chip, /10001/);
  assert.match(chip, /ZCTA/);
  if (SHOT) await page.screenshot({ path: SHOT, fullPage: false });
  console.log("zip outline 10001", shape.file, shape.bbox.join(","), chip.replace(/\s+/g, " "));
} finally {
  await browser.close();
  await new Promise((done) => server.close(done));
}
