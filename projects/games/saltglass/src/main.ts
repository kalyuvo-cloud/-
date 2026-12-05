import "@fontsource/im-fell-english/400.css";
import "@fontsource/im-fell-english/400-italic.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "./style.css";
import { ITEMS, EXPOSURE, EXPOSURE_NAME, SLOT_NAME, type Item, type Slot } from "./items";

const COLS = 5, ROWS = 4, CAP = 3200;
const SLOTS: Slot[] = ["hat", "coat", "right", "left", "charm"];
const STAT_NAME = { draw: "Draw", ward: "Ward", reach: "Reach", brine: "Brine" } as const;
type StatKey = keyof typeof STAT_NAME;
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;

// ---------- state ----------
const bag: (Item | null)[] = Array.from({ length: COLS * ROWS }, (_, i) => ITEMS[i] ?? null);
const equipped: Partial<Record<Slot, Item>> = { right: ITEMS.find((i) => i.id === "feather"), hat: ITEMS.find((i) => i.id === "hat"), coat: ITEMS.find((i) => i.id === "coat") };
let focus = 0, tab = 0, armed = -1, muted = false, plateFocus = 0, isle = 3;
const seen = new Set<string>();

// ---------- audio: paper, glass and water, all synthesised ----------
let ac: AudioContext | null = null;
function audio() { if (!ac) ac = new AudioContext(); if (ac.state === "suspended") ac.resume(); return ac; }
function noiseBurst(dur: number, freq: number, q: number, gain: number) {
  if (muted) return; const a = audio(), n = Math.floor(a.sampleRate * dur), b = a.createBuffer(1, n, a.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.4);
  const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  s.buffer = b; f.type = "bandpass"; f.frequency.value = freq; f.Q.value = q; g.gain.value = gain;
  s.connect(f).connect(g).connect(a.destination); s.start();
}
function chime(freq: number, gain = .05, dur = .9) {
  if (muted) return; const a = audio(), t = a.currentTime;
  for (const [m, k] of [[1, 1], [2.76, .35], [5.4, .12]] as const) {
    const o = a.createOscillator(), g = a.createGain(); o.frequency.value = freq * m; o.type = "sine";
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain * k, t + .006); g.gain.exponentialRampToValueAtTime(1e-4, t + dur / m ** .4);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur);
  }
}
const sfx = {
  move: () => noiseBurst(.05, 3200, 1.4, .05),
  page: () => noiseBurst(.22, 1400, .7, .09),
  equip: () => { noiseBurst(.08, 900, 1, .08); chime(659); },
  unequip: () => { noiseBurst(.08, 900, 1, .06); chime(494, .035); },
  arm: () => chime(311, .04, .4),
  discard: () => noiseBurst(.6, 500, .5, .07),
  deny: () => chime(220, .035, .3),
};

// ---------- tide-mark stat bar: a wavy line, filled to the value like water in a glass ----------
function tideBar(v: number, cmp?: number) {
  const w = 100, fill = (v / 10) * w;
  let wave = "M0 5";
  for (let x = 0; x <= fill; x += 2) wave += ` L${x} ${(5 + Math.sin(x * .55) * 1.3).toFixed(2)}`;
  const ghost = cmp !== undefined && cmp !== v ? `<line x1="${(cmp / 10) * w}" x2="${(cmp / 10) * w}" y1="0" y2="10" stroke="#eef4ff" stroke-width="1" stroke-dasharray="1.5 1.5" opacity=".8"/>` : "";
  return `<svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">
    <line x1="0" x2="100" y1="5" y2="5" stroke="rgb(238 244 255 / .2)" stroke-dasharray="1 3"/>
    <path d="${wave}" stroke="#eef4ff" stroke-width="1.6" fill="none" vector-effect="non-scaling-stroke"/>${ghost}</svg>`;
}
const dots = (n: number) => `<span class="dots" aria-hidden="true">${[0, 1, 2, 3].map((i) => `<i class="${i <= n ? "on" : ""}"></i>`).join("")}</span>`;

// ---------- render ----------
const grid = $("#grid"), detail = $("#detail"), equipEl = $("#equip");
function isEquipped(it: Item | null) { return !!it && equipped[it.slot]?.id === it.id; }

function renderGrid() {
  grid.innerHTML = "";
  for (let r = 0; r < ROWS; r++) {
    const row = document.createElement("div"); row.setAttribute("role", "row"); row.style.display = "contents";
    for (let c = 0; c < COLS; c++) {
      const i = r * COLS + c, it = bag[i], el = document.createElement("div");
      el.className = "cell" + (it ? "" : " is-empty") + (i === focus ? " is-focus" : "") + (isEquipped(it) ? " is-equipped" : "") + (i === armed ? " is-armed" : "");
      el.setAttribute("role", "gridcell"); el.dataset.i = String(i); el.tabIndex = i === focus ? 0 : -1;
      el.setAttribute("aria-selected", String(i === focus));
      el.setAttribute("aria-label", it ? `${it.name}, ${EXPOSURE_NAME[it.exposure]}${isEquipped(it) ? ", carried" : ""}${it.isNew && !seen.has(it.id) ? ", new" : ""}` : "Empty");
      if (it) el.innerHTML = it.svg + (it.isNew && !seen.has(it.id) ? `<span class="tag">new</span>` : "") + (isEquipped(it) ? `<span class="eq" aria-hidden="true"></span>` : "");
      row.append(el);
    }
    grid.append(row);
  }
  const n = bag.filter(Boolean).length;
  $("#count").textContent = `${n} / ${COLS * ROWS}`;
  const load = bag.reduce((s, it) => s + (it?.weight ?? 0), 0), ratio = Math.min(load / CAP, 1);
  $("#weightFill").style.transform = `scaleX(${ratio})`;
  $("#weightFill").parentElement!.classList.toggle("is-heavy", ratio > .85);
  $("#weightNum").textContent = `${(load / 1000).toFixed(2)} / ${(CAP / 1000).toFixed(1)} kg`;
}

function renderTotals() {
  const sum = { draw: 0, ward: 0, reach: 0, brine: 0 };
  for (const it of Object.values(equipped)) if (it) for (const k of Object.keys(sum) as StatKey[]) sum[k] += it.stats[k];
  $("#totals").innerHTML = (Object.keys(sum) as StatKey[]).map((k) => `<div><dt>${STAT_NAME[k]} <b>${sum[k]}</b></dt><dd>${tideBar(Math.min(10, sum[k] / 3))}</dd></div>`).join("");
}
function renderEquip() {
  renderTotals();
  equipEl.innerHTML = SLOTS.map((s) => {
    const it = equipped[s];
    return `<li class="slot${it ? " is-filled" : ""}" data-slot="${s}" tabindex="0" role="button" aria-label="${SLOT_NAME[s]}: ${it ? it.name + ". Enter to unequip" : "empty"}">
      <div class="slot__well">${it ? it.svg : ""}</div>
      <div><p class="slot__k">${SLOT_NAME[s]}</p><p class="slot__v${it ? "" : " is-empty"}">${it ? it.name : "—"}</p></div></li>`;
  }).join("");
}

function renderDetail(develop = true) {
  const it = bag[focus];
  if (!it) {
    detail.innerHTML = `<div class="detail__plate"></div><div class="detail__body"><p class="detail__ex">Unexposed</p><h3>An empty sleeve</h3><p class="lore">Paper waiting for a specimen. Find something on the tideline and lay it here in the sun.</p></div>`;
  } else {
    const cur = equipped[it.slot], same = cur?.id === it.id;
    const rows = (Object.keys(STAT_NAME) as StatKey[]).map((k) => {
      const v = it.stats[k], c = cur && !same ? cur.stats[k] : undefined, d = c === undefined ? 0 : v - c;
      const delta = d ? `<dd class="${d > 0 ? "up" : "down"}">${d > 0 ? "+" : "−"}${Math.abs(d)}</dd>` : `<dd>${v}</dd>`;
      return `<div class="stat"><dt>${STAT_NAME[k]}</dt><div class="tidebar">${tideBar(v, c)}</div>${delta}</div>`;
    }).join("");
    const cmpNote = cur && !same ? `<span>vs <b>${cur.name}</b></span>` : same ? `<span><b>Carried</b> · ${SLOT_NAME[it.slot]}</span>` : `<span>${SLOT_NAME[it.slot]} is free</span>`;
    detail.innerHTML = `<div class="detail__plate">${it.svg}</div>
      <div class="detail__body">
        <p class="detail__ex">${dots(it.exposure)}<b>${EXPOSURE_NAME[it.exposure]}</b> · exposed ${EXPOSURE[it.exposure]}</p>
        <h3>${it.name}</h3><p class="jp" lang="ja">${it.jp}</p>
        <p class="lore">${it.lore}</p>
        <dl class="stats" aria-label="Qualities${cur && !same ? `, compared with ${cur.name}` : ""}">${rows}</dl>
        <p class="detail__meta"><span>${SLOT_NAME[it.slot]}</span><span><b>${it.weight >= 1000 ? (it.weight / 1000).toFixed(1) + " kg" : it.weight + " g"}</b></span>${cmpNote}</p>
      </div>`;
    if (it.isNew) seen.add(it.id);
  }
  $("#actEquip").textContent = it && isEquipped(it) ? "Unequip" : "Equip";
  if (develop && !reduce) { detail.classList.remove("is-develop"); void detail.offsetWidth; detail.classList.add("is-develop"); }
}

function renderPlates() {
  const cell = (i: number, inner: string, cls = "") => `<figure class="plate${cls}${i === plateFocus ? " is-focus" : ""}" data-p="${i}" role="gridcell" tabindex="${i === plateFocus ? 0 : -1}" aria-selected="${i === plateFocus}">${inner}</figure>`;
  const plates = ITEMS.map((it, i) => cell(i, `${it.svg}<p>${it.name.split(" ").slice(-1)[0]}</p>`));
  for (let i = 0; i < 5; i++) plates.push(cell(ITEMS.length + i, `<svg viewBox="0 0 100 100"><rect x="20" y="20" width="60" height="60" fill="#fff"/></svg><p>Unprinted</p>`, " is-blank"));
  let rows = ""; for (let r = 0; r < plates.length; r += 5) rows += `<div role="row" style="display:contents">${plates.slice(r, r + 5).join("")}</div>`;
  $("#plates").innerHTML = rows;
  const it = ITEMS[plateFocus];
  $("#plateBig").innerHTML = it ? `${it.svg}<small>Plate ${String(plateFocus + 1).padStart(2, "0")} · exposed ${EXPOSURE[it.exposure]}</small><h3>${it.name}</h3><p>${it.lore}</p>` : `<small>Plate ${plateFocus + 1}</small><h3>Unprinted</h3><p>Paper waiting for a specimen.</p>`;
}

let toastT = 0;
function toast(msg: string) { const t = $("#toast"); t.textContent = msg; t.classList.add("is-on"); clearTimeout(toastT); toastT = window.setTimeout(() => t.classList.remove("is-on"), 1800); }

// ---------- actions ----------
function updateCells() {
  grid.querySelectorAll<HTMLElement>(".cell").forEach((el) => {
    const i = +el.dataset.i!, on = i === focus;
    el.classList.toggle("is-focus", on); el.classList.toggle("is-armed", i === armed);
    el.tabIndex = on ? 0 : -1; el.setAttribute("aria-selected", String(on));
  });
}
function announce(msg: string) { $("#sr").textContent = msg; }
function setFocus(i: number, sound = true) {
  if (i === focus) return;
  const wasArmed = armed >= 0; focus = i; armed = -1; if (sound) sfx.move();
  if (wasArmed) renderGrid(); else updateCells();
  renderDetail();
  const it = bag[i]; announce(it ? `${it.name}. ${EXPOSURE_NAME[it.exposure]}, ${SLOT_NAME[it.slot]}${isEquipped(it) ? ", carried" : ""}.` : "Empty sleeve.");
  (grid.querySelector(`[data-i="${i}"]`) as HTMLElement)?.focus({ preventScroll: true });
}
function move(dx: number, dy: number) {
  const c = (focus % COLS + dx + COLS) % COLS, r = (Math.floor(focus / COLS) + dy + ROWS) % ROWS;
  setFocus(r * COLS + c);
}
function pulse(slot: Slot) { const el = equipEl.querySelector(`[data-slot="${slot}"]`); el?.classList.add("is-pulse"); setTimeout(() => el?.classList.remove("is-pulse"), 700); }
function toggleEquip() {
  const it = bag[focus]; if (!it) { sfx.deny(); return; }
  if (isEquipped(it)) { delete equipped[it.slot]; sfx.unequip(); toast(`${it.name} returned to the satchel`); }
  else { const prev = equipped[it.slot]; equipped[it.slot] = it; sfx.equip(); toast(prev ? `${it.name} replaces ${prev.name}` : `${it.name} carried · ${SLOT_NAME[it.slot]}`); }
  armed = -1; renderEquip(); renderGrid(); renderDetail(false); pulse(it.slot);
  (grid.querySelector(`[data-i="${focus}"]`) as HTMLElement)?.focus({ preventScroll: true });
}
function discard() {
  const it = bag[focus]; if (!it) { sfx.deny(); return; }
  if (it.exposure === 3) { sfx.deny(); toast("Relics cannot be thrown back"); return; }
  if (armed !== focus) { armed = focus; sfx.arm(); renderGrid(); toast(`Press X again to return ${it.name} to the sea`); (grid.querySelector(`[data-i="${focus}"]`) as HTMLElement)?.focus({ preventScroll: true }); return; }
  const cell = grid.querySelector(`[data-i="${focus}"]`); cell?.classList.add("is-leaving"); sfx.discard();
  setTimeout(() => {
    if (isEquipped(it)) delete equipped[it.slot];
    bag[focus] = null; armed = -1; renderEquip(); renderGrid(); renderDetail(); toast(`${it.name} returned to the sea`);
    (grid.querySelector(`[data-i="${focus}"]`) as HTMLElement)?.focus({ preventScroll: true });
  }, reduce ? 0 : 480);
}

const tabs = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
function setTab(i: number, sound = true) {
  tab = (i + tabs.length) % tabs.length; document.body.dataset.tab = String(tab); if (sound) sfx.page();
  tabs.forEach((t, k) => {
    const on = k === tab; t.setAttribute("aria-selected", String(on)); t.tabIndex = on ? 0 : -1;
    const p = document.getElementById(t.getAttribute("aria-controls")!)!; p.hidden = !on; p.classList.toggle("is-active", on);
  });
  if (tab === 0) focusCell();
  if (tab === 2) setIsle(isle);
  if (tab === 1) ($("#plates").querySelector(`[data-p="${plateFocus}"]`) as HTMLElement)?.focus?.();
}

function cancel() { if (armed >= 0) { armed = -1; renderGrid(); toast("Kept"); focusCell(); } }
function focusCell() { (grid.querySelector(`[data-i="${focus}"]`) as HTMLElement)?.focus({ preventScroll: true }); }
function toggleSound() { muted = !muted; $("#actSound").textContent = muted ? "Sound off" : "Sound on"; toast(muted ? "Sound off" : "Sound on"); }
const PLATES = ITEMS.length + 5;
function setPlate(i: number) {
  plateFocus = Math.max(0, Math.min(PLATES - 1, i)); sfx.move(); renderPlates();
  const it = ITEMS[plateFocus];
  $("#plateNote").textContent = it ? `${it.name} — exposed ${EXPOSURE[it.exposure]}. ${it.lore}` : "An unprinted plate. It waits for a specimen.";
  announce(it ? `Plate ${plateFocus + 1}: ${it.name}` : `Plate ${plateFocus + 1}: unprinted`);
  const el = $("#plates").querySelector(`[data-p="${plateFocus}"]`) as HTMLElement; el?.focus({ preventScroll: true }); el?.scrollIntoView({ block: "nearest" });
}
const isles = [...document.querySelectorAll<SVGGElement>(".chart .isle")];
function setIsle(i: number) {
  isle = (i + isles.length) % isles.length; sfx.move();
  isles.forEach((g, k) => { g.classList.toggle("is-focus", k === isle); g.setAttribute("tabindex", k === isle ? "0" : "-1"); });
  $("#chartNote").textContent = isles[isle].dataset.note!; announce(isles[isle].textContent + ". " + isles[isle].dataset.note); isles[isle].focus({ preventScroll: true });
}
isles.forEach((g, i) => g.addEventListener("click", () => setIsle(i)));
$("#plates").addEventListener("click", (e) => { const el = (e.target as HTMLElement).closest<HTMLElement>(".plate"); if (el) setPlate(+el.dataset.p!); });
$("#btnSound").addEventListener("click", toggleSound);
grid.addEventListener("contextmenu", (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>(".cell"); if (!el) return; e.preventDefault();
  const i = +el.dataset.i!; if (i !== focus) setFocus(i, false); discard();
});
let pressT = 0;
grid.addEventListener("pointerdown", (e) => { if (e.pointerType !== "touch") return; const el = (e.target as HTMLElement).closest<HTMLElement>(".cell"); if (!el) return; pressT = window.setTimeout(() => { const i = +el.dataset.i!; if (i !== focus) setFocus(i, false); discard(); }, 550); });
grid.addEventListener("pointerup", () => clearTimeout(pressT)); grid.addEventListener("pointercancel", () => clearTimeout(pressT));
equipEl.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" && e.key !== " ") return; e.preventDefault(); e.stopPropagation();
  const s = (e.target as HTMLElement).closest<HTMLElement>(".slot")?.dataset.slot as Slot | undefined; const it = s && equipped[s]; if (!it) return;
  delete equipped[it.slot]; sfx.unequip(); toast(`${it.name} returned to the satchel`); renderEquip(); renderGrid(); renderDetail(false);
  (equipEl.querySelector(`[data-slot="${s}"]`) as HTMLElement)?.focus();
});
$("#journalPlate").innerHTML = ITEMS.find((i) => i.id === "flower")!.svg + `<figcaption>Sea-aster, forty minutes</figcaption>`;

// ---------- input ----------
addEventListener("keydown", (e) => {
  if ((e.target as HTMLElement).closest?.(".slot") && (e.key === "Enter" || e.key === " ")) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === "q") { setTab(tab - 1); return; }
  if (k === "e") { setTab(tab + 1); return; }
  if (k === "m") { toggleSound(); return; }
  if (tab === 1) {
    const d: Record<string, number> = { arrowleft: -1, a: -1, arrowright: 1, d: 1, arrowup: -5, w: -5, arrowdown: 5, s: 5 };
    if (d[k] !== undefined) { e.preventDefault(); setPlate(plateFocus + d[k]); } return;
  }
  if (tab === 2) {
    const d: Record<string, number> = { arrowleft: -1, a: -1, arrowup: -1, w: -1, arrowright: 1, d: 1, arrowdown: 1, s: 1 };
    if (d[k] !== undefined) { e.preventDefault(); setIsle(isle + d[k]); } return;
  }
  if (tab !== 0) return;
  const dir: Record<string, [number, number]> = { arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0], arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1] };
  if (dir[k]) { e.preventDefault(); move(...dir[k]); return; }
  if (k === "enter" || k === " ") { e.preventDefault(); toggleEquip(); return; }
  if (k === "x" || k === "delete" || k === "backspace") { e.preventDefault(); discard(); return; }
  if (k === "escape") cancel();
});
grid.addEventListener("click", (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>(".cell"); if (!el) return;
  const i = +el.dataset.i!; if (i === focus) toggleEquip(); else setFocus(i);
});
grid.addEventListener("dblclick", (e) => e.preventDefault());
equipEl.addEventListener("click", (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>(".slot"); if (!el) return;
  const s = el.dataset.slot as Slot, it = equipped[s]; if (!it) return;
  const i = bag.findIndex((b) => b?.id === it.id); if (i >= 0) setFocus(i);
});
tabs.forEach((t, i) => t.addEventListener("click", () => setTab(i)));

// Gamepad: d-pad / stick to move, A equip, X discard, bumpers for pages
let padPrev: boolean[] = [], padRepeat = 0;
function pollPad(t: number) {
  const p = navigator.getGamepads?.()[0];
  if (p) {
    const b = p.buttons.map((x) => x.pressed), edge = (i: number) => b[i] && !padPrev[i];
    if (edge(4)) setTab(tab - 1); if (edge(5)) setTab(tab + 1);
    if (tab === 1 || tab === 2) {
      const ax = p.axes[0] ?? 0, ay = p.axes[1] ?? 0;
      const d = b[14] || ax < -.5 ? -1 : b[15] || ax > .5 ? 1 : b[12] || ay < -.5 ? (tab === 1 ? -5 : -1) : b[13] || ay > .5 ? (tab === 1 ? 5 : 1) : 0;
      if (d && t > padRepeat) { tab === 1 ? setPlate(plateFocus + d) : setIsle(isle + d); padRepeat = t + 200; } if (!d) padRepeat = 0;
    }
    if (tab === 0) {
      if (edge(0)) toggleEquip(); if (edge(2)) discard(); if (edge(1)) cancel();
      const ax = p.axes[0] ?? 0, ay = p.axes[1] ?? 0;
      const dx = b[14] ? -1 : b[15] ? 1 : Math.abs(ax) > .5 ? Math.sign(ax) : 0;
      const dy = b[12] ? -1 : b[13] ? 1 : Math.abs(ay) > .5 ? Math.sign(ay) : 0;
      if ((dx || dy) && t > padRepeat) { move(dx, dy); padRepeat = t + 170; }
      if (!dx && !dy) padRepeat = 0;
    }
    padPrev = b;
  }
  requestAnimationFrame(pollPad);
}
addEventListener("gamepadconnected", () => { document.body.classList.add("has-pad"); $("#actEquip").dataset.pad = "A"; toast("Controller found · A carry · X discard · B cancel · LB/RB pages"); requestAnimationFrame(pollPad); });

// ---------- boot ----------
document.body.dataset.tab = "0";
Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1200))]).then(() => document.documentElement.classList.remove("fonts-pending"));
renderPlates(); renderEquip(); renderGrid(); renderDetail(false);
(grid.querySelector(`[data-i="${focus}"]`) as HTMLElement)?.focus({ preventScroll: true });
