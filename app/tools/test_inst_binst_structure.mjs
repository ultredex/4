// FIX-88: #bInst opens the institution org-structure menu.
// Typing in the institution field still shows type-ahead matches.
// WebKit at 320x693 and 390x844. Local server, no Neon.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { webkit } from "playwright";
import { startServer } from "./udx_page.mjs";

const shots = process.env.INST_SHOT_DIR || "/opt/cursor/artifacts";
mkdirSync(shots, { recursive: true });

async function boot(page, url) {
  await page.goto(url, { waitUntil: "load", timeout: 45000 });
  await page.waitForFunction(
    () => document.body?.dataset.full === "1" && document.getElementById("bInst") && document.getElementById("instLbl"),
    { timeout: 40000 },
  );
}

async function pickStarbucks(page) {
  await page.locator("#instLbl").click({ force: true });
  await page.waitForTimeout(150);
  const dq = page.locator("#dq");
  await dq.fill("");
  await dq.type("Starbucks", { delay: 15 });
  await page.waitForFunction(
    () => [...document.querySelectorAll("#list li[data-id] .nm")].some((el) => (el.textContent || "").trim() === "Starbucks"),
    { timeout: 20000 },
  );
  await page.evaluate(() => {
    const li = [...document.querySelectorAll("#list li[data-id]")].find((el) => ((el.querySelector(".nm") || {}).textContent || "").trim() === "Starbucks");
    li?.click();
  });
  await page.waitForFunction(
    () => ((document.getElementById("instSum") || {}).innerText || "").includes("Starbucks"),
    { timeout: 10000 },
  );
  await page.waitForTimeout(400);
}

function menuSnap() {
  const btn = document.getElementById("bInst");
  const br = btn.getBoundingClientRect();
  const stack = [...document.querySelectorAll("#udxInstStack .udx-anc")].map((el) => (el.textContent || "").trim());
  const stackHidden = !document.getElementById("udxInstStack")
    || document.getElementById("udxInstStack").hidden
    || getComputedStyle(document.getElementById("udxInstStack")).display === "none";
  const groups = [...document.querySelectorAll("#list li[data-st]")].filter((el) => !el.hidden && getComputedStyle(el).display !== "none");
  const locs = [...document.querySelectorAll("#locList .lrow")].filter((el) => getComputedStyle(el).display !== "none" && el.getBoundingClientRect().height > 2);
  const kids = [...document.querySelectorAll("#list li[data-id]:not([data-self])")].filter((el) => !el.hidden && getComputedStyle(el).display !== "none");
  const panel = document.getElementById("panel").getBoundingClientRect();
  const mapHit = document.elementFromPoint(Math.round(innerWidth / 2), Math.round(innerHeight - 80));
  return {
    fltfs: document.body.classList.contains("fltfs"),
    structure: document.body.classList.contains("udx-inst-structure"),
    inline: document.body.classList.contains("udx-inline-inst"),
    typing: document.getElementById("instLbl").classList.contains("typing"),
    inst: ((document.getElementById("instSum") || {}).innerText || "").replace(/\s+/g, " ").trim(),
    dq: document.getElementById("dq")?.value || "",
    btnBg: getComputedStyle(btn).backgroundColor,
    btnStroke: getComputedStyle(btn.querySelector("svg")).stroke,
    btn: [Math.round(br.x), Math.round(br.y), Math.round(br.width), Math.round(br.height)],
    stack,
    stackHidden,
    groups: groups.slice(0, 8).map((el) => ({
      text: (el.innerText || "").replace(/\s+/g, " ").trim(),
      chev: !!el.querySelector(".dr") || /›|>/.test(el.innerText || ""),
      h: Math.round(el.getBoundingClientRect().height),
    })),
    locN: locs.length,
    locFirst: locs[0] ? (locs[0].innerText || "").replace(/\s+/g, " ").trim().slice(0, 70) : "",
    kidN: kids.length,
    kidFirst: kids[0] ? (kids[0].innerText || "").replace(/\s+/g, " ").trim().slice(0, 70) : "",
    panel: [Math.round(panel.top), Math.round(panel.bottom), Math.round(panel.height)],
    mapHit: mapHit ? (mapHit.id || mapHit.closest("#map") && "map" || mapHit.className || mapHit.tagName) : "",
  };
}

async function run(viewport, embed, name) {
  const server = await startServer();
  const browser = await webkit.launch({ headless: true });
  const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  try {
    const url = `http://127.0.0.1:${server.port}/${embed ? "?embed=1" : ""}`;
    await boot(page, url);
    if (!embed) {
      await page.evaluate(() => {
        document.getElementById("navDir")?.click();
        const g = document.getElementById("bGlobe");
        if (g && !g.classList.contains("on")) g.click();
      });
      await page.waitForTimeout(200);
    }

    await pickStarbucks(page);
    const picked = await page.evaluate(menuSnap);
    assert.equal(picked.inst.includes("Starbucks"), true, name + " pick kept Starbucks " + JSON.stringify(picked));
    assert.equal(picked.fltfs, false, name + " selection did not collapse the menu " + JSON.stringify(picked));

    const beforeBtn = picked.btn;
    await page.locator("#bInst").click({ force: true });
    await page.waitForFunction(
      () => document.body.classList.contains("udx-inst-structure") && document.body.classList.contains("fltfs"),
      { timeout: 8000 },
    );
    await page.waitForFunction(
      () => document.querySelectorAll("#list li[data-st]").length >= 3,
      { timeout: 15000 },
    );
    await page.waitForTimeout(500);
    const open = await page.evaluate(menuSnap);
    await page.screenshot({ path: `${shots}/fix88-${name}-structure.png` });

    assert.equal(open.fltfs, true, name + " structure menu closed " + JSON.stringify(open));
    assert.equal(open.structure, true, name + " missing structure mode " + JSON.stringify(open));
    assert.equal(open.typing, false, name + " structure menu is typing " + JSON.stringify(open));
    assert.equal(open.btnBg, "rgb(0, 0, 0)", name + " #bInst is not dark " + JSON.stringify(open));
    assert.equal(open.btnStroke, "rgb(255, 255, 255)", name + " #bInst icon is not white " + JSON.stringify(open));
    assert.deepEqual(open.btn, beforeBtn, name + " #bInst moved " + JSON.stringify({ beforeBtn, after: open.btn }));
    assert.equal(open.stackHidden, false, name + " hierarchy stack hidden " + JSON.stringify(open));
    assert.ok(open.stack.includes("Starbucks"), name + " institution row missing " + JSON.stringify(open.stack));
    assert.ok(open.stack[0] === "All" || open.stack.includes("Companies") || open.stack.includes("All"), name + " parent row missing " + JSON.stringify(open.stack));
    assert.equal(open.locN, 0, name + " flat locations showing " + JSON.stringify(open));
    assert.ok(open.groups.length >= 3, name + " state groupings missing " + JSON.stringify(open));
    assert.ok(open.groups.every((row) => row.chev), name + " grouping missing chevron " + JSON.stringify(open.groups));
    assert.equal(/Fairview Ave|Prattville|Legends Pkwy/.test(open.groups.map((g) => g.text).join(" ")), false, name + " location leaked into structure " + JSON.stringify(open.groups));
    assert.equal(String(open.mapHit).includes("map"), false, name + " map still visible " + open.mapHit);

    await page.locator("#bInst").click({ force: true });
    await page.waitForTimeout(300);
    const closed = await page.evaluate(menuSnap);
    assert.equal(closed.fltfs, false, name + " second tap did not collapse");
    await page.screenshot({ path: `${shots}/fix88-${name}-collapsed.png` });

    await page.locator("#instLbl").click({ force: true });
    await page.waitForTimeout(120);
    await page.locator("#dq").fill("");
    await page.locator("#dq").type("Starb", { delay: 20 });
    await page.waitForFunction(
      () => [...document.querySelectorAll("#list li[data-id] .nm")].some((el) => /Starbucks/.test(el.textContent || "")),
      { timeout: 15000 },
    );
    await page.waitForTimeout(300);
    const typed = await page.evaluate(() => ({
      dq: document.getElementById("dq")?.value || "",
      typing: document.getElementById("instLbl").classList.contains("typing"),
      names: [...document.querySelectorAll("#list li[data-id] .nm")].map((el) => (el.textContent || "").trim()).slice(0, 8),
      locN: document.querySelectorAll("#locList .lrow").length,
      groups: document.querySelectorAll("#list li[data-st]").length,
    }));
    await page.screenshot({ path: `${shots}/fix88-${name}-typeahead.png` });
    assert.equal(typed.dq, "Starb", name + " typed text " + typed.dq);
    assert.ok(typed.names.some((n) => /Starbucks/.test(n)), name + " type-ahead missing Starbucks " + JSON.stringify(typed));
    assert.equal(typed.groups, 0, name + " type-ahead showed structure groups " + JSON.stringify(typed));
    console.log("PASS", name, { openGroups: open.groups.length, typed: typed.names.slice(0, 4) });
  } finally {
    await browser.close();
    await server.close();
  }
}

await run({ width: 320, height: 693 }, true, "embed-320x693");
await run({ width: 390, height: 844 }, true, "embed-390x844");
await run({ width: 320, height: 693 }, false, "standalone-320x693");
await run({ width: 390, height: 844 }, false, "standalone-390x844");
