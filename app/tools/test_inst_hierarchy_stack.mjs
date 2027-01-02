// Institution menu stacks All → category/industry → parent → subsidiary → location.
// Tapping an ancestor steps back up. Typing Marriott and selecting a brand
// rebuilds that same path. Parent rows also offer All <parent> locations.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startServer } from "./udx_page.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const app = readFileSync(join(here, "../public/app.js"), "utf8");
assert.match(app, /udxInstHierarchyStack/);
assert.match(app, /All \$\{h\(org\.n\)\} locations/);
assert.equal(app.includes("Official results stay unchanged"), false);
assert.equal(app.includes("hosted polls"), false);
assert.equal(app.includes('id="bCf"'), false);

const server = await startServer();
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/opt/google/chrome/chrome",
  args: ["--disable-gpu", "--no-first-run", "--no-default-browser-check", "--disable-dev-shm-usage"],
});

async function boot(page) {
  await page.goto(`http://127.0.0.1:${server.port}/`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.body?.dataset.full === "1", null, { timeout: 40000 });
  await page.evaluate(() => {
    document.getElementById("navDir")?.click();
    const g = document.getElementById("bGlobe");
    if (g && !g.classList.contains("on")) g.click();
  });
  await page.waitForTimeout(250);
}

async function stack(page) {
  return page.evaluate(() => [...document.querySelectorAll("#udxInstStack .udx-anc")].map((el) => (el.textContent || "").trim()));
}

try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await boot(page);

  await page.locator("#bInst").click();
  await page.waitForTimeout(300);
  await page.evaluate(() => document.getElementById("dq")?.blur());
  await page.waitForFunction(() => [...document.querySelectorAll("#udxInstStack .udx-anc")].some((el) => (el.textContent || "").trim() === "All"), null, { timeout: 8000 });
  assert.deepEqual(await stack(page), ["All"]);

  await page.locator('#catMenu .mi[data-a="fam:company"]').click();
  await page.waitForFunction(() => [...document.querySelectorAll("#udxInstStack .udx-anc")].map((el) => (el.textContent || "").trim()).join(">") === "All>Companies", null, { timeout: 8000 });
  assert.deepEqual(await stack(page), ["All", "Companies"]);

  await page.locator("#instLbl").click({ force: true });
  await page.keyboard.type("Marriott");
  await page.waitForFunction(() => [...document.querySelectorAll("#list li[data-id] .nm")].some((el) => (el.textContent || "").trim() === "Marriott"), null, { timeout: 8000 });
  await page.evaluate(() => {
    const li = [...document.querySelectorAll("#list li[data-id]:not([data-self])")].find((el) => ((el.querySelector(".nm") || {}).textContent || "").trim() === "Marriott");
    li?.click();
  });
  await page.waitForTimeout(200);
  await page.locator("#bInst").click();
  await page.waitForFunction(() => [...document.querySelectorAll("#udxInstStack .udx-anc")].map((el) => (el.textContent || "").trim()).join(">") === "All>Companies>Marriott", null, { timeout: 8000 });
  const parent = await page.evaluate(() => ({
    stack: [...document.querySelectorAll("#udxInstStack .udx-anc")].map((el) => (el.textContent || "").trim()),
    self: ((document.querySelector("#list li[data-self] .nm") || {}).textContent || "").trim(),
    kids: [...document.querySelectorAll("#list li[data-id]:not([data-self]) .nm")].map((el) => (el.textContent || "").trim()),
  }));
  assert.deepEqual(parent.stack, ["All", "Companies", "Marriott"]);
  assert.equal(parent.self, "All Marriott locations");
  assert.ok(parent.kids.includes("Courtyard by Marriott"), "subsidiaries missing " + parent.kids.slice(0, 6).join(", "));

  await page.evaluate(() => document.querySelector("#list li[data-self]")?.click());
  await page.waitForTimeout(200);
  if (!(await page.evaluate(() => document.body.classList.contains("fltfs")))) await page.locator("#bInst").click();
  await page.waitForFunction(() => document.querySelectorAll("#locList .lrow").length > 0, null, { timeout: 15000 });
  await page.waitForTimeout(3200);
  const selfLoc = await page.evaluate(() => ({
    n: document.querySelectorAll("#locList .lrow").length,
    stack: [...document.querySelectorAll("#udxInstStack .udx-anc")].map((el) => (el.textContent || "").trim()),
    first: ((document.querySelector("#locList .lrow .nm") || {}).textContent || "").trim(),
  }));
  assert.ok(selfLoc.n > 0, "parent self locations disappeared");
  assert.deepEqual(selfLoc.stack, ["All", "Companies", "Marriott"]);
  assert.match(selfLoc.first, /, [A-Z]{2}$/);

  await page.locator('#udxInstStack .udx-anc[data-kind="org"]').click();
  await page.waitForFunction(() => document.querySelector("#list li[data-self]"), null, { timeout: 8000 });
  await page.evaluate(() => document.querySelector('#list li[data-id="wikidata:Q1053170"]')?.click());
  await page.waitForTimeout(200);
  if (!(await page.evaluate(() => document.body.classList.contains("fltfs")))) await page.locator("#bInst").click();
  await page.waitForFunction(() => document.querySelector("#list li[data-st]") || (document.body.classList.contains("locv") && document.querySelectorAll("#locList .lrow").length > 0), null, { timeout: 15000 });
  const drilled = await page.evaluate(() => {
    const st = document.querySelector("#list li[data-st]");
    if (st) st.click();
    return !!st;
  });
  if (drilled) await page.waitForFunction(() => document.body.classList.contains("locv") && document.querySelectorAll("#locList .lrow").length > 0, null, { timeout: 15000 });
  const leaf = await page.evaluate(() => ({
    stack: [...document.querySelectorAll("#udxInstStack .udx-anc")].map((el) => (el.textContent || "").trim()),
    first: ((document.querySelector("#locList .lrow .nm") || {}).textContent || "").trim(),
    people: document.body.dataset.people || "",
  }));
  assert.deepEqual(leaf.stack.slice(0, 4), ["All", "Companies", "Marriott", "Courtyard by Marriott"]);
  assert.match(leaf.first, /, [A-Z]{2}$/);

  await page.locator('#udxInstStack .udx-anc[data-kind="sub"]').click();
  await page.waitForTimeout(400);
  assert.deepEqual(await stack(page), ["All", "Companies", "Marriott", "Courtyard by Marriott"]);

  await page.locator('#udxInstStack .udx-anc[data-kind="org"]').click();
  await page.waitForFunction(() => [...document.querySelectorAll("#udxInstStack .udx-anc")].map((el) => (el.textContent || "").trim()).join(">") === "All>Companies>Marriott", null, { timeout: 8000 });

  await page.locator('#udxInstStack .udx-anc[data-kind="fam"]').click();
  await page.waitForFunction(() => [...document.querySelectorAll("#udxInstStack .udx-anc")].map((el) => (el.textContent || "").trim()).join(">") === "All>Companies", null, { timeout: 8000 });

  await page.locator('#udxInstStack .udx-anc[data-kind="all"]').click();
  await page.waitForFunction(() => [...document.querySelectorAll("#udxInstStack .udx-anc")].map((el) => (el.textContent || "").trim()).join(">") === "All", null, { timeout: 8000 });
  assert.equal(await page.locator('#catMenu .mi[data-a="fam:company"]').count() > 0, true);

  await page.locator("#instLbl").click({ force: true });
  await page.keyboard.type("Courtyard");
  await page.waitForFunction(() => [...document.querySelectorAll("#list li[data-id] .nm")].some((el) => /Courtyard by Marriott/.test(el.textContent || "")), null, { timeout: 8000 });
  await page.evaluate(() => document.querySelector('#list li[data-id="wikidata:Q1053170"]')?.click());
  await page.waitForTimeout(200);
  await page.locator("#bInst").click();
  await page.waitForFunction(() => [...document.querySelectorAll("#udxInstStack .udx-anc")].map((el) => (el.textContent || "").trim()).includes("Courtyard by Marriott"), null, { timeout: 10000 });
  const typed = await stack(page);
  assert.deepEqual(typed, ["All", "Companies", "Marriott", "Courtyard by Marriott"]);

  const people = page.locator("#tPeople");
  if (await people.count()) {
    await page.evaluate(() => {
      if (document.body.classList.contains("fltfs")) document.getElementById("bInst")?.click();
    });
    await people.click({ force: true }).catch(() => {});
    await page.waitForTimeout(300);
    const peopleStack = await page.evaluate(() => ({
      viewPeople: document.getElementById("tPeople")?.classList.contains("on") || document.body.dataset.people === "1",
      stackHidden: !document.getElementById("udxInstStack") || document.getElementById("udxInstStack").hidden || getComputedStyle(document.getElementById("udxInstStack")).display === "none",
    }));
    assert.equal(peopleStack.viewPeople, true);
  }

  await page.close();
  console.log("institution hierarchy stack ok");
} finally {
  await browser.close();
  await server.close();
}
