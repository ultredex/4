// dex363: Institution and Geo filter bars take a real inline caret.
// Focus clears the current label, typing opens the matching menu under
// that bar, and an empty blur restores the value that was showing.
// Covers mobile 390x844 and desktop 1280x900, standalone and ?embed=1.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startServer } from "./udx_page.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const app = readFileSync(join(here, "../public/app.js"), "utf8");
const css = readFileSync(join(here, "../public/app.css"), "utf8");
assert.match(app, /Qo="dex362"/);
assert.match(app, /udxInlineFilterBars/);
assert.match(css, /user-select: none !important/);
assert.match(css, /font-size: 16px !important/);

const SNAP = `(() => {
  const dq = document.getElementById("dq");
  const gqBar = document.getElementById("gqBar");
  const inst = document.getElementById("instLbl");
  const geo = document.getElementById("geoLbl");
  const menu = document.getElementById("geoMenu");
  const menuBox = menu && !menu.hidden ? menu.getBoundingClientRect() : null;
  const geoBar = document.getElementById("barGeo").getBoundingClientRect();
  const instBar = document.getElementById("barSearch").getBoundingClientRect();
  return {
    active: document.activeElement && document.activeElement.id,
    instParent: inst && inst.parentElement && inst.parentElement.id,
    geoParent: geo && geo.parentElement && geo.parentElement.id,
    inst: ((document.getElementById("instSum") || {}).textContent || "").trim(),
    geo: ((document.getElementById("geoSum") || {}).textContent || "").trim(),
    dq: dq ? dq.value : "",
    gqBar: gqBar ? gqBar.value : "",
    dqSize: dq ? getComputedStyle(dq).fontSize : "",
    gqSize: gqBar ? getComputedStyle(gqBar).fontSize : "",
    instSelect: getComputedStyle(document.getElementById("instSum")).userSelect,
    geoSelect: getComputedStyle(document.getElementById("geoSum")).userSelect,
    dqSelect: dq ? getComputedStyle(dq).userSelect : "",
    gqSelect: gqBar ? getComputedStyle(gqBar).userSelect : "",
    instNames: [...document.querySelectorAll("#list li[data-id] .nm")].map((el) => (el.textContent || "").trim()),
    geoItems: [...document.querySelectorAll("#geoMenu .mi")].map((el) => (el.innerText || "").replace(/\\s+/g, " ").trim()),
    menuTop: menuBox ? Math.round(menuBox.top) : null,
    geoBottom: Math.round(geoBar.bottom),
    instBottom: Math.round(instBar.bottom),
    companiesInGeo: [...document.querySelectorAll("#geoMenu .mi")].some((el) => /^org:/.test(el.dataset.k || "")),
  };
})()`;

async function ready(page) {
  await page.waitForFunction(() => document.body && document.body.dataset.full === "1" && document.getElementById("gqBar"), null, { timeout: 30000 });
  await page.evaluate(() => {
    document.getElementById("navDir")?.click();
    const g = document.getElementById("bGlobe");
    if (g && !g.classList.contains("on")) g.click();
  });
  await page.waitForTimeout(250);
}

async function exercise(browser, base, view, embed) {
  const label = `${view.w}x${view.h} ${embed ? "embed" : "standalone"}`;
  const page = await browser.newPage({
    viewport: { width: view.w, height: view.h },
    isMobile: view.w < 500,
    hasTouch: view.w < 500,
  });
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  try {
    await page.goto(base + (embed ? "/?embed=1" : "/"), { waitUntil: "commit" });
    await ready(page);
    const closed = await page.evaluate(SNAP);
    assert.equal(closed.instParent, "barSearch", label + " institution field is on the top row");
    assert.equal(closed.geoParent, "barGeo", label + " geo field is on the second row");
    assert.equal(closed.inst, "All", label + " closed institution " + closed.inst);
    assert.equal(closed.geo, "United States", label + " closed geo " + closed.geo);
    assert.equal(closed.instSelect, "none", label + " institution label is not selectable");
    assert.equal(closed.geoSelect, "none", label + " geo label is not selectable");
    assert.equal(closed.dqSelect, "text", label + " institution input stays selectable");
    assert.equal(closed.gqSelect, "text", label + " geo input stays selectable");
    assert.ok(parseFloat(closed.dqSize) >= 16, label + " institution font " + closed.dqSize);
    assert.ok(parseFloat(closed.gqSize) >= 16, label + " geo font " + closed.gqSize);

    await page.locator("#instLbl").click({ force: true });
    await page.waitForFunction(() => document.activeElement && document.activeElement.id === "dq", null, { timeout: 5000 });
    const instFocus = await page.evaluate(SNAP);
    assert.equal(instFocus.active, "dq", label + " caret is in the institution input");
    assert.equal(instFocus.dq, "", label + " institution focus clears the label");
    assert.equal(await page.locator("#gq").inputValue(), "", label + " institution focus did not jump to Geo");

    await page.keyboard.type("Marriott");
    await page.waitForFunction(() => document.getElementById("dq").value === "Marriott", null, { timeout: 4000 });
    await page.waitForFunction(() => {
      const names = [...document.querySelectorAll("#list li[data-id] .nm")].map((el) => (el.textContent || "").trim());
      return names.includes("Marriott") && names.includes("Courtyard by Marriott");
    }, null, { timeout: 8000 });
    const typed = await page.evaluate(SNAP);
    assert.equal(typed.active, "dq", label + " typing stayed in the institution input");
    assert.equal(typed.gqBar, "", label + " Marriott stayed out of the geo field");
    assert.ok(typed.instNames.includes("Courtyard by Marriott"), label + " hierarchical Marriott menu " + typed.instNames.slice(0, 6).join(", "));
    assert.equal(typed.companiesInGeo, false, label + " geo menu stayed geographic");

    await page.locator("#dq").fill("");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => ((document.getElementById("instSum") || {}).textContent || "").trim() === "All", null, { timeout: 4000 });
    const instBack = await page.evaluate(SNAP);
    assert.equal(instBack.inst, "All", label + " empty institution blur restored All");

    await page.locator("#geoLbl").click({ force: true });
    await page.waitForFunction(() => document.activeElement && document.activeElement.id === "gqBar", null, { timeout: 5000 });
    const geoFocus = await page.evaluate(SNAP);
    assert.equal(geoFocus.active, "gqBar", label + " caret is in the geo input");
    assert.equal(geoFocus.gqBar, "", label + " geo focus clears United States");

    await page.keyboard.type("Chicago");
    await page.waitForFunction(() => document.getElementById("gqBar").value === "Chicago", null, { timeout: 4000 });
    await page.waitForFunction(() => [...document.querySelectorAll("#geoMenu .mi")].some((el) => /^Chicago\b/.test((el.innerText || "").trim())), null, { timeout: 10000 });
    const geoTyped = await page.evaluate(SNAP);
    assert.equal(geoTyped.active, "gqBar", label + " geo typing stayed in the second-row input");
    assert.equal(geoTyped.dq, "", label + " Chicago stayed out of the institution field");
    assert.ok(geoTyped.menuTop != null && geoTyped.menuTop >= geoTyped.geoBottom - 1 && geoTyped.menuTop <= geoTyped.geoBottom + 24, label + " geo menu sits under the geo bar " + JSON.stringify({ top: geoTyped.menuTop, bar: geoTyped.geoBottom }));
    assert.equal(geoTyped.companiesInGeo, false, label + " Chicago geo results stayed geographic");

    await page.locator("#gqBar").fill("");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => ((document.getElementById("geoSum") || {}).textContent || "").trim() === "United States", null, { timeout: 4000 });
    const geoBack = await page.evaluate(SNAP);
    assert.equal(geoBack.geo, "United States", label + " empty geo blur restored United States");
    assert.equal(geoBack.inst, "All", label + " institution stayed All after geo revert");

    assert.deepEqual(errors, [], label + " page errors");
    console.log(label + ": institution and geo inline typing, clear, menu, and empty revert ok");
  } finally {
    await page.close();
  }
}

const server = await startServer();
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/opt/google/chrome/chrome",
  args: ["--disable-gpu", "--no-first-run", "--no-default-browser-check", "--disable-dev-shm-usage"],
});
try {
  const base = `http://127.0.0.1:${server.port}`;
  for (const view of [{ w: 390, h: 844 }, { w: 1280, h: 900 }]) {
    await exercise(browser, base, view, false);
    await exercise(browser, base, view, true);
  }
  console.log("inline filter typing ok");
} finally {
  await browser.close();
  await server.close();
}
