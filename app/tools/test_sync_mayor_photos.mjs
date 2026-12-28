
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, copyFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";

const here = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), "mayor-sync-"));
const put = (p, data) => {
  const path = join(tmp, p);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof data === "object" && !Buffer.isBuffer(data) ? JSON.stringify(data) : data);
};
const get = p => JSON.parse(readFileSync(join(tmp, p), "utf8"));
try {
  mkdirSync(join(tmp, "dir/app/tools"), { recursive: true });
  copyFileSync(join(here, "sync_mayor_candidates.mjs"), join(tmp, "dir/app/tools/sync_mayor_candidates.mjs"));
  const paths = ["/img/people/mayor/a.webp", "/people/governor/thumbs/b.webp", "/img/people/leg/nc/c.webp"];
  const images = paths.map((_, i) => {
    const b = Buffer.alloc(16);
    b.write("RIFF", 0, "ascii"); b.write("WEBP", 8, "ascii"); b[12] = i + 1;
    return b;
  });
  paths.forEach((p, i) => put("v4/v3/app/public" + p, images[i]));
  const people = [
    ["Alpha One", "Charlotte", "NC"],
    ["Beta Two", "Raleigh", "NC"],
    ["Gamma Three", "Durham", "NC"],
    ["Alpha One", "Durham", "NC"],
    ["Alpha One", "Charlotte", "SC"],
    ["Delta Four", "Greensboro", "NC"],
    ["Epsilon Five", "Asheville", "NC"],
    ["Zeta Six", "Wilmington", "NC"],
  ];
  put("v4/v3/app/public/local-contests/index.json", { id: "fixture", cities: people.map((_, i) => ({ file: i + ".json" })) });
  people.forEach(([name, city, state], i) => put("v4/v3/app/public/local-contests/" + i + ".json", {
    city, state, place_geoid: String(i + 1),
    years: { "2022": [{ office: "mayor", source_tier: "official", stage: "general", candidates: [{ name, votes: 1, winner: true }] }] },
  }));
  put("v4/v3/app/public/member-photos.json", { members: {} });
  put("dir/data/mayor-photo-review.json", { verified: [], blocked: [
    { name: "Zeta Six", city: "Wilmington", state: "NC", member: "X", photo_url: paths[0] },
  ] });
  put("dir/app/public/cand-photos.json", { v: 1, files: { unchanged: null } });
  const portrait = (i, path) => ({
    id: "p" + i, names: [people[i][0].toUpperCase()], city: people[i][1], state: people[i][2],
    photo_url: path, source_url: "https://example.org/source/" + i, license: "CC BY 4.0", credit_line: "Credit " + i,
  });
  const portraits = [
    portrait(0, paths[0]), portrait(1, paths[1]), portrait(2, paths[2]),
    { ...portrait(5, paths[0]), license: "CC BY-NC 4.0" },
    portrait(6, paths[1]), portrait(6, paths[2]),
    portrait(7, paths[0]),
  ];
  const save = () => put("v4/v3/app/public/mayor-photos.json", { portraits });
  save();
  const run = (...extra) => spawnSync(process.execPath, [join(tmp, "dir/app/tools/sync_mayor_candidates.mjs"), "--v4", join(tmp, "v4"), ...extra], { encoding: "utf8" });
  let r = run();
  assert.equal(r.status, 0, r.stderr);
  const rows = get("dir/app/public/mayor-candidates.json").rows;
  const man = get("dir/app/public/cand-photos.json");
  assert.deepEqual(man.files, { unchanged: null });
  assert.equal(rows.filter(x => x.th).length, 3);
  for (let i = 0; i < 3; i++) {
    const row = rows.find(x => x.n === people[i][0] && x.city === people[i][1] && x.st === people[i][2]);
    const sha = createHash("sha256").update(images[i]).digest("hex");
    assert.equal(row.th, paths[i]);
    assert.equal(row.photo_sha256, sha);
    assert.deepEqual(man.mayor.files[paths[i]], [sha, images[i].length, "webp"]);
    assert.deepEqual(readFileSync(join(tmp, "dir/app/public/img/cand/" + sha + ".webp")), images[i]);
    for (const k of ["source_url", "license", "credit_line"]) {
      assert.equal(row[k], portraits[i][k]);
      assert.equal(man.mayor.sources[paths[i]].attribution[0][k], portraits[i][k]);
    }
    assert.equal(row.psrc, portraits[i].source_url);
    assert.equal(row.lic, portraits[i].license);
    assert.equal(row.credit, portraits[i].credit_line);
  }
  r = run("--check");
  assert.equal(r.status, 0, r.stderr);
  portraits[0].photo_url = "/img/people/mayor/../../outside.webp";
  save();
  r = run("--check");
  assert.notEqual(r.status, 0);
  console.log("scoped mayor photo sync: ok");
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
