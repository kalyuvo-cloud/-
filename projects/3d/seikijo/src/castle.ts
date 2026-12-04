import * as THREE from "three";
import { fbm3, rng } from "./noise";
import { stoneTextures, wallTextures, roofTextures } from "./textures";

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Ishigaki: a square stone base whose faces curve concavely (steep at the top, flared at the foot). */
function ishigaki(bottomHalf: number, topHalf: number, height: number, mats: THREE.Material) {
  const g = new THREE.BoxGeometry(2, height, 2, 1, 16, 1);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const t = THREE.MathUtils.clamp((p.getY(i) + height / 2) / height, 0, 1); // 0 foot → 1 top (clamped: pow of a tiny negative is NaN)
    const half = topHalf + (bottomHalf - topHalf) * Math.pow(1 - t, 2.4); // ogi-no-kobai curve
    p.setX(i, p.getX(i) * half); p.setZ(i, p.getZ(i) * half);
  }
  g.translate(0, height / 2, 0);
  g.computeVertexNormals();
  // UVs in world-ish units so stones keep their size on every face
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * bottomHalf * 0.55, uv.getY(i) * height * 0.55);
  const m = new THREE.Mesh(g, mats); m.castShadow = m.receiveShadow = true;
  return m;
}

/** Point on a rectangle perimeter: side 0..3, u in [-1, 1]. */
function rectPoint(side: number, u: number, hx: number, hz: number): [number, number] {
  switch (side) {
    case 0: return [u * hx, hz];
    case 1: return [hx, -u * hz];
    case 2: return [-u * hx, -hz];
    default: return [-hx, u * hz];
  }
}

/**
 * A Japanese roof skirt between an outer eave rectangle and an inner rectangle.
 * The surface is concave (sori: shallow at the eave, steep near the top) and the corners sweep up (hane).
 * If the inner rectangle collapses on one axis the result is a hip roof meeting at a ridge.
 */
function roofSkirt(outer: [number, number], inner: [number, number], rise: number, cornerLift: number, mat: THREE.Material) {
  const U = 28, V = 10, pos: number[] = [], uvs: number[] = [], idx: number[] = [];
  for (let side = 0; side < 4; side++) {
    const base = pos.length / 3;
    for (let j = 0; j <= V; j++) {
      const v = j / V;
      for (let i = 0; i <= U; i++) {
        const u = (i / U) * 2 - 1;
        const [ox, oz] = rectPoint(side, u, outer[0], outer[1]);
        const [ix, iz] = rectPoint(side, u, inner[0], inner[1]);
        const corner = Math.pow(Math.abs(u), 5);
        const y = rise * Math.pow(v, 1.7) + cornerLift * corner * Math.pow(1 - v, 2);
        pos.push(lerp(ox, ix, v), y, lerp(oz, iz, v));
        uvs.push(u * 3, v * 1.4);
      }
    }
    for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) {
      const a = base + j * (U + 1) + i, b = a + 1, c = a + U + 1, d = c + 1;
      idx.push(a, b, d, a, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true;
  return m;
}

/** Chidori-hafu: a small triangular gable sitting on a roof slope, facing outward (+z before rotation). */
function gable(width: number, height: number, depth: number, wallMat: THREE.Material, roofMat: THREE.Material) {
  const grp = new THREE.Group();
  const tri = new THREE.Shape([new THREE.Vector2(-width / 2, 0), new THREE.Vector2(width / 2, 0), new THREE.Vector2(0, height)]);
  const face = new THREE.Mesh(new THREE.ExtrudeGeometry(tri, { depth, bevelEnabled: false }), wallMat);
  face.position.z = -depth; face.castShadow = true; grp.add(face);
  const slope = Math.hypot(width / 2 + 0.15, height + 0.08), ang = Math.atan2(height + 0.08, width / 2 + 0.15);
  for (const s of [-1, 1]) {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(slope, 0.07, depth + 0.35), roofMat);
    plate.position.set((s * (width / 2 + 0.15)) / 2, (height + 0.08) / 2, -depth / 2 + 0.17);
    plate.rotation.z = -s * ang; plate.castShadow = true; grp.add(plate);
  }
  return grp;
}

/** Shachihoko, abstracted: a gold curl at each ridge end. */
function shachi(gold: THREE.Material) {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.05, 0.22, 0), new THREE.Vector3(-0.08, 0.42, 0), new THREE.Vector3(-0.22, 0.5, 0), new THREE.Vector3(-0.3, 0.38, 0),
  ]);
  const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.055, 8, false), gold);
  m.castShadow = true; return m;
}

function pine(r: () => number, mat: { bark: THREE.Material; needles: THREE.Material }) {
  const g = new THREE.Group();
  const h = 0.9 + r() * 0.6;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, h, 6), mat.bark);
  trunk.position.y = h / 2; trunk.rotation.z = (r() - 0.5) * 0.4; g.add(trunk);
  for (let i = 0; i < 4; i++) {
    const c = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32 + r() * 0.18, 1), mat.needles);
    c.scale.set(1.5, 0.45, 1.2);
    c.position.set((r() - 0.5) * 0.7, h * (0.65 + i * 0.13), (r() - 0.5) * 0.6);
    c.castShadow = true; g.add(c);
  }
  return g;
}

/** The floating island: a rock cone torn from the ground, with a gravel courtyard and a moss rim. */
function island() {
  const prof = [[0, 0.02], [6.6, 0.02], [7.15, -0.25], [7.0, -0.9], [6.2, -2.1], [5.1, -3.7], [3.9, -5.6], [2.6, -7.6], [1.3, -9.4], [0.3, -10.6], [0, -10.9]]
    .map(([x, y]) => new THREE.Vector2(x, y)).reverse(); // bottom → top so the lathe faces outward (top faces up)
  const g = new THREE.LatheGeometry(prof, 120).toNonIndexed();
  const p = g.attributes.position as THREE.BufferAttribute;
  const colors: number[] = [];
  const cTop = new THREE.Color("#9a9388"), cMoss = new THREE.Color("#2f3b26"), cRock = new THREE.Color("#4a4540"), cDeep = new THREE.Color("#25221f");
  const v = new THREE.Vector3(), col = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const r = Math.hypot(v.x, v.z), y = v.y;
    if (y < -0.1) { // torn rock underside: radial + vertical displacement
      const n = fbm3(v.x * 0.35, y * 0.35, v.z * 0.35, 5);
      const k = 1 + (n - 0.5) * 0.65;
      v.x *= k; v.z *= k; v.y += (fbm3(v.x * 0.5 + 9, y * 0.2, v.z * 0.5) - 0.5) * 0.8 * Math.min(1, r / 2);
    } else v.y += (fbm3(v.x * 0.8, 0, v.z * 0.8) - 0.5) * 0.12 * Math.min(1, r / 5);
    p.setXYZ(i, v.x, v.y, v.z);
    const strata = 0.5 + 0.5 * Math.sin(v.y * 3.1 + fbm3(v.x * 0.3, 0, v.z * 0.3) * 4);
    if (y >= -0.1) col.copy(r > 6.1 ? cMoss : cTop).multiplyScalar(0.85 + fbm3(v.x * 2, 0, v.z * 2) * 0.3);
    else col.copy(cRock).lerp(cDeep, Math.min(1, -y / 10) * 0.7 + strata * 0.2);
    colors.push(col.r, col.g, col.b);
  }
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }));
  m.receiveShadow = m.castShadow = true;
  return m;
}

export function buildCastle() {
  const root = new THREE.Group();
  const r = rng(21);
  const stone = stoneTextures();
  const stoneMat = new THREE.MeshStandardMaterial({ map: stone.map, bumpMap: stone.bump, bumpScale: 2.5, roughness: 0.92 });
  const roof = roofTextures();
  const roofMat = new THREE.MeshStandardMaterial({ map: roof.map, roughness: 0.55, metalness: 0.25, side: THREE.DoubleSide });
  const plaster = new THREE.MeshStandardMaterial({ color: "#e8e2d4", roughness: 0.85 });
  const gold = new THREE.MeshStandardMaterial({ color: "#d4a94e", metalness: 1, roughness: 0.28 });
  const wood = new THREE.MeshStandardMaterial({ color: "#1b1c20", roughness: 0.8 });
  const windowMats: THREE.MeshStandardMaterial[] = [];

  root.add(island());

  // stone base
  const baseH = 2.3;
  root.add(ishigaki(3.3, 2.75, baseH, stoneMat));

  // keep (tenshu): four tiers, each with a roof skirt; chidori gables on tier 1
  const tiers = [
    { half: 2.45, h: 1.45, win: 6 }, { half: 2.0, h: 1.25, win: 5 }, { half: 1.6, h: 1.15, win: 4 }, { half: 1.22, h: 1.05, win: 3 },
  ];
  let y = baseH;
  tiers.forEach((t, i) => {
    const tex = wallTextures(t.win);
    const wm = new THREE.MeshStandardMaterial({ map: tex.map, emissiveMap: tex.emissive, emissive: new THREE.Color("#ffffff"), emissiveIntensity: 1.6, roughness: 0.82 });
    windowMats.push(wm);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(t.half * 2, t.h, t.half * 1.7), wm);
    wall.position.y = y + t.h / 2; wall.castShadow = wall.receiveShadow = true;
    root.add(wall);
    y += t.h;
    const next = tiers[i + 1];
    const eave = 0.75 - i * 0.06;
    const outer: [number, number] = [t.half + eave, t.half * 0.85 + eave];
    if (next) {
      const rise = 0.75;
      const skirt = roofSkirt(outer, [next.half * 0.98, next.half * 0.85 * 0.98], rise, 0.38, roofMat);
      skirt.position.y = y - 0.12; root.add(skirt);
      if (i === 1) for (const s of [1, -1]) {
        const gb = gable(1.5, 0.75, 0.7, plaster, roofMat);
        gb.position.set(0, y + 0.12, s * (t.half * 0.85 + eave * 0.35));
        gb.rotation.y = s > 0 ? 0 : Math.PI; root.add(gb);
      }
      y += rise - 0.12;
    } else {
      // top: hip-and-gable roof meeting at a ridge, with gold shachi at both ends
      const rise = 1.25;
      const top = roofSkirt(outer, [t.half * 0.62, 0.02], rise, 0.45, roofMat);
      top.position.y = y - 0.12; root.add(top);
      const ridgeY = y - 0.12 + rise;
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(t.half * 1.3, 0.14, 0.16), wood);
      ridge.position.y = ridgeY + 0.03; ridge.castShadow = true; root.add(ridge);
      for (const s of [1, -1]) {
        const f = shachi(gold); f.position.set(s * t.half * 0.64, ridgeY + 0.08, 0); f.scale.x = s; root.add(f);
      }
    }
  });

  // a turret (yagura) on the courtyard edge and a few pines
  const yg = new THREE.Group();
  const yt = wallTextures(2);
  const ym = new THREE.MeshStandardMaterial({ map: yt.map, emissiveMap: yt.emissive, emissive: new THREE.Color("#ffffff"), emissiveIntensity: 1.6, roughness: 0.82 });
  windowMats.push(ym);
  yg.add(ishigaki(1.15, 0.95, 0.8, stoneMat));
  const yw = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.8, 1.3), ym); yw.position.y = 1.2; yw.castShadow = true; yg.add(yw);
  const yr = roofSkirt([1.25, 1.15], [0.45, 0.02], 0.75, 0.25, roofMat); yr.position.y = 1.55; yg.add(yr);
  yg.position.set(4.6, 0, 3.4); yg.rotation.y = 0.5; root.add(yg);
  const needles = new THREE.MeshStandardMaterial({ color: "#2c3a25", roughness: 0.9, flatShading: true });
  const bark = new THREE.MeshStandardMaterial({ color: "#3a2c22", roughness: 1 });
  for (const [x, z] of [[-4.6, 2.6], [-5.2, -1.2], [3.8, -4.4], [-2.2, 5.3], [5.6, 0.2]]) {
    const pn = pine(r, { bark, needles }); pn.position.set(x, 0, z); pn.rotation.y = r() * 6; root.add(pn);
  }

  return { root, windowMats, stoneMat };
}

/** A ring of torn stone fragments orbiting the island (inner ones faster, like a planetary ring). */
export function debrisRing(stoneMat: THREE.Material, count = 160) {
  const r = rng(5);
  const geo = new THREE.DodecahedronGeometry(1, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: "#59544e", roughness: 0.95, flatShading: true });
  const mesh = new THREE.InstancedMesh(geo, rockMat, count);
  mesh.castShadow = true; mesh.receiveShadow = true;
  // most of the ring is dressed ishigaki stone torn from the walls (bevelled blocks), with some raw rock among them
  const blockGeo = new THREE.BoxGeometry(1, 0.55, 0.8, 2, 1, 2);
  const blocks = new THREE.InstancedMesh(blockGeo, stoneMat, Math.floor(count * 0.65));
  blocks.castShadow = true;
  const items = Array.from({ length: count + blocks.count }, (_, i) => ({
    rad: 11.5 + Math.pow(r(), 0.7) * 6, ang: r() * Math.PI * 2, y: (r() - 0.5) * (0.5 + r() * 1.0) - 3.2,
    s: i < count ? 0.04 + Math.pow(r(), 3) * 0.3 : 0.12 + Math.pow(r(), 2) * 0.32,
    spin: new THREE.Euler(r() * 6, r() * 6, r() * 6), spinRate: (r() - 0.5) * 0.6,
  }));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
  const update = (t: number) => {
    items.forEach((it, i) => {
      const w = 0.9 / Math.pow(it.rad, 1.5); // Kepler-ish: inner fragments move faster
      const a = it.ang + t * w;
      p.set(Math.cos(a) * it.rad, it.y + Math.sin(a * 2 + it.rad) * 0.15, Math.sin(a) * it.rad);
      if (i < count) e.set(it.spin.x + t * it.spinRate, it.spin.y + t * it.spinRate * 0.7, it.spin.z);
      else e.set(it.spin.x * 0.08, -a + it.spin.y * 0.1, it.spin.z * 0.08 + t * it.spinRate * 0.05); // blocks keep their course, aligned to the orbit
      q.setFromEuler(e); s.setScalar(it.s); m.compose(p, q, s);
      if (i < count) mesh.setMatrixAt(i, m); else blocks.setMatrixAt(i - count, m);
    });
    mesh.instanceMatrix.needsUpdate = true; blocks.instanceMatrix.needsUpdate = true;
  };
  const group = new THREE.Group(); group.add(mesh, blocks); group.rotation.z = 0.12; group.rotation.x = -0.06;
  update(0);
  return { group, update };
}
