import "@fontsource/shippori-mincho/500.css";
import "@fontsource/geist/300.css";
import "@fontsource/geist/500.css";
import { VERT, FRAG } from "./shaders";
import { renderAudio } from "./audio";

export const FPS = 24, DURATION = 40, W = 1920, H = 1080;
const FRAMES = FPS * DURATION;
const TAU = Math.PI * 2;

// ---------- pure timeline helpers ----------
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lin = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const sio = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(x));
const eout = (x: number) => 1 - Math.pow(2, -10 * clamp(x));
const mix = (a: number, b: number, x: number) => a + (b - a) * x;

const OMEGA = TAU / 4.3;                       // one revolution per 4.3 s (shots 1-3)
const PIV0 = [W * 1.18, H * 0.42], PIV1 = [W * 0.5, H * 0.5];
const DIAL_R = H * 0.36;

type Credit = { role: string; name: string; x: number; y: number; from: number; to: number; align?: CanvasTextAlign };
const CREDITS: Credit[] = [
  { role: "A FILM BY", name: "Ines Varga", x: W * 0.16, y: H * 0.43, from: 4, to: 8.4 },
  { role: "WITH", name: "Aurelio Brandt   Mei Okabe", x: W * 0.16, y: H * 0.43, from: 8.4, to: 12.7 },
  { role: "CINEMATOGRAPHY", name: "Sol Haldane", x: W * 0.16, y: H * 0.43, from: 12.7, to: 17.6 },
  { role: "MUSIC", name: "Tove Lindqvist", x: W * 0.5 - DIAL_R - 70, y: H * 0.5, from: 25, to: 31.6, align: "right" },
  { role: "PRODUCTION DESIGN", name: "Kaito Arima", x: W * 0.5 + DIAL_R + 70, y: H * 0.5, from: 25, to: 31.6, align: "left" },
];

export function thetaAt(t: number) {
  if (t < 25) return Math.PI + OMEGA * (t - 6.0);          // beam points straight left at 6.0, 10.3, 14.6 s
  // shot 4: the keeper's hours — the hand steps one hour per beat, with a damped settle
  const base = -Math.PI / 2;                              // 12 o'clock
  if (t < 32) {
    const k = Math.floor(t - 25), f = t - 25 - k;
    const settle = 1 - Math.exp(-f * 18) * Math.cos(f * 30);
    return base + (k + settle) * (TAU / 12);
  }
  // shot 5: one unbroken revolution reveals the title
  return base + 7 * (TAU / 12) + TAU * sio(lin(t, 32.4, 35.8));
}

export function uniformsAt(t: number) {
  const pull = sio(lin(t, 17, 23));
  const pivot = [mix(PIV0[0], PIV1[0], pull), mix(PIV0[1], PIV1[1], pull)];
  const lamp = eout(lin(t, 4, 5.2)) * (1 - lin(t, 38.2, 39.0)) * (t > 35.6 ? 1 - sio(lin(t, 35.6, 36.4)) : 1) + (t > 39.35 && t < 39.6 ? 1 - lin(t, 39.35, 39.6) : 0);
  const halfW = mix(0.075, 0.012, sio(lin(t, 23.5, 25.5)));
  const len = t < 23 ? 1e5 : mix(1e5, DIAL_R * 1.02, sio(lin(t, 23, 25.5)));
  const sea = 1 - sio(lin(t, 18, 23));
  const horizon = sio(lin(t, 0.4, 3.8)) * (0.75 + 0.25 * Math.sin(t * 1.4));
  const lens = mix(0, H * 0.32, eout(lin(t, 18.5, 23.5)));
  const lensA = sio(lin(t, 18.5, 21)) * (1 - sio(lin(t, 25, 27.5)));
  const dial = sio(lin(t, 24, 26.5)) * (1 - lin(t, 38.2, 39));
  const glow = sio(lin(t, 18, 21)) * (1 - lin(t, 38.2, 39)) * (t < 32 ? 1 : 1 - 0.6 * lin(t, 32, 33)) + (t > 39.35 && t < 39.6 ? 2 * (1 - lin(t, 39.35, 39.6)) : 0);
  const trailK = t < 32 ? 0.9 : 40;          // title stays lit once passed
  const trailMix = t < 25 ? 0.55 : 0.85;
  const textGain = 1 - lin(t, 38.4, 39.2);
  const sweep = t < 32 ? 1e3 : TAU * sio(lin(t, 32.4, 35.8)) + (t > 35.8 ? 10 : 0);
  return { pivot, lamp, halfW, len, sea, horizon, lens, lensA, dial, glow, trailK, trailMix, textGain, sweep, theta: thetaAt(t) };
}

// ---------- text layer (drawn per frame; revealed only by light in the shader) ----------
const tc = document.createElement("canvas"); tc.width = W; tc.height = H;
const tx = tc.getContext("2d")!;
function drawText(t: number) {
  tx.clearRect(0, 0, W, H); tx.fillStyle = "#fff"; tx.textBaseline = "alphabetic";
  for (const c of CREDITS) {
    if (t < c.from || t >= c.to) continue;
    tx.textAlign = c.align ?? "left";
    tx.font = "500 22px Geist"; tx.letterSpacing = "8px";
    tx.fillText(c.role, c.x, c.y - 48);
    tx.font = "300 68px Geist"; tx.letterSpacing = "2px";
    tx.fillText(c.name, c.x, c.y + 30);
  }
  if (t >= 32) {
    tx.textAlign = "center"; tx.letterSpacing = "40px";
    tx.font = "500 230px 'Shippori Mincho'";
    tx.fillText("灯守", W / 2 + 20, H / 2 + 60);
    tx.font = "300 30px Geist"; tx.letterSpacing = "22px";
    tx.fillText("TOMORI", W / 2 + 11, H / 2 + 150);
  }
}

// ---------- GL ----------
const canvas = document.getElementById("film") as HTMLCanvasElement;
const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true, antialias: false })!;
function sh(type: number, src: string) { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)!); return s; }
const prog = gl.createProgram()!; gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog); gl.useProgram(prog);
const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
const U: Record<string, WebGLUniformLocation | null> = {};
const u = (n: string) => (U[n] ??= gl.getUniformLocation(prog, n));
gl.viewport(0, 0, W, H);

export function renderFrame(n: number) {
  const t = n / FPS, k = uniformsAt(t);
  drawText(t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tc);
  gl.uniform2f(u("uRes"), W, H); gl.uniform1f(u("uT"), t); gl.uniform1f(u("uFrame"), n);
  gl.uniform1f(u("uTheta"), k.theta); gl.uniform1f(u("uHalfW"), k.halfW); gl.uniform1f(u("uLamp"), k.lamp);
  gl.uniform1f(u("uTrailK"), k.trailK); gl.uniform1f(u("uTrailMix"), k.trailMix); gl.uniform1f(u("uLen"), k.len);
  gl.uniform2f(u("uPivot"), k.pivot[0], k.pivot[1]);
  gl.uniform1f(u("uSea"), k.sea); gl.uniform1f(u("uHorizon"), k.horizon); gl.uniform1f(u("uLens"), k.lens); gl.uniform1f(u("uLensA"), k.lensA);
  gl.uniform1f(u("uDial"), k.dial); gl.uniform1f(u("uDialR"), DIAL_R); gl.uniform1f(u("uTextGain"), k.textGain); gl.uniform1f(u("uGlow"), k.glow);
  gl.uniform1f(u("uSweep"), k.sweep); gl.uniform1i(u("uText"), 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// ---------- hooks for the offline renderer ----------
declare global { interface Window { __ready: Promise<void>; renderFrame: (n: number) => string; renderAudioWav: () => Promise<string>; FRAMES: number } }
window.FRAMES = FRAMES;
window.__ready = Promise.all([
  document.fonts.load("500 230px 'Shippori Mincho'", "灯守"), document.fonts.load("300 46px Geist"), document.fonts.load("500 18px Geist"),
]).then(() => undefined);
window.renderFrame = (n) => { renderFrame(n); return canvas.toDataURL("image/png"); };
window.renderAudioWav = renderAudio;

// ---------- live preview ----------
const params = new URLSearchParams(location.search);
if (params.has("render")) document.body.classList.add("render");
else {
  let playing = false, start = 0, cur = params.has("t") ? +params.get("t")! : 0, audioEl: HTMLAudioElement | null = null;
  const tcEl = document.getElementById("tc")!;
  const show = () => { renderFrame(Math.floor(cur * FPS)); const s = Math.floor(cur), f = Math.floor((cur - s) * FPS); tcEl.textContent = `00:${String(s).padStart(2, "0")}:${String(f).padStart(2, "0")}`; };
  const loop = (now: number) => { if (!playing) return; cur = (now - start) / 1000; if (cur >= DURATION) { playing = false; cur = DURATION - 1 / FPS; } show(); requestAnimationFrame(loop); };
  const play = async () => {
    if (!audioEl) { audioEl = new Audio(await renderAudio()); }
    playing = !playing;
    if (playing) { if (cur >= DURATION - 0.1) cur = 0; audioEl.currentTime = cur; audioEl.play(); start = performance.now() - cur * 1000; requestAnimationFrame(loop); } else audioEl.pause();
  };
  document.getElementById("play")!.addEventListener("click", play);
  addEventListener("keydown", (e) => {
    if (e.key === " ") { e.preventDefault(); play(); }
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") { cur = clamp(cur + (e.key === "ArrowRight" ? 1 : -1), 0, DURATION - 1 / FPS); if (audioEl) audioEl.currentTime = cur; if (playing) start = performance.now() - cur * 1000; show(); }
  });
  window.__ready.then(show);
}
