// Top Directory search for a short floterial name finds the row.
// The institution filter still leaves floterials out.
// WebKit 390x844 and Chromium 1440x900.
import assert from "node:assert/strict";
import { webkit, chromium } from "playwright";
import { startServer } from "./udx_page.mjs";

async function run(browserType, viewport, name, path) {
  const server = await startServer();
  const browser = await browserType.launch();
  const page = await browser.newPage({
    viewport,
    hasTouch: viewport.width < 500,
    isMobile: viewport.width < 500,
  });
  try {
    const base = `http://127.0.0.1:${server.port}${path}`;
    await page.goto(base, { waitUntil: "load", timeout: 45000 });
    await page.waitForFunction(() => document.body?.dataset.full === "1" && document.getElementById("q"), { timeout: 30000 });
    await page.locator("#q").click({ force: true });
    await page.locator("#q").fill("Belknap 8");
    await page.locator("#q").dispatchEvent("input");
    await page.waitForFunction(
      () => [...document.querySelectorAll("#list li[data-id], #listExtra li[data-id]")].some((el) => el.dataset.id === "floterial:belknap8"),
      { timeout: 10000 },
    );
    await page.goto(base, { waitUntil: "load", timeout: 45000 });
    await page.waitForFunction(() => document.body?.dataset.full === "1" && document.getElementById("dq"), { timeout: 30000 });
    await page.locator("#instLbl").click({ force: true });
    await page.locator("#dq").fill("");
    await page.locator("#dq").type("Belknap 8", { delay: 10 });
    await page.waitForTimeout(800);
    const inst = await page.evaluate(() => [...document.querySelectorAll("#list li[data-id]")].map((el) => el.dataset.id || ""));
    assert.equal(inst.some((id) => id.startsWith("floterial:")), false, name + " institution filter listed a floterial: " + inst.join(","));
    console.log("PASS", name);
  } finally {
    await browser.close();
    await server.close();
  }
}

await run(webkit, { width: 390, height: 844 }, "webkit-390", "/");
await run(chromium, { width: 1440, height: 900 }, "chromium-1440", "/?embed=1&rail=v5");
