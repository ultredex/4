// ?embed=1 Directory chrome stays flush with Vote: search 49px, geo top 56px,
// institution button top 57px, no 73px rules, no constituent disclaimer.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startServer } from "./udx_page.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(here, "../public/app.css"), "utf8");
const app = readFileSync(join(here, "../public/app.js"), "utf8");
const html = readFileSync(join(here, "../public/index.html"), "utf8");

assert.match(css, /html\.udx-embed body\.d096:not\(\.srchfs\) #barSearch \{\n  height: calc\(49px \+ var\(--sat\)\) !important;/);
assert.match(css, /html\.udx-embed body\.d096:not\(\.listv\) #barGeo,[\s\S]*?top: calc\(var\(--sat\) \+ 56px\) !important;/);
assert.match(css, /html\.udx-embed body\.d096\.d096 #bInst:is\(\.on, :not\(\.on\), :hover, :active, :focus, :focus-visible\) \{\n  top: calc\(var\(--sat\) \+ 57px\) !important;/);
assert.equal(css.includes("73px"), false, "css still has a 73px rule");
assert.equal(app.includes("73px"), false, "app.js still has a 73px rule");
assert.equal(html.includes("73px"), false, "index.html still has a 73px rule");
for (const src of [css, app, html]) {
  assert.equal(src.includes("Official results stay unchanged"), false);
  assert.equal(src.includes("hosted polls"), false);
  assert.equal(src.includes('id="bCf"'), false);
}

const MEASURE = `(() => {
  const box = (id) => {
    const el = document.getElementById(id);
    const r = el.getBoundingClientRect();
    return { y: Math.round(r.y * 10) / 10, h: Math.round(r.height * 10) / 10 };
  };
  return {
    embed: document.documentElement.classList.contains("udx-embed"),
    search: box("barSearch"),
    geo: box("barGeo"),
    inst: box("bInst"),
    text: document.body.innerText,
    bCf: !!document.getElementById("bCf"),
  };
})()`;

const server = await startServer();
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/opt/google/chrome/chrome",
  args: ["--disable-gpu", "--no-first-run", "--no-default-browser-check", "--disable-dev-shm-usage"],
});
try {
  for (const view of [{ w: 390, h: 844 }, { w: 1280, h: 900 }]) {
    const page = await browser.newPage({ viewport: { width: view.w, height: view.h } });
    await page.goto(`http://127.0.0.1:${server.port}/?embed=1`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => document.body?.dataset.ready === "1" && document.getElementById("bInst"), null, { timeout: 30000 });
    await page.waitForTimeout(400);
    const snap = await page.evaluate(MEASURE);
    const label = `${view.w}x${view.h} embed`;
    assert.equal(snap.embed, true, label + " embed class");
    assert.equal(snap.search.h, 49, label + " search height " + JSON.stringify(snap.search));
    assert.equal(snap.geo.y, 56, label + " geo top " + JSON.stringify(snap.geo));
    assert.equal(snap.geo.h, 50, label + " geo height " + JSON.stringify(snap.geo));
    assert.equal(snap.inst.y, 57, label + " inst top " + JSON.stringify(snap.inst));
    assert.equal(snap.bCf, false, label + " constituent filter present");
    assert.equal(/Official results stay unchanged|hosted polls/.test(snap.text), false, label + " disclaimer text");
    console.log(label + ": search h=" + snap.search.h + " geo y=" + snap.geo.y + " inst y=" + snap.inst.y);
    await page.close();
  }
  console.log("embed flush align ok");
} finally {
  await browser.close();
  await server.close();
}
