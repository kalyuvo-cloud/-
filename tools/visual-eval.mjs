#!/usr/bin/env node
// Visual evaluation harness: opens a page in real Chromium at several viewports,
// captures screenshots (hero + scroll stops), and measures what a critic needs.
//   node tools/visual-eval.mjs <url|file> --out <dir> [--scroll] [--stops 6] [--wait 1500]
//        [--viewports desktop,tablet,mobile] [--reduced-motion] [--video [seconds]] [--interact]
// --video: records a desktop session (load, optional pointer drawing, slow scroll) and writes
//          motion.webm + motion-contact.png (a 4x4 frame grid a critic can read as an image).
// --interact: drags the pointer across the page (for canvas/interactive pieces) before shooting.
// Output: <dir>/<viewport>-00-hero.png, <viewport>-NN-scroll.png, report.json
// Env: PW_CHROMIUM_PATH to use a specific Chromium binary.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const args = process.argv.slice(2);
const flag = (n, d) => { const i = args.indexOf(`--${n}`); if (i < 0) return d; const v = args[i + 1]; return v && !v.startsWith("--") ? v : true; };
const VALUE_FLAGS = ["--out", "--stops", "--wait", "--viewports", "--video"];
let target = args.find((a, i) => !a.startsWith("--") && !VALUE_FLAGS.includes(args[i - 1]));
if (!target) { console.error("usage: visual-eval.mjs <url|file> --out <dir> [--scroll]"); process.exit(1); }
if (!/^https?:|^file:/.test(target)) target = pathToFileURL(path.resolve(target)).href;
const out = path.resolve(flag("out", `.eval/${Date.now()}`));
const wait = Number(flag("wait", 1500));
const stops = Number(flag("stops", 6));
const doScroll = !!flag("scroll", false);
const reduced = !!flag("reduced-motion", false);
const videoArg = flag("video", false);
const videoSecs = videoArg === true ? 8 : Number(videoArg || 0);
const interact = !!flag("interact", false);

async function drawGesture(page, vp) {
  // a slow figure-of-eight, like a person exploring with the mouse
  await page.mouse.move(vp.width * 0.3, vp.height * 0.5);
  await page.mouse.down();
  for (let i = 0; i <= 60; i++) {
    const t = (i / 60) * Math.PI * 2;
    await page.mouse.move(vp.width * (0.5 + 0.28 * Math.sin(t)), vp.height * (0.5 + 0.22 * Math.sin(2 * t)), { steps: 2 });
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
}
fs.mkdirSync(out, { recursive: true });

const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 834, height: 1194 },
  mobile: { width: 390, height: 844, isMobile: true, hasTouch: true },
  wide: { width: 2560, height: 1440 },
};
const chosen = String(flag("viewports", "desktop,tablet,mobile")).split(",");

const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM_PATH || undefined,
  args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl"],
});
const report = { target, date: new Date().toISOString(), reducedMotion: reduced, viewports: {} };

for (const name of chosen) {
  const vp = VIEWPORTS[name]; if (!vp) continue;
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1, isMobile: !!vp.isMobile, hasTouch: !!vp.hasTouch, reducedMotion: reduced ? "reduce" : "no-preference" });
  const page = await ctx.newPage();
  const consoleErrors = [], failed = [];
  let bytes = 0;
  page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  page.on("pageerror", (e) => consoleErrors.push("pageerror: " + e.message));
  page.on("requestfailed", (r) => failed.push(r.url()));
  page.on("response", async (r) => { try { const h = await r.headerValue("content-length"); bytes += Number(h || 0); } catch {} });
  await page.addInitScript(() => {
    window.__lcp = 0; window.__cls = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
  });
  const t0 = Date.now();
  await page.goto(target, { waitUntil: "load", timeout: 60000 });
  const loadMs = Date.now() - t0;
  await page.waitForTimeout(wait);
  await page.screenshot({ path: path.join(out, `${name}-00-hero.png`) });
  if (interact) {
    await drawGesture(page, vp);
    await page.waitForTimeout(wait);
    await page.screenshot({ path: path.join(out, `${name}-00-interact.png`) });
  }

  const fps = await page.evaluate(() => new Promise((res) => { let n = 0; const s = performance.now(); const tick = () => { n++; performance.now() - s < 2000 ? requestAnimationFrame(tick) : res(Math.round(n / ((performance.now() - s) / 1000))); }; requestAnimationFrame(tick); }));

  const shots = [];
  if (doScroll) {
    const total = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    for (let i = 1; i <= stops; i++) {
      const y = Math.round((total * i) / stops);
      // wheel events so smooth-scroll libraries (Lenis) and ScrollTrigger react like a real user
      await page.mouse.move(vp.width / 2, vp.height / 2);
      let cur = await page.evaluate(() => scrollY), guard = 0;
      while (Math.abs(cur - y) > 4 && guard++ < 200) { await page.mouse.wheel(0, Math.max(-400, Math.min(400, y - cur))); await page.waitForTimeout(40); cur = await page.evaluate(() => scrollY); }
      if (Math.abs(cur - y) > 4) await page.evaluate((yy) => scrollTo(0, yy), y);
      await page.waitForTimeout(wait);
      const f = `${name}-${String(i).padStart(2, "0")}-scroll.png`;
      await page.screenshot({ path: path.join(out, f) });
      shots.push({ file: f, y });
    }
  }

  const metrics = await page.evaluate(() => {
    const de = document.documentElement;
    const overflowX = de.scrollWidth > innerWidth + 1;
    const offenders = overflowX ? [...document.querySelectorAll("body *")].filter((el) => el.getBoundingClientRect().right > innerWidth + 1).slice(0, 5).map((el) => el.tagName.toLowerCase() + (el.className && typeof el.className === "string" ? "." + el.className.split(" ").join(".") : "")) : [];
    const imgsNoAlt = [...document.images].filter((i) => !i.hasAttribute("alt")).length;
    const smallText = [...document.querySelectorAll("p,li,a,span,button")].filter((el) => el.offsetParent && parseFloat(getComputedStyle(el).fontSize) < 12 && el.textContent.trim()).length;
    let gl = null; const c = document.querySelector("canvas");
    if (c) { try { const ctx = c.getContext("webgl2") || c.getContext("webgl"); const ext = ctx && ctx.getExtension("WEBGL_debug_renderer_info"); gl = ext ? ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL) : ctx ? "webgl" : "2d/other"; } catch { gl = "unknown"; } }
    return { lcpMs: Math.round(window.__lcp), cls: +window.__cls.toFixed(3), docHeight: de.scrollHeight, overflowX, overflowOffenders: offenders, imgsNoAlt, smallTextNodes: smallText, lang: de.lang || null, title: document.title, heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null, canvasRenderer: gl };
  });
  report.viewports[name] = { ...vp, loadMs, fps, transferKB: Math.round(bytes / 1024), consoleErrors, failedRequests: failed, shots: [`${name}-00-hero.png`, ...(interact ? [`${name}-00-interact.png`] : []), ...shots.map((s) => s.file)], ...metrics };
  await ctx.close();
}
if (videoSecs > 0) {
  const vp = VIEWPORTS.desktop;
  const vdir = path.join(out, "_video");
  const ctx = await browser.newContext({ viewport: vp, recordVideo: { dir: vdir, size: { width: 960, height: 600 } }, reducedMotion: reduced ? "reduce" : "no-preference" });
  const page = await ctx.newPage();
  await page.goto(target, { waitUntil: "load" });
  const end = Date.now() + videoSecs * 1000;
  if (interact) await drawGesture(page, vp);
  await page.mouse.move(vp.width / 2, vp.height / 2);
  while (Date.now() < end) { if (doScroll) await page.mouse.wheel(0, 90); await page.waitForTimeout(100); }
  const video = page.video();
  await ctx.close();
  const webm = path.join(out, "motion.webm");
  await video.saveAs(webm);
  fs.rmSync(vdir, { recursive: true, force: true });
  try {
    const { execFileSync } = await import("node:child_process");
    const rate = Math.max(0.5, 16 / videoSecs).toFixed(3);
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", webm, "-vf", `fps=${rate},scale=480:-1,tile=4x4`, "-frames:v", "1", path.join(out, "motion-contact.png")]);
    report.video = { file: "motion.webm", contactSheet: "motion-contact.png", seconds: videoSecs };
  } catch { report.video = { file: "motion.webm", contactSheet: null, note: "ffmpeg not found: contact sheet skipped" }; }
}
await browser.close();

const warn = [];
for (const [n, v] of Object.entries(report.viewports)) {
  if (v.consoleErrors.length) warn.push(`${n}: ${v.consoleErrors.length} console error(s)`);
  if (v.overflowX) warn.push(`${n}: horizontal overflow (${v.overflowOffenders.join(", ")})`);
  if (v.lcpMs > 2500) warn.push(`${n}: LCP ${v.lcpMs}ms > 2500`);
  if (v.cls > 0.1) warn.push(`${n}: CLS ${v.cls} > 0.1`);
  if (v.imgsNoAlt) warn.push(`${n}: ${v.imgsNoAlt} <img> without alt`);
  if (!v.lang) warn.push(`${n}: <html lang> missing`);
}
report.autoWarnings = warn;
report.note = "FPS is measured in headless Chromium (software GL when no GPU) — treat as a relative number, not absolute device performance.";
fs.writeFileSync(path.join(out, "report.json"), JSON.stringify(report, null, 2));
console.log(`Saved ${path.relative(process.cwd(), out)}/report.json`);
for (const [n, v] of Object.entries(report.viewports)) console.log(`  ${n.padEnd(8)} load ${v.loadMs}ms  LCP ${v.lcpMs}ms  CLS ${v.cls}  fps~${v.fps}  errors ${v.consoleErrors.length}  shots ${v.shots.length}`);
console.log(warn.length ? "Warnings:\n  - " + warn.join("\n  - ") : "No automatic warnings.");
