import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { loadPins } from "./fetch_cand_photos.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const pub = join(root, "app/public");
const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const doc = read(join(pub, "mayor-candidates.json"));
const base = read(join(pub, "candidates.json"));
const review = read(join(root, "data/mayor-photo-review.json"));
const { man, mayor } = loadPins(pub);
const js = readFileSync(join(pub, "app.js"), "utf8");

assert.equal(doc.v, 1);
assert.equal(doc.people, doc.rows.length);
assert.ok(doc.rows.length >= 404);
const baseIds = new Set(base.rows.map((r) => r.id));
const ids = new Set();
for (const r of doc.rows) {
  assert.ok(!ids.has(r.id) && !baseIds.has(r.id), r.id);
  ids.add(r.id);
  assert.deepEqual(r.o, ["mayor"]);
  assert.equal(r.titles.length, 1);
  assert.ok(r.n && r.city && r.st && r.sf && r.years.length, r.id);
  assert.equal(r.latest, Math.max(...r.years));
  assert.match(r.srcn, /certified local-contests/);
  assert.equal(r.votes, undefined);
  if (r.th) {
    assert.match(r.lic, /^(public domain|pd|cc0|cc[ -]by(?:-sa)?)(?:$|[\s(-])/i, r.id);
    assert.ok(r.credit && r.psrc, r.id);
    const pin = mayor.files[r.th];
    assert.equal(pin[0], r.photo_sha256);
    const file = join(pub, "img/cand", pin[0] + "." + pin[2]);
    if (existsSync(file)) assert.equal(createHash("sha256").update(readFileSync(file)).digest("hex"), pin[0]);
  }
}
assert.equal(doc.with_thumb, doc.rows.filter((r) => r.th).length);
for (const b of review.blocked) {
  const r = doc.rows.find((x) => x.n === b.name && x.city === b.city && x.st === b.state);
  assert.ok(r, b.name);
  assert.notEqual(r.th, b.photo_url, "wrong-person photo for " + b.name);
}

const start = js.indexOf("var uvDoc=null");
const end = js.indexOf("var ut=[],Z,T=new Map", start);
assert.ok(start >= 0 && end > start);
const files = {
  "/candidates.json": base,
  "/cand-photos.json": man,
  "/img/cand/fallback.json": [],
  "/mayor-candidates.json": doc,
};
function context(data) {
  const box = {
    Pt: [], gt: true, Br: null, i: { view: "people", q: "", open: "" },
    k: null, To: false,
    A: async (u) => { if (!(u in data)) throw new Error("missing " + u); return structuredClone(data[u]); },
    console: { warn() {} },
  };
  vm.createContext(box);
  vm.runInContext(js.slice(start, end), box);
  return box;
}
const box = context(files);
await box.uvCands(true);
assert.equal(box.Pt.length, base.rows.length + doc.rows.length, "missing public-figures.json does not drop mayor rows");
box.uvApply();
assert.equal(box.Pt.length, base.rows.length + doc.rows.length, "applying twice does not duplicate rows");
for (const r of doc.rows) {
  const row = box.Pt.find((p) => p.i === r.id);
  const profile = await box.uvProf(r.id);
  assert.equal(profile.name, r.n);
  assert.equal(profile.dir, r.line);
  assert.equal(profile.sources[0].url, r.src);
  if (r.th) {
    const pin = mayor.files[r.th];
    assert.equal(row.th, "/img/cand/" + pin[0] + "." + pin[2]);
    assert.equal(profile.thumb.url, row.th);
    assert.equal(profile.thumb.license, r.lic);
    assert.equal(profile.thumb.attribution, r.credit);
  } else {
    assert.equal(row.th, null);
    assert.equal(profile.thumb, null);
  }
}
for (const r of base.rows.filter((x) => x.th)) {
  const row = box.Pt.find((p) => p.i === r.id);
  const unpinned = Object.prototype.hasOwnProperty.call(man.files, r.th) && man.files[r.th] === null;
  if (unpinned) assert.equal(row.th, null, r.n);
  else assert.match(row.th, /^\/img\/cand\/[a-f0-9]{64}\.(jpg|webp|png)$/, r.n);
}
const photo = doc.rows.find((r) => r.th);
const missing = context({ ...files, "/img/cand/fallback.json": [photo.th] });
await missing.uvCands(true);
assert.equal(missing.Pt.find((p) => p.i === photo.id).th, null);
assert.equal((await missing.uvProf(photo.id)).thumb, null);

const prepare = readFileSync(join(root, "deploy/prepare-worker-assets.sh"), "utf8");
assert.match(prepare, /mayor-candidates\.json/);
console.log("mayor candidates: " + doc.rows.length + " people, " + doc.with_thumb + " photos");
