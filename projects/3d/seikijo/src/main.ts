import "./style.css";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { buildCastle, debrisRing } from "./castle";
import { stars, skyBand, planet, sun } from "./space";

import("@fontsource/zen-old-mincho/400.css"); // only three glyphs: keep it off the critical path

const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const coarse = matchMedia("(pointer: coarse)").matches;
const canvas = document.getElementById("scene") as HTMLCanvasElement;
canvas.tabIndex = 0;

// ---------------------------------------------------------------- renderer
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, coarse ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 0.1, 2000);

// ---------------------------------------------------------------- light: a star, the planet's bounce, the windows
const sunDir = new THREE.Vector3(-0.75, 0.32, 0.55).normalize();
const key = new THREE.DirectionalLight("#fff2e2", 3.4);
key.position.copy(sunDir).multiplyScalar(40);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 10, far: 80 });
key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03;
scene.add(key);
const bounce = new THREE.DirectionalLight("#4f86b0", 1.5); // the planet below lights the island's underside bounce.position.set(0.3, -1, -0.4).multiplyScalar(30); scene.add(bounce);
scene.add(new THREE.HemisphereLight("#20304a", "#06070a", 0.22));
const rim = new THREE.DirectionalLight("#cfe0ff", 2.2); rim.position.set(14, 10, -26); scene.add(rim); // cold edge light separating the keep from the void
const courtyard = new THREE.PointLight("#ffab55", 4, 9, 2); courtyard.position.set(-2.6, 1.1, 4.6); scene.add(courtyard); // lantern light pooling on the gravel

// ---------------------------------------------------------------- world
scene.add(skyBand(), stars());
const world = planet(sunDir); world.position.set(-40, -215, -150); scene.add(world);
scene.add(sun(sunDir));

const castle = buildCastle();
const pivot = new THREE.Group(); pivot.add(castle.root); scene.add(pivot);
const ring = debrisRing(castle.stoneMat);
scene.add(ring.group);

// ---------------------------------------------------------------- post
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.5, 0.55, 0.88);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---------------------------------------------------------------- camera: a pilgrim's approach, then free orbit
const target = new THREE.Vector3(0, 1.8, 0);
const fit = () => (innerWidth / innerHeight < 0.8 ? 1.55 : 1);   // portrait screens need more distance
const startPos = new THREE.Vector3(-5, -11, 24).multiplyScalar(fit());   // below, looking up: the pilgrim's first view
const endPos = new THREE.Vector3(-21, 8, 29).multiplyScalar(fit());     // 3/4 view from the sunlit side
camera.position.copy(reduce ? endPos : startPos);
const controls = new OrbitControls(camera, canvas);
controls.target.copy(target);
controls.enableDamping = true; controls.dampingFactor = 0.06;
controls.enablePan = false;
controls.minDistance = 11; controls.maxDistance = 60 * fit();
controls.minPolarAngle = 0.35; controls.maxPolarAngle = 2.1;
controls.rotateSpeed = 0.55; controls.zoomSpeed = 0.6;
controls.autoRotateSpeed = 0.25;
// ?still skips the approach (used for stills and visual tests); the approach runs on wall-clock time, not frame count
const still = reduce || new URLSearchParams(location.search).has("still");
if (still) camera.position.copy(endPos);
let intro = !still, lastInput = performance.now();
const introStart = performance.now();
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
controls.addEventListener("start", () => { intro = false; controls.autoRotate = false; lastInput = performance.now(); });

// keyboard orbit (OrbitControls' own keys pan, which we disabled)
const sph = new THREE.Spherical();
canvas.addEventListener("keydown", (e) => {
  const d = e.shiftKey ? 0.2 : 0.07;
  const off = camera.position.clone().sub(controls.target); sph.setFromVector3(off);
  if (e.key === "ArrowLeft") sph.theta -= d; else if (e.key === "ArrowRight") sph.theta += d;
  else if (e.key === "ArrowUp") sph.phi = Math.max(controls.minPolarAngle, sph.phi - d);
  else if (e.key === "ArrowDown") sph.phi = Math.min(controls.maxPolarAngle, sph.phi + d);
  else if (e.key === "+" || e.key === "=") sph.radius = Math.max(controls.minDistance, sph.radius * 0.92);
  else if (e.key === "-") sph.radius = Math.min(controls.maxDistance, sph.radius * 1.08);
  else return;
  e.preventDefault(); intro = false; controls.autoRotate = false; lastInput = performance.now();
  camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(sph));
});

// ---------------------------------------------------------------- lanterns
const btn = document.getElementById("lanterns")!;
let lit = 1, litTarget = 1;
const toggle = () => { litTarget = litTarget ? 0 : 1; btn.setAttribute("aria-pressed", String(!!litTarget)); };
btn.addEventListener("click", toggle);
addEventListener("keydown", (e) => { if (e.key.toLowerCase() === "l" && !(e.target instanceof HTMLButtonElement)) toggle(); });

// ---------------------------------------------------------------- loop
addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
  bloom.resolution.set(innerWidth / 2, innerHeight / 2);
});
let visible = true;
document.addEventListener("visibilitychange", () => (visible = !document.hidden));
const clock = new THREE.Clock();
let t = 0;
requestAnimationFrame(() => document.getElementById("veil")!.classList.add("is-gone"));

renderer.setAnimationLoop(() => {
  if (!visible) return;
  const dt = Math.min(clock.getDelta(), 0.05);
  t += reduce ? 0 : dt;

  if (intro) {
    const introT = Math.min(1, (performance.now() - introStart) / 6500);
    camera.position.lerpVectors(startPos, endPos, ease(introT));
    if (introT >= 1) intro = false;
  } else if (!reduce && performance.now() - lastInput > 9000) controls.autoRotate = true;

  pivot.rotation.y = t * 0.0105;                    // 0.6°/s
  pivot.position.y = Math.sin((t / 9) * Math.PI * 2) * 0.15;
  ring.update(t * 2.2);
  (world.material as THREE.ShaderMaterial).uniforms.uTime.value = t;

  lit += (litTarget - lit) * Math.min(1, dt * 3);
  for (const m of castle.windowMats) m.emissiveIntensity = 1.8 * lit;
  courtyard.intensity = 4 * lit;

  controls.update(dt);
  composer.render(dt);
});
