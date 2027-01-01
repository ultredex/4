// Standalone Directory institution field must not cover the first result.
// Tap the second-row institution field, type Miami-Dade, wait until typing
// settles, and require the first row name to sit fully below that field.
// WebKit and Chromium, 390x844 and 320x693.
import assert from "node:assert/strict";
import { webkit, chromium } from "playwright";
import { startServer } from "./udx_page.mjs";

async function boot(page, url) {
  await page.goto(url, { waitUntil: "load", timeout: 45000 });
  await page.waitForFunction(
    () => document.body?.classList.contains("d096") && document.getElementById("instLbl") && document.body.dataset.full === "1",
    { timeout: 30000 },
  );
}

function layout() {
  const geo = document.getElementById("barGeo");
  const stack = document.getElementById("udxInstStack");
  const first = [...document.querySelectorAll("#list li[data-id]")].find((el) => /Miami-Dade County/.test(el.innerText || ""));
  const nm = first && first.querySelector(".nm");
  const geoBox = geo.getBoundingClientRect();
  const firstBox = first ? first.getBoundingClientRect() : null;
  const nmBox = nm ? nm.getBoundingClientRect() : null;
  const hit = nmBox
    ? document.elementFromPoint(Math.min(nmBox.left + 8, innerWidth - 2), Math.min(nmBox.top + Math.min(8, nmBox.height / 2), innerHeight - 2))
    : null;
  return {
    inline: document.body.classList.contains("udx-inline-inst"),
    instParent: document.getElementById("instLbl")?.parentElement?.id || "",
    dq: document.getElementById("dq")?.value || "",
    geoTop: Math.round(geoBox.top),
    geoBottom: Math.round(geoBox.bottom),
    stackHidden: !stack || stack.hidden || getComputedStyle(stack).display === "none",
    firstTop: firstBox ? Math.round(firstBox.top) : null,
    nameTop: nmBox ? Math.round(nmBox.top) : null,
    name: nm ? (nm.textContent || "").trim() : "",
    sub: first ? ((first.querySelector(".sub") || {}).textContent || "").trim() : "",
    hit: hit ? (hit.id || hit.closest("#list li") && "list-row" || hit.className || hit.tagName) : "",
    overlap: firstBox ? Math.max(0, Math.round(geoBox.bottom - firstBox.top)) : null,
  };
}

async function run(browserType, viewport, name) {
  const server = await startServer();
  const browser = await browserType.launch();
  const context = await browser.newContext({
    viewport,
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  try {
    await boot(page, `http://127.0.0.1:${server.port}/`);
    await page.locator("#instLbl").click({ force: true });
    await page.waitForTimeout(200);
    const dq = page.locator("#dq");
    await dq.fill("");
    await dq.type("Miami-Dade", { delay: 15 });
    await page.waitForFunction(
      () => [...document.querySelectorAll("#list li[data-id]")].some((el) => /Miami-Dade County/.test(el.innerText || "")),
      { timeout: 20000 },
    );
    await page.waitForTimeout(1200);
    const snap = await page.evaluate(layout);
    assert.equal(snap.inline, true, name + " institution field stayed inline " + JSON.stringify(snap));
    assert.equal(snap.instParent, "barGeo", name + " institution field stays on the second row");
    assert.equal(snap.dq, "Miami-Dade", name + " typed text " + snap.dq);
    assert.equal(snap.stackHidden, true, name + " inline institution field hides the All stack " + JSON.stringify(snap));
    assert.equal(snap.name, "Miami-Dade County", name + " first result name " + JSON.stringify(snap));
    assert.match(snap.sub, /County · Florida/, name + " first result subtitle " + JSON.stringify(snap));
    assert.ok(snap.firstTop >= snap.geoBottom, name + " first row starts below the institution field " + JSON.stringify(snap));
    assert.ok(snap.nameTop >= snap.geoBottom, name + " first result name is below the institution field " + JSON.stringify(snap));
    assert.equal(snap.overlap, 0, name + " institution field overlaps the first row " + JSON.stringify(snap));
    assert.equal(snap.hit, "list-row", name + " first result name is covered " + JSON.stringify(snap));
    console.log("PASS", name, snap);
  } finally {
    await browser.close();
    await server.close();
  }
}

await run(webkit, { width: 390, height: 844 }, "webkit-390x844");
await run(chromium, { width: 390, height: 844 }, "chromium-390x844");
await run(webkit, { width: 320, height: 693 }, "webkit-320x693");
await run(chromium, { width: 320, height: 693 }, "chromium-320x693");
