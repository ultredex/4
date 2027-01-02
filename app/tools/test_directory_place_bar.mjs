// After an institution is picked, the bottom place field must open.
// WebKit 390x844 and Chromium 1440x900.
import assert from "node:assert/strict";
import { webkit, chromium } from "playwright";
import { startServer } from "./udx_page.mjs";

async function run(browserType, viewport, name, urlPath) {
  const server = await startServer();
  const browser = await browserType.launch();
  const page = await browser.newPage({
    viewport,
    hasTouch: viewport.width < 500,
    isMobile: viewport.width < 500,
  });
  try {
    await page.goto(`http://127.0.0.1:${server.port}${urlPath}`, { waitUntil: "load", timeout: 45000 });
    await page.waitForFunction(
      () => document.body?.dataset.full === "1" && document.getElementById("dq") && document.getElementById("gq"),
      { timeout: 30000 },
    );
    await page.locator("#instLbl").click({ force: true });
    await page.locator("#dq").fill("");
    await page.locator("#dq").type("McDonald's", { delay: 10 });
    await page.waitForFunction(
      () => [...document.querySelectorAll("#list li[data-id]")].some((el) => el.dataset.id === "wikidata:Q38076"),
      { timeout: 15000 },
    );
    await page.locator('#list li[data-id="wikidata:Q38076"]').first().click();
    await page.waitForFunction(
      () => (document.getElementById("instSum")?.textContent || "").includes("McDonald"),
      { timeout: 10000 },
    );
    await page.waitForTimeout(300);
    const field = await page.evaluate(() => {
      const gq = document.getElementById("gq");
      const box = gq.getBoundingClientRect();
      return { w: Math.round(box.width), h: Math.round(box.height), inst: document.getElementById("instSum")?.textContent || "" };
    });
    assert.ok(field.w > 40 && field.h > 8, name + " place field stays collapsed " + JSON.stringify(field));
    await page.locator("#gq").click();
    await page.waitForFunction(() => document.body.classList.contains("geofs"), { timeout: 5000 });
    await page.locator("#gq").fill("");
    await page.locator("#gq").type("Indiana", { delay: 12 });
    await page.locator("#gq").press("Enter");
    await page.waitForFunction(
      () => /Indiana/.test(document.getElementById("gq")?.placeholder || ""),
      { timeout: 8000 },
    );
    const picked = await page.evaluate(() => ({
      place: document.getElementById("gq")?.placeholder || "",
      inst: document.getElementById("instSum")?.textContent || "",
    }));
    assert.match(picked.place, /Indiana/, name + " place did not become Indiana");
    assert.match(picked.inst, /McDonald/, name + " institution did not stay McDonald's");
    console.log("PASS", name, picked);
  } finally {
    await browser.close();
    await server.close();
  }
}

await run(webkit, { width: 390, height: 844 }, "webkit-390", "/");
await run(chromium, { width: 1440, height: 900 }, "chromium-1440", "/?embed=1&rail=v5");
