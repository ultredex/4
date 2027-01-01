// Directory listings use the committed Starbucks siren. A missing file 404s
// and the row falls back to the generic institution icon.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { startServer } from "./udx_page.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const pub = join(here, "../public");
const logo = "/img/logos/starbucks-siren.svg";
const file = join(pub, logo.slice(1));
const app = readFileSync(join(pub, "app.js"), "utf8");

assert.equal(existsSync(file), true, logo + " missing from app/public");
const bytes = readFileSync(file);
assert.ok(bytes.length > 1000, logo + " is too small");
assert.match(bytes.toString("utf8"), /<svg[\s>]/);
assert.match(app, /"wikidata:Q37158":"\/img\/logos\/starbucks-siren\.svg"/);

const server = await startServer();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });

try {
  const res = await page.request.get(`http://127.0.0.1:${server.port}${logo}`);
  assert.equal(res.status(), 200, logo);
  assert.match(res.headers()["content-type"] || "", /image\/svg\+xml/);

  await page.goto(`http://127.0.0.1:${server.port}/`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.body && document.body.dataset.full === "1", null, { timeout: 30000 });

  await page.evaluate(() => {
    const q = document.getElementById("q");
    q.focus();
    q.value = "Starbucks";
    q.dispatchEvent(new InputEvent("input", { bubbles: true, data: "Starbucks", inputType: "insertText" }));
  });
  await page.waitForFunction((logo) => {
    const li = document.querySelector('#list li[data-id="wikidata:Q37158"]');
    const img = li && li.querySelector("img");
    const src = img && (img.getAttribute("src") || img.getAttribute("data-src") || "");
    return src === logo && img.complete && img.naturalWidth > 0;
  }, logo, { timeout: 20000 });

  await page.evaluate(() => {
    const li = document.querySelector('#list li[data-id="wikidata:Q37158"]');
    li && li.click();
  });
  await page.waitForFunction((logo) => {
    const header = document.querySelector("#th2 img");
    const headerOk = header && (header.getAttribute("src") || "") === logo && header.complete && header.naturalWidth > 0;
    const storeImgs = [...document.querySelectorAll("#list li img")].filter((img) => (img.getAttribute("src") || "") === logo);
    const storeOk = storeImgs.length >= 2 && storeImgs.every((img) => img.complete && img.naturalWidth > 0);
    return headerOk || storeOk;
  }, logo, { timeout: 20000 });

  console.log("starbucks logo: committed siren loads on the Directory listing");
} finally {
  await browser.close();
  await server.close();
}
