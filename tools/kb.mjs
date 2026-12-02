#!/usr/bin/env node
// Studio knowledge-base CLI (zero dependencies).
//   node tools/kb.mjs search "<free text>" [--tags a,b] [--category Web] [--limit 10]
//   node tools/kb.mjs list
//   node tools/kb.mjs add <entry.json>         copy + validate an entry into the KB
//   node tools/kb.mjs validate                 check every entry and the asset registry
//   node tools/kb.mjs assets [--commercial] [--tags a,b]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ENTRIES = path.join(ROOT, "intelligence/visual-knowledge/entries");
const LESSONS = path.join(ROOT, "intelligence/lessons-learned");
const REGISTRY = path.join(ROOT, "assets/registry.json");

const CATEGORIES = ["Web", "3D", "Video", "Game", "Motion", "Experimental"];
const REQUIRED = ["id", "title", "category", "style", "quality", "source", "analysis", "key_insight", "added"];
const ASSET_REQUIRED = ["id", "file", "category", "license", "commercial_use", "source"];

const args = process.argv.slice(2);
const cmd = args[0];
const flag = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? (args[i + 1] ?? true) : undefined; };
const positional = args.slice(1).filter((a, i, arr) => !a.startsWith("--") && !(arr[i - 1] || "").startsWith("--"));

function loadEntries() {
  if (!fs.existsSync(ENTRIES)) return [];
  return fs.readdirSync(ENTRIES).filter((f) => f.endsWith(".json")).map((f) => {
    const file = path.join(ENTRIES, f);
    try { return { ...JSON.parse(fs.readFileSync(file, "utf8")), _file: path.relative(ROOT, file) }; }
    catch (e) { return { _file: path.relative(ROOT, file), _error: e.message }; }
  });
}
function loadLessons() {
  if (!fs.existsSync(LESSONS)) return [];
  return fs.readdirSync(LESSONS).filter((f) => f.endsWith(".md") && !f.startsWith("_")).map((f) => {
    const text = fs.readFileSync(path.join(LESSONS, f), "utf8");
    return { id: f.replace(/\.md$/, ""), title: (text.match(/^#\s+(.+)$/m) || [, f])[1], text, _file: path.relative(ROOT, path.join(LESSONS, f)), kind: "lesson" };
  });
}
const lc = (v) => (Array.isArray(v) ? v.join(" ") : typeof v === "object" && v ? Object.values(v).join(" ") : String(v ?? "")).toLowerCase();

function validateEntry(e) {
  const errs = [];
  if (e._error) return [`parse error: ${e._error}`];
  for (const k of REQUIRED) if (e[k] === undefined || e[k] === "") errs.push(`missing "${k}"`);
  if (e.category && !CATEGORIES.includes(e.category)) errs.push(`category must be one of ${CATEGORIES.join("/")}`);
  if (e.style && !Array.isArray(e.style)) errs.push(`"style" must be an array`);
  if (e.source && typeof e.source === "object" && !e.source.type) errs.push(`source.type required (web|studio-project|studio-experiment|book|film)`);
  return errs;
}

function score(entry, terms, tags) {
  const hay = { title: lc(entry.title), tags: lc([...(entry.style || []), ...(entry.tags || []), entry.category, entry.quality]), body: lc(entry.analysis) + " " + lc(entry.key_insight) + " " + lc(entry.text) + " " + lc(entry.techniques) };
  let s = 0;
  for (const t of terms) { if (hay.title.includes(t)) s += 3; if (hay.tags.includes(t)) s += 2; if (hay.body.includes(t)) s += 1; }
  for (const t of tags) { if (hay.tags.includes(t)) s += 4; else return 0; }
  if (entry.status === "deprecated") s *= 0.2;
  return s;
}

switch (cmd) {
  case "search": {
    const terms = positional.join(" ").toLowerCase().split(/[\s,]+/).filter(Boolean);
    const tags = flag("tags") ? String(flag("tags")).toLowerCase().split(",") : [];
    const cat = flag("category");
    const limit = Number(flag("limit") || 10);
    let pool = [...loadEntries(), ...loadLessons()].filter((e) => !e._error);
    if (cat) pool = pool.filter((e) => String(e.category).toLowerCase() === String(cat).toLowerCase());
    const hits = pool.map((e) => ({ e, s: terms.length || tags.length ? score(e, terms, tags) : 1 })).filter((h) => h.s > 0).sort((a, b) => b.s - a.s).slice(0, limit);
    if (!hits.length) { console.log("No matches. Consider /research to grow the knowledge base."); break; }
    for (const { e, s } of hits) {
      console.log(`\n[${s.toFixed(1)}] ${e.title}  (${e.kind || e.category}${e.style ? " · " + e.style.join("/") : ""})`);
      console.log(`    ${e._file}`);
      if (e.key_insight) console.log(`    → ${e.key_insight}`);
    }
    break;
  }
  case "list": {
    for (const e of loadEntries()) console.log(`${e.id ?? "?"}\t${e.category ?? "?"}\t${(e.style || []).join("/")}\t${e.title ?? e._file}`);
    break;
  }
  case "add": {
    const src = positional[0];
    if (!src) { console.error("usage: kb.mjs add <entry.json>"); process.exit(1); }
    const entry = JSON.parse(fs.readFileSync(src, "utf8"));
    entry.added ||= new Date().toISOString().slice(0, 10);
    const errs = validateEntry(entry);
    if (errs.length) { console.error("Invalid entry:\n - " + errs.join("\n - ")); process.exit(1); }
    const dest = path.join(ENTRIES, `${entry.id}.json`);
    if (fs.existsSync(dest)) { console.error(`Entry ${entry.id} already exists. Edit it instead of duplicating.`); process.exit(1); }
    fs.writeFileSync(dest, JSON.stringify(entry, null, 2) + "\n");
    console.log(`Added ${path.relative(ROOT, dest)}`);
    break;
  }
  case "validate": {
    let bad = 0; const ids = new Set();
    const entries = loadEntries();
    for (const e of entries) {
      const errs = validateEntry(e);
      if (e.id && ids.has(e.id)) errs.push(`duplicate id ${e.id}`);
      ids.add(e.id);
      if (errs.length) { bad++; console.log(`✗ ${e._file}\n   - ${errs.join("\n   - ")}`); }
    }
    let assets = [];
    if (fs.existsSync(REGISTRY)) {
      assets = JSON.parse(fs.readFileSync(REGISTRY, "utf8")).assets || [];
      for (const a of assets) {
        const miss = ASSET_REQUIRED.filter((k) => a[k] === undefined || a[k] === "");
        if (miss.length) { bad++; console.log(`✗ asset ${a.id ?? "?"}: missing ${miss.join(", ")}`); }
        if (a.commercial_use === true && /unknown|不明/i.test(String(a.license))) { bad++; console.log(`✗ asset ${a.id}: commercial_use=true but license unknown`); }
      }
    }
    console.log(`${entries.length} entries, ${assets.length} assets, ${bad} problem(s).`);
    process.exit(bad ? 1 : 0);
  }
  case "assets": {
    const reg = fs.existsSync(REGISTRY) ? JSON.parse(fs.readFileSync(REGISTRY, "utf8")).assets || [] : [];
    const tags = flag("tags") ? String(flag("tags")).toLowerCase().split(",") : [];
    const rows = reg.filter((a) => (!flag("commercial") || a.commercial_use === true) && tags.every((t) => lc(a.tags).includes(t)));
    for (const a of rows) console.log(`${a.id}\t${a.category}\t${a.license}\tcommercial=${a.commercial_use}\t${a.file}`);
    console.log(`${rows.length} asset(s).`);
    break;
  }
  default:
    console.log("Commands: search | list | add | validate | assets   (see header of tools/kb.mjs)");
}
