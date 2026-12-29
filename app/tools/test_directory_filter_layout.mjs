// Directory company pick, location rows, geo-out, wheel zoom, and ?dq=.
// WebKit 390x844 and Chromium 1440x900.
import assert from "node:assert/strict";
import { webkit, chromium } from "playwright";
import { startServer } from "./udx_page.mjs";

const MCD = "wikidata:Q38076";

async function boot(page, url) {
  await page.goto(url, { waitUntil: "load", timeout: 45000 });
  await page.waitForFunction(
    () => document.body?.classList.contains("d096") && document.getElementById("dq") && window.__map && document.body.dataset.full === "1",
    { timeout: 30000 },
  );
}

async function pickMcDonalds(page) {
  await page.locator("#instLbl").click({ force: true });
  await page.waitForTimeout(200);
  const dq = page.locator("#dq");
  await dq.fill("");
  await dq.type("McDonald's", { delay: 12 });
  await page.waitForFunction(
    () => [...document.querySelectorAll("#list li[data-id]")].some((el) => el.dataset.id === "wikidata:Q38076"),
    { timeout: 15000 },
  );
  await page.locator(`#list li[data-id="${MCD}"]`).first().click();
  await page.waitForFunction(
    () => (document.getElementById("instSum")?.textContent || "").includes("McDonald"),
    { timeout: 15000 },
  );
}

function rowStyle() {
  const rows = [...document.querySelectorAll("#locList .lrow")].filter((el) => el.getBoundingClientRect().height > 8).slice(0, 6);
  return rows.map((el) => {
    const th = el.querySelector(".th");
    const nm = el.querySelector(".nm");
    return {
      h: Math.round(el.getBoundingClientRect().height),
      padL: getComputedStyle(el).paddingLeft,
      thW: th ? Math.round(th.getBoundingClientRect().width) : 0,
      weight: nm ? getComputedStyle(nm).fontWeight : "",
      text: (el.innerText || "").replace(/\s+/g, " ").trim().slice(0, 40),
    };
  });
}

async function run(browserType, viewport, name) {
  const server = await startServer();
  const browser = await browserType.launch();
  const context = await browser.newContext({
    viewport,
    hasTouch: viewport.width < 500,
    isMobile: viewport.width < 500,
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const base = `http://127.0.0.1:${server.port}`;
  try {
    await boot(page, `${base}/?embed=1&rail=v5`);
    await pickMcDonalds(page);
    await page.waitForTimeout(600);

    await page.locator("#geoLbl").click({ force: true });
    await page.waitForTimeout(250);
    await page.locator("#gqBar").fill("");
    await page.locator("#gqBar").type("Indiana", { delay: 12 });
    await page.waitForTimeout(500);
    const typingPlace = await page.evaluate(() => {
      const inst = document.getElementById("instLbl");
      const sum = document.getElementById("instSum");
      return {
        inst: (sum?.textContent || "").trim(),
        vis: inst ? getComputedStyle(inst).visibility : "",
        parent: inst?.parentElement?.id || "",
        typed: document.getElementById("gqBar")?.value || "",
      };
    });
    assert.match(typingPlace.inst, /McDonald/, name + " typing a place keeps McDonald's on the top row");
    assert.equal(typingPlace.vis, "visible", name + " top-row company stays visible while the place field is open");
    assert.equal(typingPlace.parent, "barSearch", name + " company stays on the top search row while typing a place");
    assert.match(typingPlace.typed, /Indiana/, name + " second row is the place field");

    await page.locator("#gqBar").press("Enter");
    await page.waitForFunction(
      () => (document.getElementById("geoSum")?.textContent || "").trim() === "Indiana",
      { timeout: 8000 },
    );
    await page.waitForTimeout(400);

    const picked = await page.evaluate(() => ({
      inst: (document.getElementById("instSum")?.textContent || "").trim(),
      geo: (document.getElementById("geoSum")?.textContent || "").trim(),
      instParent: document.getElementById("instLbl")?.parentElement?.id || "",
      instVis: getComputedStyle(document.getElementById("instLbl")).visibility,
      rows: (() => {
        const rows = [...document.querySelectorAll("#locList .lrow")].filter((el) => el.getBoundingClientRect().height > 8).slice(0, 6);
        return rows.map((el) => {
          const th = el.querySelector(".th");
          const nm = el.querySelector(".nm");
          return {
            h: Math.round(el.getBoundingClientRect().height),
            thW: th ? Math.round(th.getBoundingClientRect().width) : 0,
            weight: nm ? getComputedStyle(nm).fontWeight : "",
          };
        });
      })(),
    }));
    assert.match(picked.inst, /McDonald/, name + " top row keeps McDonald's");
    assert.equal(picked.geo, "Indiana", name + " second row stays the place");
    assert.equal(picked.instParent, "barSearch", name + " company stays on the top search row");
    assert.equal(picked.instVis, "visible", name + " company name stays visible after the place is picked");
    assert.ok(picked.rows.length >= 3, name + " location rows render");
    for (const row of picked.rows) {
      assert.equal(row.h, 52, name + " aligned location row height " + JSON.stringify(row));
      assert.equal(row.thW, 30, name + " aligned small logo " + JSON.stringify(row));
      assert.ok(Number(row.weight) <= 500, name + " location name stays regular weight");
    }

    await page.locator("#bInst").click({ force: true });
    await page.waitForTimeout(400);
    const closed = await page.evaluate(() => {
      const rows = [...document.querySelectorAll("#locList .lrow")].filter((el) => el.getBoundingClientRect().height > 8).slice(0, 6);
      return {
        inst: (document.getElementById("instSum")?.textContent || "").trim(),
        geo: (document.getElementById("geoSum")?.textContent || "").trim(),
        rows: rows.map((el) => {
          const th = el.querySelector(".th");
          const nm = el.querySelector(".nm");
          return {
            h: Math.round(el.getBoundingClientRect().height),
            thW: th ? Math.round(th.getBoundingClientRect().width) : 0,
            weight: nm ? getComputedStyle(nm).fontWeight : "",
          };
        }),
      };
    });
    assert.match(closed.inst, /McDonald/, name + " closing the sheet keeps McDonald's on the top row");
    assert.equal(closed.geo, "Indiana", name + " closing the sheet keeps Indiana on the second row");
    assert.ok(closed.rows.length >= 3, name + " closed sheet still lists locations");
    for (const row of closed.rows) {
      assert.equal(row.h, 52, name + " closed sheet keeps aligned row height");
      assert.equal(row.thW, 30, name + " closed sheet keeps the small logo");
      assert.ok(Number(row.weight) <= 500, name + " closed sheet keeps regular name weight");
    }

    await page.locator("#bGlobe").click({ force: true });
    await page.waitForTimeout(300);
    await page.evaluate(() => window.__map.setView([39.5, -98.35], 4, { animate: false }));
    await page.waitForFunction(
      () => (document.getElementById("geoSum")?.textContent || "").trim() === "United States",
      { timeout: 8000 },
    );
    const zoomed = await page.evaluate(() => ({
      inst: (document.getElementById("instSum")?.textContent || "").trim(),
      geo: (document.getElementById("geoSum")?.textContent || "").trim(),
      profileHidden: document.getElementById("profile")?.hidden,
      h1: document.querySelector("#profile h1")?.textContent || "",
    }));
    assert.match(zoomed.inst, /McDonald/, name + " zoom-out keeps McDonald's");
    assert.equal(zoomed.geo, "United States", name + " zoom-out returns geo to United States");
    assert.equal(zoomed.profileHidden, true, name + " zoom-out does not open the United States place card");
    assert.equal(/United States/.test(zoomed.h1), false, name + " United States profile stays closed");

    await page.evaluate(() => window.__udxEt("country:us"));
    await page.waitForTimeout(500);
    const country = await page.evaluate(() => ({
      profileHidden: document.getElementById("profile")?.hidden,
      geo: (document.getElementById("geoSum")?.textContent || "").trim(),
      inst: (document.getElementById("instSum")?.textContent || "").trim(),
    }));
    assert.equal(country.profileHidden, true, name + " country:us with a company selected does not open the place card");
    assert.match(country.inst, /McDonald/, name + " country:us keeps the company");

    const wheel = await page.evaluate(() => {
      const map = window.__map;
      const root = map.getContainer();
      const r = root.getBoundingClientRect();
      const z0 = map.getZoom();
      root.dispatchEvent(new WheelEvent("wheel", {
        bubbles: true, cancelable: true, deltaY: -240,
        clientX: r.left + r.width / 2, clientY: r.top + r.height * 0.45,
      }));
      return { z0, z1: map.getZoom(), cursor: getComputedStyle(root).cursor, dragging: root.classList.contains("leaflet-dragging") };
    });
    assert.ok(wheel.z1 > wheel.z0 + 0.05, name + " wheel zoomed in: " + JSON.stringify(wheel));
    assert.equal(wheel.dragging, false, name + " grab cursor does not stick after wheel");
    assert.notEqual(wheel.cursor, "grabbing", name + " cursor is not stuck grabbing");

    if (viewport.width >= 900) {
      const box = await page.locator("#map").boundingBox();
      const zBefore = await page.evaluate(() => window.__map.getZoom());
      await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.45);
      await page.mouse.wheel(0, -240);
      await page.waitForTimeout(200);
      const wheeled = await page.evaluate(() => window.__map.getZoom());
      assert.ok(wheeled > zBefore + 0.05, name + " mouse wheel zooms the map");
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height * 0.45 + 20);
      await page.mouse.up();
      await page.mouse.move(box.x + 8, box.y + 8);
      const cursor = await page.evaluate(() => {
        const root = window.__map.getContainer();
        return { cursor: getComputedStyle(root).cursor, dragging: root.classList.contains("leaflet-dragging") };
      });
      assert.equal(cursor.dragging, false, name + " grab cursor releases after drag");
      assert.notEqual(cursor.cursor, "grabbing", name + " cursor is not stuck grabbing after drag");
    }

    await boot(page, `${base}/?embed=1&rail=v5&dq=McDonald`);
    await page.waitForFunction(
      () => (document.getElementById("dq")?.value || "").includes("McDonald")
        && [...document.querySelectorAll("#list li[data-id]")].some((el) => el.dataset.id === "wikidata:Q38076"),
      { timeout: 15000 },
    );
    const dqUrl = await page.evaluate(() => ({
      dq: document.getElementById("dq")?.value || "",
      srch: document.body.classList.contains("srchfs"),
      hits: [...document.querySelectorAll("#list li")].slice(0, 5).map((el) => (el.innerText || "").replace(/\s+/g, " ").trim()),
    }));
    assert.equal(dqUrl.dq, "McDonald", name + " ?dq= restores the institution field");
    assert.equal(dqUrl.srch, false, name + " ?dq= does not open general search");
    assert.ok(dqUrl.hits.some((t) => /McDonald's/.test(t) && /Company/.test(t)), name + " ?dq= lists McDonald's: " + JSON.stringify(dqUrl.hits));
    assert.equal(dqUrl.hits.some((t) => /McDonald County|McDonald borough/.test(t)), false, name + " ?dq= does not search places");

    assert.deepEqual(errors, [], name + " page errors");
    console.log("PASS", name, { wheel: wheel.z1 - wheel.z0, rows: closed.rows.length });
  } finally {
    await browser.close();
    await server.close();
  }
}

await run(webkit, { width: 390, height: 844 }, "webkit-390");
await run(chromium, { width: 1440, height: 900 }, "chromium-1440");
void rowStyle;
