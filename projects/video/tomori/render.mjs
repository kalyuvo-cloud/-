// Offline renderer: drives window.renderFrame(n) frame by frame and pipes PNGs into ffmpeg.
// Usage: node render.mjs [--stills 3,6,10.3,...] [--out out/tomori.mp4] [--url http://localhost:4177]
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
const require = createRequire(resolve(process.cwd(), "../../../package.json"));
const { chromium } = require("playwright");
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const url = arg("--url", "http://localhost:4177") + "/?render";
const out = arg("--out", "out/tomori.mp4"), stills = arg("--stills");
mkdirSync(dirname(out), { recursive: true });
const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
p.on("pageerror", (e) => console.error("pageerror", e));
await p.goto(url); await p.evaluate(() => window.__ready);
const FPS = 24;
if (stills) {
  for (const s of stills.split(",")) {
    const data = await p.evaluate((n) => window.renderFrame(n), Math.round(+s * FPS));
    writeFileSync(resolve(dirname(out), `still-${s}.png`), Buffer.from(data.split(",")[1], "base64"));
  }
  console.log("stills done"); await b.close(); process.exit(0);
}
const wav = await p.evaluate(() => window.renderAudioWav());
const wavPath = resolve(dirname(out), "score.wav"); writeFileSync(wavPath, Buffer.from(wav.split(",")[1], "base64"));
const frames = await p.evaluate(() => window.FRAMES);
const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-i", "-", "-i", wavPath,
  "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p", "-tune", "grain", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", out], { stdio: ["pipe", "inherit", "inherit"] });
const t0 = Date.now();
for (let n = 0; n < frames; n++) {
  const data = await p.evaluate((n) => window.renderFrame(n), n);
  if (!ff.stdin.write(Buffer.from(data.split(",")[1], "base64"))) await new Promise((r) => ff.stdin.once("drain", r));
  if (n % 48 === 0) console.log(`frame ${n}/${frames}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
ff.stdin.end(); await new Promise((r) => ff.on("close", r));
console.log("wrote", out); await b.close();
