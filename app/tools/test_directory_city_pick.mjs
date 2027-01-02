// Picking a city government must keep that government row.
// Chicago, Houston, and Phoenix span more than one county and used to empty the list.
// WebKit 390x844 and Chromium 1440x900.
import assert from "node:assert/strict";
import { webkit, chromium } from "playwright";
import { startServer } from "./udx_page.mjs";

const CITIES = [
  ["Chicago city", "muni:place:1714000"],
  ["Houston city", "muni:place:4835000"],
  ["Phoenix city", "muni:place:0455000"],
  ["Philadelphia city", "muni:place:4260000"],
];

async function run(browserType, viewport, name, path) {
  const server = await startServer();
  const browser = await browserType.launch();
  const page = await browser.newPage({
    viewport,
    hasTouch: viewport.width < 500,
    isMobile: viewport.width < 500,
  });
  try {
    for (const [typed, id] of CITIES) {
      await page.goto(`http://127.0.0.1:${server.port}${path}`, { waitUntil: "load", timeout: 45000 });
      await page.waitForFunction(() => document.body?.dataset.full === "1" && document.getElementById("dq"), { timeout: 30000 });
      await page.locator("#instLbl").click({ force: true });
      await page.locator("#dq").fill("");
      await page.locator("#dq").type(typed, { delay: 8 });
      await page.waitForFunction(
        (want) => [...document.querySelectorAll("#list li[data-id]")].some((el) => el.dataset.id === want),
        id,
        { timeout: 15000 },
      );
      await page.locator(`#list li[data-id="${id}"]`).first().click();
      await page.waitForFunction(
        (want) => [...document.querySelectorAll("#list li[data-id]")].some((el) => el.dataset.id === want),
        id,
        { timeout: 8000 },
      );
      const snap = await page.evaluate((want) => ({
        inst: (document.getElementById("instSum")?.textContent || "").trim(),
        empty: /Nothing matches/.test(document.body.innerText || ""),
        place: document.getElementById("gq")?.placeholder || "",
        row: !!document.querySelector(`#list li[data-id="${want}"]`),
      }), id);
      assert.equal(snap.empty, false, name + " " + typed + " emptied the list");
      assert.equal(snap.row, true, name + " " + typed + " dropped the government row");
      assert.match(snap.place, /United States/, name + " " + typed + " changed the place");
    }
    console.log("PASS", name);
  } finally {
    await browser.close();
    await server.close();
  }
}

await run(webkit, { width: 390, height: 844 }, "webkit-390", "/");
await run(chromium, { width: 1440, height: 900 }, "chromium-1440", "/?embed=1&rail=v5");
