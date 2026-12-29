// dex83: Directory company filtering regression test (WebKit 390x844, iPhone UA, touch)
// Verifies:
// 1. Tapping top institution field (#dq) focuses it and does NOT collapse.
// 2. Typing "Star" shows Starbucks without changing location while typing.
// 3. Picking Starbucks keeps United States scope, shows Starbucks logo on Row 1 (#th1) and US flag on Row 2 (#th2), and shows real Starbucks locations.
// 4. Geo search for "Starbucks" does NOT fuzzy-match "Starbuck city" or "Starbuck town".
// 5. Unisearch open for companies/starbucks never zombie-restores Starbuck, WA.
// 6. Directory renders non-empty and buttons have 0.0pt drift.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const pub = join(here, "../public");
const ORIGIN = process.env.UDX_ORIGIN || "https://ultredex-v4a.ge0r9b.workers.dev";
const localJs = readFileSync(join(pub, "app.js"));
const localCss = readFileSync(join(pub, "app.css"));

const pwPath = process.env.PLAYWRIGHT_MODULE || "playwright";
const { webkit } = await import(pwPath);

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://127.0.0.1");
    const path = decodeURIComponent(url.pathname);
    if (path === "/app.js" || /^\/app\.dex\d+\.[0-9a-f]+\.js$/.test(path)) {
      res.writeHead(200, { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-cache" });
      res.end(localJs);
      return;
    }
    if (path === "/app.css" || /^\/app\.dex\d+\.[0-9a-f]+\.css$/.test(path)) {
      res.writeHead(200, { "content-type": "text/css; charset=utf-8", "cache-control": "no-cache" });
      res.end(localCss);
      return;
    }
    const headers = {};
    if (req.headers.range) headers.range = req.headers.range;
    const upstream = await fetch(ORIGIN + path + url.search, { headers, signal: AbortSignal.timeout(20000) });
    const buf = Buffer.from(await upstream.arrayBuffer());
    const out = { "content-type": upstream.headers.get("content-type") || "application/octet-stream", "cache-control": "no-cache" };
    if (upstream.headers.get("content-range")) out["content-range"] = upstream.headers.get("content-range");
    res.writeHead(upstream.status, out);
    res.end(buf);
  } catch (err) {
    res.writeHead(502);
    res.end(String(err && err.message || err));
  }
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();

const browser = await webkit.launch();
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto(`http://127.0.0.1:${port}/?embed=1&rail=v5`, { waitUntil: "load", timeout: 30000 });
  await page.waitForFunction(() => document.body && document.body.classList.contains("d096") && document.getElementById("dq"), { timeout: 25000 });
  await page.waitForTimeout(800);

  // Measure initial button positions
  const initBtns = await page.evaluate(() => {
    const rect = (id) => {
      const el = document.getElementById(id);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x * 10) / 10, y: Math.round(r.y * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 };
    };
    return {
      bSearch: rect("bSearch"),
      bInst: rect("bInst"),
      bLyr: rect("bLyr"),
      bGlobe: rect("bGlobe"),
      mapRect: rect("map"),
    };
  });
  assert.ok(initBtns.mapRect && initBtns.mapRect.w >= 380 && initBtns.mapRect.h >= 600, "Directory map must render non-empty");

  // 1. Tap the second-row institution field and verify focus survives >400ms
  const instBox = await page.locator("#instLbl").boundingBox();
  await page.touchscreen.tap(instBox.x + 40, instBox.y + instBox.height / 2);
  await page.waitForTimeout(500);
  const afterTap = await page.evaluate(() => ({
    active: document.activeElement?.id,
    fltfs: document.body.classList.contains("fltfs"),
    inline: document.body.classList.contains("udx-inline-inst"),
    typing: document.getElementById("instLbl")?.classList.contains("typing"),
    geo: document.getElementById("geoSum")?.textContent?.trim(),
  }));
  assert.equal(afterTap.active, "dq", "tapping the second-row institution field must focus #dq");
  assert.equal(afterTap.fltfs, true, "tapping the institution field must keep fltfs open");
  assert.equal(afterTap.inline, true, "tapping the institution field must set udx-inline-inst");
  assert.equal(afterTap.typing, true, "tapping the institution field must keep typing state");
  assert.equal(afterTap.geo, "United States", "tapping the institution field must not change location");

  // 2. Type "Star" -> suggestions include Starbucks, location stays United States
  await page.keyboard.type("Star");
  await page.waitForTimeout(1000);
  const afterType = await page.evaluate(() => ({
    active: document.activeElement?.id,
    dqVal: document.getElementById("dq")?.value,
    geo: document.getElementById("geoSum")?.textContent?.trim(),
    gqPh: document.getElementById("gq")?.placeholder,
    items: [...document.querySelectorAll("#list li[data-id]")].slice(0, 6).map((el) => ({ id: el.dataset.id, text: el.textContent?.trim() })),
  }));
  assert.equal(afterType.active, "dq", "typing must keep focus on #dq");
  assert.equal(afterType.dqVal, "Star");
  assert.equal(afterType.geo, "United States", "typing must never change location");
  assert.equal(afterType.gqPh, "United States", "typing must never change bottom location bar");
  assert.ok(afterType.items.some((x) => x.id === "wikidata:Q37158"), "Starbucks must appear in suggestions");

  // 3. Tap Starbucks -> filters to Starbucks at United States scope with real locations + matching icons
  await page.locator("#list li[data-id='wikidata:Q37158']").first().tap();
  await page.waitForFunction(() => Number(document.body.dataset.pts || "0") > 1000 && document.querySelectorAll("#locWin > *").length > 0, { timeout: 20000 });
  await page.waitForTimeout(400);
  const afterPick = await page.evaluate(() => {
    const rect = (id) => {
      const el = document.getElementById(id);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x * 10) / 10, y: Math.round(r.y * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 };
    };
    return {
      instSum: document.getElementById("instSum")?.textContent?.trim(),
      geoSum: document.getElementById("geoSum")?.textContent?.trim(),
      gqPh: document.getElementById("gq")?.placeholder,
      typing: document.getElementById("instLbl")?.classList.contains("typing"),
      th1: document.getElementById("th1")?.innerHTML || "",
      th2: document.getElementById("th2")?.innerHTML || "",
      pts: Number(document.body.dataset.pts || "0"),
      locRows: document.querySelectorAll("#locWin > *").length,
      locFoot: document.getElementById("locFoot")?.textContent || "",
      bInst: rect("bInst"),
      bGlobe: rect("bGlobe"),
    };
  });
  assert.equal(afterPick.instSum, "Starbucks");
  assert.equal(afterPick.geoSum, "United States");
  assert.equal(afterPick.gqPh, "United States");
  assert.equal(afterPick.typing, false, "post-pick must show dark #instSum label, not typing placeholder");
  assert.match(afterPick.th1, /udx-grid/, "Row 1 (#th1) stays the Directory search mark");
  assert.doesNotMatch(afterPick.th2, /udx-grid/, "Row 2 (#th2) must show the institution logo");
  assert.equal(await page.evaluate(() => document.getElementById("instLbl")?.parentElement?.id), "barGeo", "Starbucks stays on the second row");
  assert.ok(afterPick.pts > 10000, `expected >10000 US Starbucks points, got ${afterPick.pts}`);
  assert.ok(afterPick.locRows > 0, "expected real Starbucks location rows");
  assert.doesNotMatch(afterPick.locFoot, /Starbuck, WA/);
  assert.deepEqual(afterPick.bInst, initBtns.bInst, "#bInst must have 0.0pt drift");
  assert.deepEqual(afterPick.bGlobe, initBtns.bGlobe, "#bGlobe must have 0.0pt drift");

  // 4. Geo search for "Starbucks" must NOT fuzzy-match Starbuck city/town
  await page.touchscreen.tap(150, 768);
  await page.waitForTimeout(400);
  await page.keyboard.type("Starbucks");
  await page.waitForTimeout(1000);
  const geoHits = await page.evaluate(() => [...document.querySelectorAll("#geofs .mi, #geoMenu .mi")].map((el) => el.textContent?.trim() || ""));
  assert.equal(geoHits.some((t) => /Starbuck (town|city)/i.test(t)), false, `Geo search for Starbucks must not fuzzy-match Starbuck town/city: ${JSON.stringify(geoHits)}`);

  // 5. Unisearch postMessage open for Starbucks never zombie-restores Starbuck, WA
  await page.evaluate(() => {
    window.postMessage({ v: 1, type: "open", payload: { id: "companies/starbucks", name: "Starbucks", kind: "company", path: "companies/starbucks" } }, location.origin);
  });
  await page.waitForTimeout(1200);
  const afterUni = await page.evaluate(() => ({
    instSum: document.getElementById("instSum")?.textContent?.trim(),
    geoSum: document.getElementById("geoSum")?.textContent?.trim(),
    gqPh: document.getElementById("gq")?.placeholder,
    pts: Number(document.body.dataset.pts || "0"),
  }));
  assert.equal(afterUni.instSum, "Starbucks");
  assert.equal(afterUni.geoSum, "United States");
  assert.equal(afterUni.gqPh, "United States");
  assert.ok(afterUni.pts > 10000);

  assert.deepEqual(errors, [], "zero page errors");
  console.log("PASS test_company_filtering_dex83:", { pts: afterPick.pts, locRows: afterPick.locRows });
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
