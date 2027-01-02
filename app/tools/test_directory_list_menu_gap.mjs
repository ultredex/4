// FIX-87: Directory list and the open place menu meet the visible header.
// WebKit 320x693, 390x844, and 1440x900. The All countries row sits on
// the All row, and an open place menu covers the map down to the measured
// place-bar top, including standalone, ?embed=1, the hosted slot, and a
// 34px bottom safe-area inset. A pick returns the one-line field and the
// same map box. Buttons stay put.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { webkit } from "playwright";
import { startServer } from "./udx_page.mjs";

const SHOTS = process.env.FIX87_SHOTS || "/opt/cursor/artifacts";
mkdirSync(SHOTS, { recursive: true });

const VIEWPORTS = [
  { width: 320, height: 693, mobile: true },
  { width: 390, height: 844, mobile: true },
  { width: 1440, height: 900, mobile: false },
];
const MODES = ["standalone", "embed", "slot"];
const SABS = [0, 34];

function near(a, b, slack = 0.5) {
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
    };
  });
}

async function mapBox(page) {
  return page.evaluate(() => {
    const r = document.getElementById("map").getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, height: r.height, width: r.width };
  });
}

async function buttons(page) {
  return page.evaluate(() => ["bSearch", "bInst", "bGlobe"].map((id) => {
    const el = document.getElementById(id);
    if (!el) return { id, missing: true };
    const r = el.getBoundingClientRect();
    return { id, w: r.width, h: r.height, x: r.x, y: r.y };
  }));
}

async function menuCover(page) {
  return page.evaluate(() => {
    const header = document.getElementById("barGeo").getBoundingClientRect();
    const bar = document.getElementById("barBottom").getBoundingClientRect();
    const menu = document.getElementById("geofs").getBoundingClientRect();
    const samples = [];
    const xs = [8, Math.floor(innerWidth / 2), innerWidth - 8];
    const ys = [];
    for (let y = Math.ceil(header.bottom) + 1; y < Math.floor(bar.top) - 1; y += 12) ys.push(y);
    ys.push(Math.ceil(header.bottom) + 1, Math.floor(bar.top) - 2);
    for (const y of ys) {
      for (const x of xs) {
        const el = document.elementFromPoint(x, y);
        const onMap = !!(el && (el.id === "map" || el.closest("#map")));
        samples.push({ x, y, onMap });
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
      mapHits: mapHits.length,
      sample: mapHits[0] || null,
    };
  });
}

async function forceSafeArea(page, sab) {
  if (!sab) return;
  await page.evaluate((n) => {
    document.documentElement.style.setProperty("--sat", "47px");
    document.documentElement.style.setProperty("--sab", n + "px");
  }, sab);
  await page.waitForTimeout(50);
}

async function openTarget(browser, base, viewport, mode) {
  const hostH = mode === "slot" ? viewport.height + 48 : viewport.height;
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: hostH },
    deviceScaleFactor: viewport.mobile ? 2 : 1,
    isMobile: viewport.mobile,
    hasTouch: viewport.mobile,
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  if (mode === "slot") {
    await page.setContent(`<!doctype html><iframe id="f" src="${base}/?embed=1" style="position:absolute;left:0;top:0;width:${viewport.width}px;height:${viewport.height}px;border:0"></iframe>`);
    const frame = page.frames().find((f) => f !== page.mainFrame());
    await frame.waitForFunction(
      () => document.body?.classList.contains("d096") && document.body.dataset.full === "1" && document.documentElement.classList.contains("udx-embed-slot"),
      { timeout: 30000 },
    );
    return { context, page: frame, host: page, errors };
  }
  await boot(page, mode === "embed" ? `${base}/?embed=1` : `${base}/`);
  return { context, page, host: page, errors };
}

async function runCase(browser, base, viewport, mode, sab) {
  const tag = `${viewport.width}x${viewport.height}-${mode}-sab${sab}`;
  const { context, page, host, errors } = await openTarget(browser, base, viewport, mode);
  try {
    await forceSafeArea(page, sab);
    const buttonsBefore = await buttons(page);

    if (mode === "embed" && sab === 0 && viewport.width === 320) {
      await openList(page);
      const gap = await listGap(page);
      await host.screenshot({ path: `${SHOTS}/fix87-list-${viewport.width}x${viewport.height}.png` });
      assert.ok(near(gap.countriesTop, gap.allBottom, 1), `${tag} All countries top ${gap.countriesTop} != All bottom ${gap.allBottom} (gap ${gap.gap})`);
      assert.ok(gap.headH <= 1 || gap.headDisplay === "none" || gap.headText, `${tag} empty list head still has height ${gap.headH}`);
      if (!gap.headText) {
        assert.equal(gap.headDisplay, "none", `${tag} empty list head stays displayed`);
        assert.ok(gap.headH <= 1, `${tag} empty list head height ${gap.headH}`);
      }
      await page.locator("#bGlobe").click({ force: true });
      await page.waitForFunction(() => !document.body.classList.contains("listv"), { timeout: 5000 });
    }

    const mapBefore = await mapBox(page);
    const fieldBefore = await page.evaluate(() => document.getElementById("gq").getBoundingClientRect().height);

    await page.locator("#gq").click({ force: true });
    await page.waitForFunction(() => document.body.classList.contains("geofs") && document.querySelector("#geofs li"), { timeout: 8000 });
    const open = await menuCover(page);
    if (sab === 0 && mode === "standalone") await host.screenshot({ path: `${SHOTS}/fix87-menu-${viewport.width}x${viewport.height}.png` });
    assert.ok(near(open.menuTop, open.headerBottom, 1), `${tag} menu top ${open.menuTop} != header bottom ${open.headerBottom}`);
    assert.ok(near(open.menuBottom, open.barTop), `${tag} menu bottom ${open.menuBottom} != place bar top ${open.barTop} (gap ${open.bottomGap})`);
    assert.equal(open.mapHits, 0, `${tag} map visible while menu open: ${JSON.stringify(open.sample)}`);

    await page.evaluate(() => {
      const ol = document.querySelector("#geofs ol") || document.getElementById("geofs");
      ol.scrollTop = 240;
    });
    await page.waitForTimeout(150);
    const scrolled = await menuCover(page);
    assert.ok(near(scrolled.menuTop, scrolled.headerBottom, 1), `${tag} scrolled menu top gap`);
    assert.ok(near(scrolled.menuBottom, scrolled.barTop), `${tag} scrolled menu bottom ${scrolled.menuBottom} != place bar top ${scrolled.barTop} (gap ${scrolled.bottomGap})`);
    assert.equal(scrolled.mapHits, 0, `${tag} map visible while menu scrolled: ${JSON.stringify(scrolled.sample)}`);

    if (mode === "standalone" && sab === 0) {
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
      await host.screenshot({ path: `${SHOTS}/fix87-picked-${viewport.width}x${viewport.height}.png` });
      assert.equal(picked.geofs, false, `${tag} menu stayed open after the pick`);
      assert.ok(picked.barH <= 56, `${tag} place bar grew to ${picked.barH}`);
      assert.ok(picked.h <= fieldBefore + 1, `${tag} place field grew from ${fieldBefore} to ${picked.h}`);
      assert.match(picked.text, /Alabama/, `${tag} pick did not land in the field`);
      assert.ok(near(mapAfter.top, mapBefore.top, 1) && near(mapAfter.bottom, mapBefore.bottom, 1) && near(mapAfter.height, mapBefore.height, 1) && near(mapAfter.width, mapBefore.width, 1), `${tag} map box changed ${JSON.stringify({ mapBefore, mapAfter })}`);
    } else {
      await host.keyboard.press("Escape");
      await page.waitForTimeout(100);
    }

    const buttonsAfter = await buttons(page);
    for (const before of buttonsBefore) {
      const after = buttonsAfter.find((b) => b.id === before.id);
      if (!after || after.missing || before.missing) continue;
      assert.ok(near(after.w, before.w) && near(after.h, before.h) && near(after.x, before.x) && near(after.y, before.y), `${tag} ${before.id} moved ${JSON.stringify({ before, after })}`);
    }
    assert.equal(errors.length, 0, `${tag} page errors: ${errors.join(" | ")}`);
    console.log(`ok ${tag} menu ${open.menuBottom.toFixed(2)} bar ${open.barTop.toFixed(2)} gap ${open.bottomGap.toFixed(2)}`);
    return { tag, menuBottom: open.menuBottom, barTop: open.barTop, bottomGap: open.bottomGap, topGap: open.topGap };
  } finally {
    await context.close();
  }
}

const server = await startServer();
const browser = await webkit.launch({ headless: true });
const rows = [];
try {
  const base = `http://127.0.0.1:${server.port}`;
  for (const viewport of VIEWPORTS) {
    for (const mode of MODES) {
      for (const sab of SABS) rows.push(await runCase(browser, base, viewport, mode, sab));
    }
  }
} finally {
  await browser.close();
  await server.close();
}
console.log(JSON.stringify(rows, null, 2));
