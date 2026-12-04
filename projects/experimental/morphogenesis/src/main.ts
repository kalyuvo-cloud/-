import "./style.css";
import { program, fullscreenTriangle, floatTarget, type Target } from "./gl";
import { INIT, SIM, DRAW } from "./shaders";

const $ = (id: string) => document.getElementById(id)!;
const canvas = $("dish") as HTMLCanvasElement;
const statusEl = $("status"), genEl = $("gen"), reticle = $("reticle"), pauseBtn = $("pause");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const SPECIES = ["Coral", "Labyrinth", "Mitosis", "Fingerprint"];
const say = (t: string) => (statusEl.textContent = t);

const gl = canvas.getContext("webgl2", { antialias: false, alpha: false });
if (!gl || !(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"))) {
  $("fallback").hidden = false;
  throw new Error("WebGL2 float render targets unavailable");
}
const draw = fullscreenTriangle(gl);
const init = program(gl, INIT), sim = program(gl, SIM), show = program(gl, DRAW);
const FACE = '800 200px "Bricolage Grotesque Variable"';
const fontReady = document.fonts.load(FACE).then(() => { if (!document.fonts.check(FACE)) console.warn("display face missing: seed falls back to system-ui"); }).catch(() => {});

// ---------------------------------------------------------------- dish (rebuilt when the screen shape changes)
let simW = 0, simH = 0, ping!: Target, pong!: Target, seedTex: WebGLTexture | null = null, territoryTex: WebGLTexture | null = null;
const dishSeed = [Math.random() * 6.28, Math.random() * 6.28];

function seedCanvas(blur = 0) {
  // drawn at 2x then downsampled by the GPU (no blur): keeps the typeface's character
  const c = document.createElement("canvas"); c.width = simW * 2; c.height = simH * 2;
  const x = c.getContext("2d")!, W = c.width, H = c.height;
  x.fillStyle = "#000"; x.fillRect(0, 0, W, H);
  const portrait = H > W;
  const lines = portrait ? ["MOR", "PHO", "GENE", "SIS"] : ["MORPHO", "GENESIS"];
  const font = (s: number) => `800 ${s}px "Bricolage Grotesque Variable", system-ui, sans-serif`;
  x.font = font(100);
  const widest = Math.max(...lines.map((l) => x.measureText(l).width));
  const size = Math.min((W * (portrait ? 0.86 : 0.74) * 100) / widest, (H * 0.74) / (lines.length * 0.86));
  if (blur) x.filter = `blur(${blur}px)`;
  x.font = font(size); x.fillStyle = "#fff"; x.textAlign = "center"; x.textBaseline = "middle";
  const lh = size * 0.86, top = H / 2 - ((lines.length - 1) * lh) / 2;
  lines.forEach((l, i) => x.fillText(l, W / 2, top + i * lh));
  return c;
}

function buildDish() {
  simW = Math.min(1024, Math.round(innerWidth * (innerWidth < 700 ? 0.9 : 0.5)));
  simH = Math.max(1, Math.round(simW * (innerHeight / innerWidth)));
  for (const t of [ping, pong]) if (t) { gl!.deleteTexture(t.tex); gl!.deleteFramebuffer(t.fbo); }
  ping = floatTarget(gl!, simW, simH); pong = floatTarget(gl!, simW, simH);
  const upload = (old: WebGLTexture | null, src: HTMLCanvasElement) => {
    if (old) gl!.deleteTexture(old);
    const t = gl!.createTexture()!;
    gl!.bindTexture(gl!.TEXTURE_2D, t);
    gl!.pixelStorei(gl!.UNPACK_FLIP_Y_WEBGL, true);
    gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, src);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR);
    return t;
  };
  seedTex = upload(seedTex, seedCanvas());
  territoryTex = upload(territoryTex, seedCanvas(Math.round(simW * 0.045)));
  resetDish();
}

function resetDish() {
  gl!.useProgram(init.p);
  gl!.activeTexture(gl!.TEXTURE0); gl!.bindTexture(gl!.TEXTURE_2D, seedTex);
  gl!.uniform1i(init.u("uSeed"), 0); gl!.uniform1f(init.u("uAspect"), simW / simH);
  for (const t of [ping, pong]) { gl!.bindFramebuffer(gl!.FRAMEBUFFER, t.fbo); gl!.viewport(0, 0, simW, simH); draw(); }
  iterations = 0; bornAt = now(); started = !reduce;
}

// ---------------------------------------------------------------- life clock
// The first moment is a type specimen; then life accelerates. Touching the dish wakes it at once.
// With reduced motion, growth waits until the visitor starts it (Space / a stroke).
const STEPS = reduce ? 2 : 12, HOLD = 2.5, RAMP = 6;
const now = () => performance.now() / 1000;
let bornAt = now(), started = !reduce, paused = false, iterations = 0, species = 0, saving = false;
const stepsNow = (t: number) => {
  if (paused || !started) return 0;
  const a = t - bornAt - HOLD; return a <= 0 ? 0 : Math.min(STEPS, Math.ceil((a / RAMP) * STEPS));
};
const wake = () => { started = true; bornAt = Math.min(bornAt, now() - HOLD - RAMP); };

// ---------------------------------------------------------------- input (pointer + keyboard reticle)
const brush = { down: false, from: [0, 0] as [number, number], to: [0, 0] as [number, number], pending: false };
const toUv = (x: number, y: number): [number, number] => [x / innerWidth, 1 - y / innerHeight];
canvas.addEventListener("pointerdown", (e) => {
  canvas.setPointerCapture(e.pointerId); wake(); reticle.hidden = true;
  brush.down = true; brush.from = brush.to = toUv(e.clientX, e.clientY); brush.pending = true;
});
canvas.addEventListener("pointermove", (e) => { if (brush.down) { brush.to = toUv(e.clientX, e.clientY); brush.pending = true; } });
for (const ev of ["pointerup", "pointercancel"]) canvas.addEventListener(ev, () => (brush.down = false));

const cursor = { x: innerWidth / 2, y: innerHeight / 2 };
const placeReticle = () => { reticle.hidden = false; reticle.style.left = `${cursor.x}px`; reticle.style.top = `${cursor.y}px`; };

function setSpecies(i: number) {
  species = i;
  document.querySelectorAll<HTMLButtonElement>("#species button").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.s) === i)));
  say(`Species: ${SPECIES[i]}. New growth will take this form.`);
}
function togglePause() {
  if (!started) { wake(); pauseBtn.textContent = "Pause"; say("Growing"); return; }
  paused = !paused; pauseBtn.textContent = paused ? "Resume" : "Pause"; say(paused ? "Paused" : "Growing");
}
let lastR = 0;
function requestReset() { // two presses within a second: an accidental key must not destroy the specimen
  const t = now();
  if (t - lastR < 1) { resetDish(); say("Dish reset to the title."); lastR = 0; }
  else { lastR = t; say("Press R again to reset the dish."); }
}

document.querySelectorAll<HTMLButtonElement>("#species button").forEach((b) => b.addEventListener("click", () => setSpecies(Number(b.dataset.s))));
pauseBtn.addEventListener("click", togglePause);
$("reset").addEventListener("click", () => { resetDish(); say("Dish reset to the title."); });
$("save").addEventListener("click", () => (saving = true));

addEventListener("keydown", (e) => {
  if (e.target instanceof HTMLButtonElement && (e.key === " " || e.key === "Enter")) return;
  const k = e.key, step = e.shiftKey ? 60 : 20;
  if (k >= "1" && k <= "4") setSpecies(Number(k) - 1);
  else if (k === " ") { e.preventDefault(); togglePause(); }
  else if (k.startsWith("Arrow")) {
    e.preventDefault();
    cursor.x = Math.max(0, Math.min(innerWidth, cursor.x + (k === "ArrowLeft" ? -step : k === "ArrowRight" ? step : 0)));
    cursor.y = Math.max(0, Math.min(innerHeight, cursor.y + (k === "ArrowUp" ? -step : k === "ArrowDown" ? step : 0)));
    placeReticle();
  } else if (k === "Enter") {
    placeReticle(); wake();
    const p = toUv(cursor.x, cursor.y);
    brush.from = p; brush.to = [p[0] + 0.03, p[1] + 0.01]; brush.pending = true;
    const where = `${cursor.y < innerHeight / 3 ? "upper" : cursor.y > (innerHeight * 2) / 3 ? "lower" : "middle"} ${cursor.x < innerWidth / 3 ? "left" : cursor.x > (innerWidth * 2) / 3 ? "right" : "centre"}`;
    say(`Inoculated with ${SPECIES[species]} at the ${where}.`);
  } else if (k.toLowerCase() === "r") requestReset();
  else if (k.toLowerCase() === "s") saving = true;
});

// ---------------------------------------------------------------- size
let shape = innerWidth / innerHeight;
function resize() {
  const dpr = Math.min(devicePixelRatio, 1.5); // the image is soft relief: 1.5x is indistinguishable from 2x
  canvas.width = Math.round(innerWidth * dpr); canvas.height = Math.round(innerHeight * dpr);
  const s = innerWidth / innerHeight;
  if (Math.abs(Math.log(s / shape)) > 0.15) { shape = s; buildDish(); } // rotation / big resize: new dish
}
let resizeTimer = 0;
addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = window.setTimeout(resize, 150); });

// ---------------------------------------------------------------- loop
await fontReady;
buildDish(); resize();
let visible = true;
document.addEventListener("visibilitychange", () => (visible = !document.hidden));

function frame(ms: number) {
  requestAnimationFrame(frame);
  if (!visible) return;
  const t = ms / 1000, n = stepsNow(t);
  if (n > 0) {
    gl!.useProgram(sim.p);
    gl!.uniform2f(sim.u("uTexel"), 1 / simW, 1 / simH);
    gl!.uniform1f(sim.u("uAspect"), simW / simH);
    gl!.uniform2f(sim.u("uDish"), dishSeed[0], dishSeed[1]);
    gl!.uniform1f(sim.u("uSpecies"), species / 3);
    gl!.uniform1f(sim.u("uBrushR"), 0.012 * (innerWidth < 640 ? 1.6 : 1));
    gl!.uniform1i(sim.u("uState"), 0);
    gl!.uniform1i(sim.u("uTerritory"), 1);
    gl!.activeTexture(gl!.TEXTURE1); gl!.bindTexture(gl!.TEXTURE_2D, territoryTex);
    gl!.viewport(0, 0, simW, simH);
    for (let i = 0; i < n; i++) {
      const paint = i === 0 && brush.pending;
      gl!.uniform1f(sim.u("uBrushOn"), paint ? 1 : 0);
      if (paint) gl!.uniform4f(sim.u("uBrush"), brush.from[0], brush.from[1], brush.to[0], brush.to[1]);
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, pong.fbo);
      gl!.activeTexture(gl!.TEXTURE0); gl!.bindTexture(gl!.TEXTURE_2D, ping.tex);
      draw();
      [ping, pong] = [pong, ping];
    }
    if (brush.pending) { brush.from = brush.to; brush.pending = false; }
    iterations += n;
  }
  gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
  gl!.viewport(0, 0, canvas.width, canvas.height);
  gl!.useProgram(show.p);
  gl!.activeTexture(gl!.TEXTURE0); gl!.bindTexture(gl!.TEXTURE_2D, ping.tex);
  gl!.uniform1i(show.u("uState"), 0);
  gl!.uniform2f(show.u("uTexel"), 1 / simW, 1 / simH);
  gl!.uniform2f(show.u("uRes"), canvas.width, canvas.height);
  gl!.uniform1f(show.u("uTime"), t);
  gl!.uniform1f(show.u("uLife"), Math.min(1, iterations / 400));
  const ang = 2.35 + (reduce ? 0 : (t * Math.PI * 2) / 120); // the lamp circles the tray every 2 minutes
  gl!.uniform2f(show.u("uLight"), Math.cos(ang), Math.sin(ang));
  draw();
  if (saving) {
    saving = false;
    canvas.toBlob((b) => {
      if (!b) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(b); a.download = `morphogenesis-${iterations}.png`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      say("Specimen image saved.");
    });
  }
  genEl.textContent = iterations.toLocaleString("en-US");
}
requestAnimationFrame(frame);
