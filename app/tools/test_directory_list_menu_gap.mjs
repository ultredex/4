// FIX-87: Directory list and the open place menu meet the visible header.
// WebKit iPhone sizes 320x693 and 390x844. The All countries row sits on
// the All row, and an open place menu covers the map down to the place bar,
// including while the list is scrolled. A pick returns the one-line field
// and the same map box.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { webkit } from "playwright";
import { startServer } from "./udx_page.mjs";

const SHOTS = process.env.FIX87_SHOTS || "/opt/cursor/artifacts";
mkdirSync(SHOTS, { recursive: true });

const VIEWPORTS = [
  { width: 320, height: 693 },
  { width: 390, height: 844 },
];

function near(a, b, slack = 1) {
  return Math.abs(a - b) <= slack;
}

async function boot(page, url) {
  await page.goto(url, { waitUntil: "load", timeout: 45000 });
  await page.waitForFunction(
    () => document.body?.classList.contains("d096") && document.body.dataset.full === "1",
    { timeout: 30000 },
  );
}

async function openList(page) {
  const listOn = await page.evaluate(() => document.body.classList.contains("listv"));
  if (!listOn) await page.locator("#bGlobe").click({ force: true });
  await page.waitForFunction(
    () => document.body.classList.contains("listv") && [...document.querySelectorAll("#list li")].some((li) => /All countries/.test(li.innerText || "")),
    { timeout: 20000 },
  );
}

async function listGap(page) {
  return page.evaluate(() => {
    const all = document.getElementById("barGeo").getBoundingClientRect();
    const countries = [...document.querySelectorAll("#list li")].find((li) => /All countries/.test(li.innerText || ""));
    const head = document.getElementById("listHead");
    const headBox = head.getBoundingClientRect();
    const headStyle = getComputedStyle(head);
    return {
      allBottom: all.bottom,
      countriesTop: countries.getBoundingClientRect().top,
      gap: countries.getBoundingClientRect().top - all.bottom,
      headH: headBox.height,
      headDisplay: headStyle.display,
      headText: (head.innerText || "").trim(),
      buttons: ["bSearch", "bInst", "bGlobe"].map((id) => {
        const el = document.getElementById(id);
        if (!el) return { id, missing: true };
        const r = el.getBoundingClientRect();
        return { id, w: r.width, h: r.height, x: r.x, y: r.y };
      }),
    };
  });
}

async function mapBox(page) {
  return page.evaluate(() => {
    const r = document.getElementById("map").getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, height: r.height, width: r.width };
  });
}

async function menuCover(page) {
  return page.evaluate(() => {
    const header = document.getElementById("barGeo").getBoundingClientRect();
    const bar = document.getElementById("barBottom").getBoundingClientRect();
    const menu = document.getElementById("geofs").getBoundingClientRect();
    const map = document.getElementById("map");
    const mapVisible = getComputedStyle(map).visibility !== "hidden" && getComputedStyle(map).display !== "none";
    const samples = [];
    const xs = [8, Math.floor(innerWidth / 2), innerWidth - 8];
    const ys = [];
    for (let y = Math.ceil(header.bottom) + 1; y < Math.floor(bar.top) - 1; y += 12) ys.push(y);
    ys.push(Math.ceil(header.bottom) + 1, Math.floor(bar.top) - 2);
    for (const y of ys) {
      for (const x of xs) {
        const el = document.elementFromPoint(x, y);
        const id = el && (el.id || el.closest("#geofs, #barGeo, #barBottom, #barSearch, #map")?.id || el.tagName);
        const onMap = !!(el && (el.id === "map" || el.closest("#map")));
        samples.push({ x, y, id, onMap });
      }
    }
    const mapHits = samples.filter((s) => s.onMap);
    return {
      headerBottom: header.bottom,
      barTop: bar.top,
      menuTop: menu.top,
      menuBottom: menu.bottom,
      topGap: menu.top - header.bottom,
      bottomGap: bar.top - menu.bottom,
      mapVisible,
      mapHits: mapHits.length,
      sample: mapHits[0] || null,
      fieldH: document.getElementById("gq").getBoundingClientRect().height,
      fieldLines: document.getElementById("gq").getClientRects().length,
    };
  });
}

async function runViewport(browser, base, viewport) {
  const tag = `${viewport.width}x${viewport.height}`;
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await boot(page, `${base}/?embed=1`);
    const buttonsBefore = await page.evaluate(() => ["bSearch", "bInst", "bGlobe"].map((id) => {
      const r = document.getElementById(id).getBoundingClientRect();
      return { id, w: r.width, h: r.height, x: r.x, y: r.y };
    }));

    await openList(page);
    const gap = await listGap(page);
    await page.screenshot({ path: `${SHOTS}/fix87-list-${tag}.png` });
    assert.ok(near(gap.countriesTop, gap.allBottom), `${tag} All countries top ${gap.countriesTop} != All bottom ${gap.allBottom} (gap ${gap.gap})`);
    assert.ok(gap.headH <= 1 || gap.headDisplay === "none" || gap.headText, `${tag} empty list head still has height ${gap.headH}`);
    if (!gap.headText) {
      assert.equal(gap.headDisplay, "none", `${tag} empty list head stays displayed`);
      assert.ok(gap.headH <= 1, `${tag} empty list head height ${gap.headH}`);
    }

    await page.locator("#bGlobe").click({ force: true });
    await page.waitForFunction(() => !document.body.classList.contains("listv"), { timeout: 5000 });
    const mapBefore = await mapBox(page);
    const fieldBefore = await page.evaluate(() => {
      const r = document.getElementById("gq").getBoundingClientRect();
      return { h: r.height, placeholder: document.getElementById("gq").placeholder };
    });

    await page.locator("#gq").click({ force: true });
    await page.waitForFunction(() => document.body.classList.contains("geofs") && document.querySelector("#geofs li"), { timeout: 8000 });
    const open = await menuCover(page);
    await page.screenshot({ path: `${SHOTS}/fix87-menu-${tag}.png` });
    assert.ok(near(open.menuTop, open.headerBottom), `${tag} menu top ${open.menuTop} != header bottom ${open.headerBottom}`);
    assert.ok(near(open.menuBottom, open.barTop), `${tag} menu bottom ${open.menuBottom} != place bar top ${open.barTop}`);
    assert.equal(open.mapHits, 0, `${tag} map visible while menu open: ${JSON.stringify(open.sample)}`);

    await page.evaluate(() => {
      const ol = document.querySelector("#geofs ol") || document.getElementById("geofs");
      ol.scrollTop = 240;
    });
    await page.waitForTimeout(150);
    const scrolled = await menuCover(page);
    await page.screenshot({ path: `${SHOTS}/fix87-menu-scrolled-${tag}.png` });
    assert.ok(near(scrolled.menuTop, scrolled.headerBottom), `${tag} scrolled menu top gap`);
    assert.ok(near(scrolled.menuBottom, scrolled.barTop), `${tag} scrolled menu bottom gap`);
    assert.equal(scrolled.mapHits, 0, `${tag} map visible while menu scrolled: ${JSON.stringify(scrolled.sample)}`);

    await page.locator("#geofs li").filter({ hasText: "Alabama" }).first().click();
    await page.waitForFunction(() => !document.body.classList.contains("geofs"), { timeout: 8000 });
    await page.waitForTimeout(300);
    const mapAfter = await mapBox(page);
    const picked = await page.evaluate(() => {
      const gq = document.getElementById("gq");
      const r = gq.getBoundingClientRect();
      const bar = document.getElementById("barBottom").getBoundingClientRect();
      return {
        h: r.height,
        barH: bar.height,
        text: (gq.value || gq.placeholder || "").trim(),
        geofs: document.body.classList.contains("geofs"),
      };
    });
    await page.screenshot({ path: `${SHOTS}/fix87-picked-${tag}.png` });
    assert.equal(picked.geofs, false, `${tag} menu stayed open after the pick`);
    assert.ok(picked.barH <= 56, `${tag} place bar grew to ${picked.barH}`);
    assert.ok(picked.h <= fieldBefore.h + 1, `${tag} place field grew from ${fieldBefore.h} to ${picked.h}`);
    assert.match(picked.text, /Alabama/, `${tag} pick did not land in the field`);
    assert.ok(near(mapAfter.top, mapBefore.top) && near(mapAfter.bottom, mapBefore.bottom) && near(mapAfter.height, mapBefore.height) && near(mapAfter.width, mapBefore.width), `${tag} map box changed ${JSON.stringify({ mapBefore, mapAfter })}`);

    const buttonsAfter = await page.evaluate(() => ["bSearch", "bInst", "bGlobe"].map((id) => {
      const el = document.getElementById(id);
      if (!el) return { id, missing: true };
      const r = el.getBoundingClientRect();
      return { id, w: r.width, h: r.height, x: r.x, y: r.y };
    }));
    for (const before of buttonsBefore) {
      const after = buttonsAfter.find((b) => b.id === before.id);
      if (!after || after.missing) continue;
      assert.ok(near(after.w, before.w) && near(after.h, before.h), `${tag} ${before.id} size changed`);
    }
    assert.equal(errors.length, 0, `${tag} page errors: ${errors.join(" | ")}`);
    console.log(`ok ${tag} list gap ${gap.gap.toFixed(2)} menu ${open.topGap.toFixed(2)}/${open.bottomGap.toFixed(2)}`);
  } finally {
    await context.close();
  }
}

const server = await startServer();
const browser = await webkit.launch({ headless: true });
try {
  const base = `http://127.0.0.1:${server.port}`;
  for (const viewport of VIEWPORTS) await runViewport(browser, base, viewport);
} finally {
  await browser.close();
  await server.close();
}
