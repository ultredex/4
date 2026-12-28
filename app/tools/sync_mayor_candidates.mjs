#!/usr/bin/env node
// Sync displayed mayor winners and verified portraits from ge0r9b/v4.
//
//   node app/tools/sync_mayor_candidates.mjs --v4 /path/to/v4
//   node app/tools/sync_mayor_candidates.mjs --v4 /path/to/v4 --check
//
// --v4 accepts a ge0r9b/v4 checkout or its v3/app/public directory.
// v4's mayor-photos.json takes priority and matches state + city + name.
// Other new portraits are included only when data/mayor-photo-review.json records
// the identity, or the member-photos.json entry itself names the mayor's
// city and state (or has a seat "mayor:<ST>:<city>"). Name-only matches are
// reported for review and never attached automatically.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const pub = join(root, "app/public");
const V4_HOST = "https://v4a.ge0r9b.workers.dev";
const FIPS = {"AL":"01","AK":"02","AZ":"04","AR":"05","CA":"06","CO":"08","CT":"09","DE":"10","DC":"11","FL":"12","GA":"13","HI":"15","ID":"16","IL":"17","IN":"18","IA":"19","KS":"20","KY":"21","LA":"22","ME":"23","MD":"24","MA":"25","MI":"26","MN":"27","MS":"28","MO":"29","MT":"30","NE":"31","NV":"32","NH":"33","NJ":"34","NM":"35","NY":"36","NC":"37","ND":"38","OH":"39","OK":"40","OR":"41","PA":"42","RI":"44","SC":"45","SD":"46","TN":"47","TX":"48","UT":"49","VT":"50","VA":"51","WA":"53","WV":"54","WI":"55","WY":"56"};

const args = process.argv.slice(2);
let input = process.env.V4_PUBLIC;
let check = false;
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === "--v4") {
    input = args[++i];
    if (!input || input.startsWith("--")) throw new Error("--v4 needs a value");
  } else if (a.startsWith("--v4=")) input = a.slice(5);
  else if (a === "--check") check = true;
  else throw new Error("unknown argument " + a);
}
if (!input) throw new Error("pass --v4 <ge0r9b/v4 checkout or v3/app/public>");
const source = [resolve(input), resolve(input, "v3/app/public")].find((p) => existsSync(join(p, "local-contests/index.json")) && existsSync(join(p, "member-photos.json")));
if (!source) throw new Error("no local-contests/index.json and member-photos.json under " + input);

const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const norm = (s) => clean(s).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const slug = (s) => norm(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const personKey = (name, city, state) => JSON.stringify([name, city, state]);

function allowedLicense(l) {
  const v = clean(l).toLowerCase();
  if (v === "cc by 3.0 us") return true;
  if (/^(public domain|pd|pd-usgov(?:-[a-z]+)?|cc0)(?:$|[\s(])/.test(v)) return true;
  return /^cc[ -]by(?:-sa)?(?:\s+\d(?:\.\d)?)?(?:\s+\([^)]*\))?$/.test(v);
}

function imageExt(b) {
  if (!b) return "";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.length >= 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") return "webp";
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "png";
  return "";
}

function safeLocal(base, url) {
  if (typeof url !== "string" || !url.startsWith("/") || url.startsWith("//")) return null;
  const p = resolve(base, "." + decodeURIComponent(url.split("?")[0]));
  if (!p.startsWith(resolve(base) + sep)) throw new Error("unsafe photo path " + url);
  return p;
}

const index = read(join(source, "local-contests/index.json"));
const members = read(join(source, "member-photos.json")).members;
const review = read(join(root, "data/mayor-photo-review.json"));
const manifestPath = join(pub, "cand-photos.json");
const manifest = read(manifestPath);
const people = new Map();

for (const city of [...index.cities].sort((a, b) => a.file.localeCompare(b.file, "en"))) {
  const pack = read(join(source, "local-contests", city.file));
  for (const [year, contests] of Object.entries(pack.years || {})) {
    const rows = (contests || []).filter((c) => {
      if (!c || c.office !== "mayor") return false;
      const tier = String(c.source_tier || "").toLowerCase();
      const src = String(c.source || "").toLowerCase();
      return tier !== "ballotpedia" && !src.includes("ballotpedia") && (tier === "official" || tier === "academic_db");
    });
    if (!rows.length) continue;
    const general = rows.filter((c) => c.stage === "general" || c.kind === "regular");
    const contest = (general.length ? general : rows)[0];
    const list = [...(contest.candidates || [])].sort((a, b) => (+b.votes || 0) - (+a.votes || 0));
    const winner = list.find((c) => c && c.winner) || list[0];
    if (!winner || !winner.name) continue;
    const key = personKey(winner.name, pack.city, pack.state);
    if (!people.has(key)) people.set(key, { name: winner.name, city: pack.city, state: pack.state, geoid: pack.place_geoid, file: city.file, wins: [] });
    people.get(key).wins.push({ year: Number(year), winner, contest });
  }
}

const reviewed = new Map(review.verified.map((r) => [personKey(r.name, r.city, r.state), r]));
const blocked = new Map(review.blocked.map((r) => [personKey(r.name, r.city, r.state), r]));

function explicitMatch(id, m, p) {
  if (id === "mayor:" + p.geoid + ":" + slug(p.name)) return true;
  const sameName = [m.name, ...(Array.isArray(m.aka) ? m.aka : [])].some((n) => norm(n) === norm(p.name));
  if (!sameName) return false;
  if (m.city && m.state && norm(m.city) === norm(p.city) && clean(m.state).toUpperCase() === p.state &&
      (!m.office || norm(m.office) === "mayor")) return true;
  if (Array.isArray(m.seats)) {
    const seats = m.seats.map((s) => norm(s));
    if (seats.includes(norm("mayor:" + p.state + ":" + p.city)) || seats.includes(norm("mayor:" + p.geoid))) return true;
  }
  return false;
}

// Same name folding as v4's app/src/votes/mayor-photos.ts.
function foldMayorName(name) {
  return String(name || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[''\x60]/g, " ")
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .replace(/\b(jr|sr|ii|iii|iv|v)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}
const scopedKey = (state, city, name) => JSON.stringify([clean(state).toUpperCase(), clean(city).toLowerCase(), foldMayorName(name)]);
const scoped = new Map();
const scopedPath = join(source, "mayor-photos.json");
if (existsSync(scopedPath)) {
  const data = read(scopedPath);
  if (!data || !Array.isArray(data.portraits)) throw new Error("mayor-photos.json must contain a portraits array");
  for (const m of data.portraits) {
    if (!m || !clean(m.state) || !clean(m.city) || !Array.isArray(m.names) || !m.names.length || !m.photo_url)
      throw new Error("invalid scoped mayor portrait: " + JSON.stringify(m?.id ?? null));
    const url = m.photo_url;
    if (typeof url !== "string" || /[\s"'<>]/.test(url) || url.includes("..") || /ballotpedia/i.test(url) ||
        !((url.startsWith("/") && !url.startsWith("//")) || /^https:\/\//.test(url)))
      throw new Error("unsupported scoped mayor photo URL: " + url);
    if (url.startsWith("/")) safeLocal(source, url);
    for (const name of m.names) {
      if (!foldMayorName(name)) throw new Error("empty name in scoped mayor portrait " + m.id);
      const k = scopedKey(m.state, m.city, name);
      if (!scoped.has(k)) scoped.set(k, []);
      const list = scoped.get(k);
      if (!list.includes(m)) list.push(m);
    }
  }
}

const needsReview = [];
function choose(p) {
  const key = personKey(p.name, p.city, p.state);
  const bad = blocked.get(key);
  const label = clean(p.name) + " (" + p.city + ", " + p.state + ")";
  const matches = scoped.get(scopedKey(p.state, p.city, p.name)) || [];
  if (matches.length) {
    if (matches.length > 1) {
      needsReview.push(label + ": multiple scoped mayor photos");
      return null;
    }
    const m = matches[0];
    if (bad && (m.id === bad.member || m.photo_url === bad.photo_url)) {
      needsReview.push(label + ": blocked wrong-person photo");
      return null;
    }
    if (!allowedLicense(m.license)) {
      needsReview.push(label + ": license not allowed (" + (m.license || "none") + ")");
      return null;
    }
    if (!clean(m.credit_line) || !/^https:\/\//.test(clean(m.source_url))) {
      needsReview.push(label + ": photo credit or source missing");
      return null;
    }
    return { member: null, scoped: true, m };
  }
  const candidates = [];
  for (const [id, m] of Object.entries(members)) {
    if (!m || typeof m !== "object" || !m.photo_url) continue;
    if (explicitMatch(id, m, p)) candidates.push({ member: id, m });
  }
  const r = reviewed.get(key);
  if (candidates.length > 1) {
    needsReview.push(label + ": multiple city-specific photos");
    return null;
  }
  let chosen = candidates[0] || null;
  if (!chosen && r) {
    if (r.member) {
      const m = members[r.member];
      if (m && m.photo_url === r.photo_url && m.name === r.member_name) chosen = { member: r.member, m };
      else if (m && m.photo_url) needsReview.push(label + ": reviewed manifest photo changed");
    } else {
      chosen = {
        member: null,
        expectedSha: r.sha256,
        m: { name: r.name, photo_url: r.photo_url, license: r.license, credit_line: r.credit, source_url: r.source_url },
      };
    }
  }
  if (chosen && bad && (chosen.member === bad.member || chosen.m.photo_url === bad.photo_url)) chosen = null;
  if (!chosen) {
    const similar = Object.entries(members).filter(([id, m]) => m && m.photo_url &&
      [m.name, ...(Array.isArray(m.aka) ? m.aka : [])].some((n) => norm(n) === norm(p.name)) &&
      !(bad && (id === bad.member || m.photo_url === bad.photo_url)));
    if (similar.length) needsReview.push(label + ": name-only match " + similar.map(([id]) => id).join(", "));
    return null;
  }
  const m = chosen.m;
  if (!allowedLicense(m.license)) {
    needsReview.push(label + ": license not allowed (" + (m.license || "none") + ")");
    return null;
  }
  if (!clean(m.credit_line)) {
    needsReview.push(label + ": photo credit missing");
    return null;
  }
  return chosen;
}

async function download(url) {
  try {
    const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(30000), headers: { "User-Agent": "UltredexDirectory/1.0" } });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  }
}

const photoCache = new Map();
async function getPhoto(chosen) {
  const url = chosen.m.photo_url;
  if (!photoCache.has(url)) photoCache.set(url, (async () => {
    let body = null;
    let local = null;
    let urls = [];
    const congress = /^https:\/\/unitedstates\.github\.io\/images\/congress\/(?:225x275|450x550|original)\/([A-Z]\d{6})\.jpg$/.exec(url);
    const existing = congress && manifest.congress?.files?.[congress[1]];
    if (existing) {
      urls = ["https://unitedstates.github.io/images/congress/" + existing[3] + "/" + congress[1] + ".jpg"];
    } else if (url.startsWith("/") && !url.startsWith("//")) {
      local = url;
      const p = safeLocal(source, url);
      if (existsSync(p)) body = readFileSync(p);
      else if (chosen.scoped) throw new Error("scoped mayor photo missing locally: " + url);
      urls = [V4_HOST + url];
    } else if (/^https:\/\//.test(url)) {
      urls = [url];
    } else {
      throw new Error("unsupported photo URL " + url);
    }
    const prev = existing || manifest.mayor?.files?.[url];
    if (!body && prev) {
      const cached = join(pub, "img/cand", prev[0] + "." + prev[2]);
      if (existsSync(cached)) {
        const b = readFileSync(cached);
        if (sha256(b) === prev[0]) body = b;
      }
    }
    for (const u of urls) {
      if (body) break;
      body = await download(u);
    }
    const ext = imageExt(body);
    if (!ext) throw new Error("photo unavailable or unsupported: " + url);
    const sha = sha256(body);
    if (existing && sha !== existing[0]) throw new Error("existing Congress pin mismatch: " + url);
    return { sha, body, ext, local, urls, pin: [sha, body.length, ext] };
  })());
  const hit = await photoCache.get(url);
  if (chosen.expectedSha && hit.sha !== chosen.expectedSha) throw new Error("reviewed photo changed: " + url);
  return hit;
}

const sorted = [...people.values()].sort((a, b) =>
  clean(a.name).localeCompare(clean(b.name), "en") || a.state.localeCompare(b.state, "en") ||
  a.city.localeCompare(b.city, "en") || a.name.localeCompare(b.name, "en"));

const rows = [];
const files = {};
const sources = {};
const bodies = new Map();
const ids = new Set();
const choices = sorted.map((p) => choose(p));
let cursor = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  while (cursor < choices.length) {
    const c = choices[cursor++];
    if (c) await getPhoto(c);
  }
}));

for (let i = 0; i < sorted.length; i++) {
  const p = sorted[i];
  p.wins.sort((a, b) => a.year - b.year);
  const years = [...new Set(p.wins.map((w) => w.year))];
  const first = years[0], latest = years[years.length - 1];
  let id = "cand:mayor-" + p.geoid + "-" + slug(p.name);
  if (ids.has(id)) id += "-" + first;
  if (ids.has(id)) throw new Error("duplicate mayor id " + id);
  ids.add(id);
  if (!FIPS[p.state]) throw new Error("unknown state " + p.state);
  const span = first === latest ? String(first) : first + "–" + latest;
  const title = "Mayor of " + p.city + ", " + p.state + " (" + span + ")";
  const partyWin = [...p.wins].reverse().find((w) => w.winner.partyName || w.winner.party);
  const sourceNames = [...new Set(p.wins.map((w) => clean(w.contest.source)).filter(Boolean))];
  const row = {
    id,
    n: clean(p.name),
    st: p.state,
    sf: FIPS[p.state],
    city: p.city,
    geoid: p.geoid,
    years,
    latest,
    titles: [title],
    o: ["mayor"],
    line: title,
    al: [...new Set(["Mayor of " + p.city, "Mayor of " + p.city + ", " + p.state, "Mayor " + p.city + " " + p.state])],
    src: V4_HOST + "/local-contests/" + p.file,
    srcn: "Ultrevote v4 certified local-contests dataset (ge0r9b/v4): " + sourceNames.join("; "),
    contests: p.wins.map((w) => w.contest.contest_key),
  };
  if (partyWin) {
    row.party = partyWin.winner.party || null;
    row.party_label = partyWin.winner.partyName || partyWin.winner.party;
  }
  const unmarked = p.wins.filter((w) => !w.winner.winner).map((w) => w.year);
  if (unmarked.length) row.unmarked_years = unmarked;
  const c = choices[i];
  if (c) {
    const hit = await getPhoto(c);
    const url = c.m.photo_url;
    row.th = url;
    row.lic = clean(c.m.license);
    row.credit = clean(c.m.credit_line);
    row.psrc = c.m.source_url || (url.startsWith("/") ? V4_HOST + url : url);
    row.photo_sha256 = hit.sha;
    files[url] = hit.pin;
    const mirror = "https://ultredex-v4a.ge0r9b.workers.dev/img/cand/" + hit.sha + "." + hit.ext;
    if (!sources[url]) sources[url] = { ...(hit.local ? { path: hit.local } : {}), urls: [...new Set([...hit.urls, mirror])] };
    if (c.scoped) {
      row.source_url = clean(c.m.source_url);
      row.license = clean(c.m.license);
      row.credit_line = clean(c.m.credit_line);
      const attribution = {
        state: p.state, city: p.city, name: clean(p.name),
        source_url: row.source_url, license: row.license, credit_line: row.credit_line,
      };
      (sources[url].attribution ||= []).push(attribution);
    }
    bodies.set(hit.sha + "." + hit.ext, hit.body);
  }
  rows.push(row);
}

const sortObj = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));
const withPhoto = rows.filter((r) => r.th).length;
const doc = {
  v: 1,
  source_id: index.id,
  src: V4_HOST + "/local-contests/index.json",
  people: rows.length,
  with_thumb: withPhoto,
  without_thumb: rows.length - withPhoto,
  rows,
};
manifest.mayor = {
  n: Object.keys(files).length,
  ok: Object.keys(files).length,
  bytes: Object.values(files).reduce((s, p) => s + p[1], 0),
  files: sortObj(files),
  sources: sortObj(sources),
};
const mayorText = JSON.stringify(doc) + "\n";
const manifestText = JSON.stringify(manifest) + "\n";
const mayorPath = join(pub, "mayor-candidates.json");
for (const msg of needsReview) console.error("photo review: " + msg);
if (check) {
  const same = existsSync(mayorPath) && readFileSync(mayorPath, "utf8") === mayorText && readFileSync(manifestPath, "utf8") === manifestText;
  if (!same) throw new Error("mayor candidates are out of date; rerun without --check");
} else {
  mkdirSync(join(pub, "img/cand"), { recursive: true });
  for (const [name, body] of bodies) writeFileSync(join(pub, "img/cand", name), body);
  writeFileSync(mayorPath, mayorText);
  writeFileSync(manifestPath, manifestText);
}
console.log(JSON.stringify({ mayors: rows.length, withPhoto, uniquePhotos: bodies.size, needsReview: needsReview.length, check }));
