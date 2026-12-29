// Regression test: expanding the Directory boundary menu (#lyrRow) must never
// shift the location-plotting "dots" button (#dexLyr / #dexLyrBtn) or the
// boundary toggle (#rail2 / #bLyr), including on narrow phones (<= 359px, e.g.
// iPhone Display Zoom 320x693 @ 3x = 960x2079) as well as 390x844 and 390x664.
// 0.0pt tolerance against both the closed state and the #bGlobe column.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startServer } from "./udx_page.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const app = readFileSync(join(here, "../public/app.js"), "utf8");
const css = readFileSync(join(here, "../public/app.css"), "utf8");

// Static guards: no :has(#lyrRow:not([hidden])) right-inset shift on #dexLyr or #rail2
assert.equal(
  app.includes(":has(#lyrRow:not([hidden])) #dexLyr{right:"),
  false,
  "app.js must not shift #dexLyr right when #lyrRow opens",
);
assert.equal(
  /#rail2:has\(#lyrRow:not\(\[hidden\]\)\)\s*\{\s*right:\s*calc\(4px/.test(css),
  false,
  "app.css must not shift #rail2 right when #lyrRow opens",
);

async function measure(page) {
  return page.evaluate(() => {
    const pick = (id) => {
      const el = document.getElementById(id);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        left: +r.left.toFixed(3),
        right: +r.right.toFixed(3),
        top: +r.top.toFixed(3),
        bottom: +r.bottom.toFixed(3),
        w: +r.width.toFixed(3),
        h: +r.height.toFixed(3),
        cx: +(r.left + r.width / 2).toFixed(3),
        cy: +(r.top + r.height / 2).toFixed(3),
      };
    };
    const lyrRow = document.getElementById("lyrRow");
    return {
      vw: innerWidth,
      lyrHidden: lyrRow ? lyrRow.hidden : null,
      dexLyr: pick("dexLyr"),
      dexLyrBtn: pick("dexLyrBtn"),
      rail2: pick("rail2"),
      bLyr: pick("bLyr"),
      bGlobe: pick("bGlobe"),
      lyrRow: pick("lyrRow"),
    };
  });
}

const server = await startServer();
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/opt/google/chrome/chrome",
  headless: true,
  args: ["--disable-gpu", "--no-first-run", "--no-default-browser-check", "--disable-dev-shm-usage"],
});

const cases = [
  { w: 320, h: 693, query: "?embed=1&rail=v5", label: "320x693 embed v5" },
  { w: 320, h: 693, query: "?embed=1", label: "320x693 embed v4" },
  { w: 320, h: 693, query: "", label: "320x693 standalone" },
  { w: 359, h: 740, query: "?embed=1&rail=v5", label: "359x740 embed v5" },
  { w: 390, h: 844, query: "?embed=1&rail=v5", label: "390x844 embed v5" },
  { w: 390, h: 664, query: "?embed=1&rail=v5", label: "390x664 embed v5" },
];

try {
  for (const c of cases) {
    const context = await browser.newContext({
      viewport: { width: c.w, height: c.h },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    try {
      await page.goto(`http://127.0.0.1:${server.port}/${c.query}`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => {
        const d = document.getElementById("dexLyrBtn");
        const b = document.getElementById("bLyr");
        const g = document.getElementById("bGlobe");
        return document.body?.dataset.ready === "1" && d && b && g &&
          d.getBoundingClientRect().width > 0 && b.getBoundingClientRect().width > 0 && g.getBoundingClientRect().width > 0;
      }, null, { timeout: 20000 });
      await page.waitForTimeout(300);

      const closed = await measure(page);
      assert.equal(closed.lyrHidden, true, c.label + " boundary row initially hidden");

      await page.locator("#bLyr").click();
      await page.waitForFunction(() => {
        const r = document.getElementById("lyrRow");
        return r && !r.hidden && r.getBoundingClientRect().width > 100;
      }, null, { timeout: 8000 });
      await page.waitForTimeout(200);

      const open = await measure(page);
      assert.equal(open.lyrHidden, false, c.label + " boundary row opened");

      // 0.0pt drift checks for #dexLyrBtn and #bLyr
      assert.equal(open.dexLyrBtn.cx, closed.dexLyrBtn.cx, `${c.label}: #dexLyrBtn cx drifted ${open.dexLyrBtn.cx - closed.dexLyrBtn.cx}pt`);
      assert.equal(open.dexLyrBtn.cy, closed.dexLyrBtn.cy, `${c.label}: #dexLyrBtn cy drifted ${open.dexLyrBtn.cy - closed.dexLyrBtn.cy}pt`);
      assert.equal(open.dexLyrBtn.w, closed.dexLyrBtn.w, `${c.label}: #dexLyrBtn width changed`);
      assert.equal(open.bLyr.cx, closed.bLyr.cx, `${c.label}: #bLyr cx drifted ${open.bLyr.cx - closed.bLyr.cx}pt`);
      assert.equal(open.bLyr.cy, closed.bLyr.cy, `${c.label}: #bLyr cy drifted ${open.bLyr.cy - closed.bLyr.cy}pt`);

      // Column alignment against #bGlobe
      assert.equal(closed.dexLyrBtn.cx, closed.bGlobe.cx, `${c.label} closed: #dexLyrBtn cx != #bGlobe cx`);
      assert.equal(open.dexLyrBtn.cx, open.bGlobe.cx, `${c.label} open: #dexLyrBtn cx != #bGlobe cx`);
      assert.equal(open.bLyr.cx, open.bGlobe.cx, `${c.label} open: #bLyr cx != #bGlobe cx`);

      // All 6 boundary buttons fit on screen (left >= 0)
      assert.ok(open.lyrRow.left >= 0, `${c.label}: #lyrRow overflows left edge (${open.lyrRow.left})`);

      console.log(`${c.label}: OK (cx=${open.dexLyrBtn.cx}, drift=0.0pt, lyrRow.left=${open.lyrRow.left})`);
    } finally {
      await context.close();
    }
  }
  console.log("test_dots_boundary_pin: all cases passed (0.0pt drift)");
} finally {
  await browser.close();
  await server.close();
}
