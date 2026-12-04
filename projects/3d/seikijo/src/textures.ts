import * as THREE from "three";
import { rng } from "./noise";

const canvasTex = (w: number, h: number, paint: (x: CanvasRenderingContext2D) => void, srgb = true) => {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  paint(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
};

/** Ishigaki: irregular dressed stones in staggered courses. Returns colour + bump maps. */
export function stoneTextures() {
  const r = rng(7), W = 1024, H = 1024;
  const blocks: [number, number, number, number, number][] = [];
  let y = 0;
  while (y < H) {
    const rowH = 38 + r() * 34; let x = -r() * 60;
    while (x < W) { const w = 60 + r() * 90; blocks.push([x, y, w, rowH, r()]); x += w; }
    y += rowH;
  }
  const paint = (bump: boolean) => (g: CanvasRenderingContext2D) => {
    g.fillStyle = bump ? "#000" : "#2b2926"; g.fillRect(0, 0, W, H);
    for (const [x, y, w, h, v] of blocks) {
      const pad = 3 + v * 2, rad = 6 + v * 10;
      if (bump) {
        const grd = g.createRadialGradient(x + w / 2, y + h / 2, 2, x + w / 2, y + h / 2, Math.max(w, h) * 0.7);
        grd.addColorStop(0, "#fff"); grd.addColorStop(1, "#777"); g.fillStyle = grd;
      } else {
        const l = 34 + v * 22, hue = 30 + v * 15;
        g.fillStyle = `hsl(${hue} ${6 + v * 8}% ${l}%)`;
      }
      g.beginPath(); g.roundRect(x + pad, y + pad, w - pad * 2, h - pad * 2, rad); g.fill();
      if (!bump) { // weathering speckle
        for (let i = 0; i < 18; i++) { g.fillStyle = `rgba(0,0,0,${0.05 + r() * 0.1})`; g.fillRect(x + r() * w, y + r() * h, 2 + r() * 5, 2 + r() * 4); }
      }
    }
  };
  return { map: canvasTex(W, H, paint(false)), bump: canvasTex(W, H, paint(true), false) };
}

/** Tower wall: white plaster above, black weatherboards below, a row of windows.
 *  Returns colour map and an emissive map (lit windows). */
export function wallTextures(windows: number) {
  const W = 1024, H = 512, r = rng(windows * 13 + 3);
  const winY = H * 0.16, winH = H * 0.2, gap = W / windows;
  const lit: boolean[] = Array.from({ length: windows }, () => r() > 0.25);
  const map = canvasTex(W, H, (g) => {
    g.fillStyle = "#e9e3d5"; g.fillRect(0, 0, W, H);
    // plaster stain toward the eaves
    const st = g.createLinearGradient(0, 0, 0, H * 0.5); st.addColorStop(0, "rgba(60,50,40,.25)"); st.addColorStop(1, "rgba(60,50,40,0)");
    g.fillStyle = st; g.fillRect(0, 0, W, H * 0.5);
    // weatherboards (shitami-bari)
    g.fillStyle = "#1c1d21"; g.fillRect(0, H * 0.72, W, H * 0.28);
    g.strokeStyle = "rgba(255,255,255,.07)"; g.lineWidth = 3;
    for (let y = H * 0.75; y < H; y += 22) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    for (let x = 0; x < W; x += gap / 2) { g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(x, H * 0.72, 6, H * 0.28); }
    // window frames
    for (let i = 0; i < windows; i++) {
      const x = i * gap + gap * 0.3, w = gap * 0.4;
      g.fillStyle = "#1c1d21"; g.fillRect(x - 6, winY - 6, w + 12, winH + 12);
      g.fillStyle = "#3a3329"; g.fillRect(x, winY, w, winH);
      g.fillStyle = "#1c1d21"; for (let k = 1; k < 5; k++) g.fillRect(x + (w * k) / 5 - 2, winY, 4, winH);
    }
  });
  const emissive = canvasTex(W, H, (g) => {
    g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
    for (let i = 0; i < windows; i++) {
      if (!lit[i]) continue;
      const x = i * gap + gap * 0.3, w = gap * 0.4;
      const grd = g.createLinearGradient(0, winY, 0, winY + winH); grd.addColorStop(0, "#ff9a3c"); grd.addColorStop(1, "#ffcf7a");
      g.fillStyle = grd; g.fillRect(x, winY, w, winH);
      g.fillStyle = "#000"; for (let k = 1; k < 5; k++) g.fillRect(x + (w * k) / 5 - 2, winY, 4, winH);
    }
  });
  return { map, emissive };
}

/** Roof tiles: rows of round-tile ridges running eave → ridge. */
export function roofTextures() {
  const W = 512, H = 512;
  const map = canvasTex(W, H, (g) => {
    g.fillStyle = "#2a3139"; g.fillRect(0, 0, W, H);
    for (let x = 0; x < W; x += 16) {
      const grd = g.createLinearGradient(x, 0, x + 16, 0);
      grd.addColorStop(0, "#1a1f25"); grd.addColorStop(0.5, "#46515c"); grd.addColorStop(1, "#1a1f25");
      g.fillStyle = grd; g.fillRect(x, 0, 16, H);
    }
    for (let y = 0; y < H; y += 32) { g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(0, y, W, 3); }
  });
  return { map };
}
