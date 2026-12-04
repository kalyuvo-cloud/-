import * as THREE from 'three'

/**
 * 主役となる 3D オブジェクト（ORIGIN VISUAL の基本 3D 演出）
 *  - GALAXY: 渦巻銀河（約 2.4 万粒子）
 *  - PLANET: ノイズで大陸・海・雲を描く惑星 + 大気のリム光
 *  - DNA:    二重らせん（塩基対つき）
 * いずれもプロシージャルな「イメージ表現」であり、観測データではない（出力の CG ラベル対象）。
 */
export type HeroName = 'NONE' | 'GALAXY' | 'PLANET' | 'DNA'

export interface Hero {
  group: THREE.Group
  setAlpha(a: number): void
  update(dt: number, time: number, camera: THREE.Camera): void
  dispose(): void
}

const POINT_VERT = /* glsl */ `
attribute float aSize;
attribute vec3 aColor;
uniform float uPixelRatio;
varying vec3 vColor;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  vColor = aColor;
  gl_PointSize = aSize * uPixelRatio * (520.0 / -mv.z);
}
`
const POINT_FRAG = /* glsl */ `
uniform float uAlpha;
varying vec3 vColor;
void main(){
  float d = length(gl_PointCoord - 0.5);
  float a = pow(smoothstep(0.5, 0.0, d), 1.8) * uAlpha;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vColor * a, a);
}
`

function pointsMaterial(pixelRatio: number) {
  return new THREE.ShaderMaterial({
    vertexShader: POINT_VERT,
    fragmentShader: POINT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uAlpha: { value: 0 }, uPixelRatio: { value: pixelRatio } },
  })
}

function disposeGroup(g: THREE.Group) {
  g.traverse((o) => {
    const m = o as THREE.Mesh
    m.geometry?.dispose()
    const mat = m.material as THREE.Material | THREE.Material[] | undefined
    if (Array.isArray(mat)) mat.forEach((x) => x.dispose())
    else mat?.dispose()
  })
}

// ───────────────────────── GALAXY ─────────────────────────

export function createGalaxy(pixelRatio: number): Hero {
  const N = 24000
  const pos = new Float32Array(N * 3)
  const col = new Float32Array(N * 3)
  const size = new Float32Array(N)
  const inner = new THREE.Color('#ffe2b0')
  const outer = new THREE.Color('#7fb8ff')
  const pink = new THREE.Color('#d98bb4')
  const arms = 2
  const R = 330
  for (let i = 0; i < N; i++) {
    const t = Math.pow(Math.random(), 1.6)
    const r = t * R
    const arm = (i % arms) * ((Math.PI * 2) / arms)
    const spin = r * 0.018
    const spread = (0.25 + t * 0.55) * (Math.random() - 0.5) * 2
    const angle = arm + spin + spread
    const scatter = (1 - t) * 18 + 6
    pos[i * 3] = Math.cos(angle) * r + (Math.random() - 0.5) * scatter
    pos[i * 3 + 1] = (Math.random() - 0.5) * (1 - t) * 26 * Math.random()
    pos[i * 3 + 2] = Math.sin(angle) * r + (Math.random() - 0.5) * scatter
    const c = inner.clone().lerp(outer, Math.min(1, t * 1.3))
    if (Math.random() < 0.06 && t > 0.3) c.lerp(pink, 0.8) // 星形成領域
    const b = 0.75 + Math.random() * 0.5
    col.set([c.r * b, c.g * b, c.b * b], i * 3)
    size[i] = 2.2 + Math.pow(Math.random(), 8) * 8 + (1 - t) * 2.4
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 3))
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
  const mat = pointsMaterial(pixelRatio)
  const pts = new THREE.Points(g, mat)

  // 中心の明るいバルジ
  const bulgeMat = new THREE.SpriteMaterial({
    map: radialTexture('#fff1d6'),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0,
  })
  const bulge = new THREE.Sprite(bulgeMat)
  bulge.scale.set(170, 170, 1)

  const group = new THREE.Group()
  group.add(pts, bulge)
  group.rotation.set(-1.05, 0, 0.35)
  return {
    group,
    setAlpha(a) {
      mat.uniforms.uAlpha.value = a
      bulgeMat.opacity = a * 0.75
      group.visible = a > 0.002
    },
    update(dt) {
      pts.rotation.y += dt * 0.035
    },
    dispose: () => disposeGroup(group),
  }
}

// ───────────────────────── PLANET ─────────────────────────

const PLANET_FRAG = /* glsl */ `
precision highp float;
varying vec3 vNormalW;
varying vec3 vPos;
uniform float uAlpha;
uniform float uTime;
uniform vec3 uLight;
float hash(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float noise(vec3 p){
  vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(hash(i), hash(i+vec3(1,0,0)), f.x), mix(hash(i+vec3(0,1,0)), hash(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i+vec3(0,0,1)), hash(i+vec3(1,0,1)), f.x), mix(hash(i+vec3(0,1,1)), hash(i+vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
void main(){
  vec3 p = normalize(vPos);
  float h = fbm(p * 2.2);
  float lat = abs(p.y);
  vec3 deep = vec3(0.02, 0.09, 0.22), shallow = vec3(0.05, 0.25, 0.42);
  vec3 land = mix(vec3(0.16, 0.30, 0.12), vec3(0.42, 0.36, 0.22), smoothstep(0.55, 0.7, h));
  vec3 col = mix(deep, shallow, smoothstep(0.35, 0.5, h));
  col = mix(col, land, smoothstep(0.5, 0.53, h));
  col = mix(col, vec3(0.92), smoothstep(0.78, 0.9, lat + h * 0.15)); // 極冠
  float cloud = smoothstep(0.55, 0.8, fbm(p * 3.5 + vec3(uTime * 0.01, 0.0, 0.0)));
  col = mix(col, vec3(1.0), cloud * 0.75);
  float diff = max(dot(normalize(vNormalW), normalize(uLight)), 0.0);
  float night = smoothstep(0.15, -0.1, dot(normalize(vNormalW), normalize(uLight)));
  vec3 lit = col * (0.04 + diff * 1.05);
  gl_FragColor = vec4(lit * (1.0 - night * 0.2), uAlpha);
}
`
const PLANET_VERT = /* glsl */ `
varying vec3 vNormalW;
varying vec3 vPos;
void main(){
  vPos = position;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`
const ATMO_FRAG = /* glsl */ `
varying vec3 vNormalW;
varying vec3 vPos;
uniform float uAlpha;
uniform vec3 uLight;
uniform vec3 uCam;
void main(){
  vec3 n = normalize(vNormalW);
  vec3 v = normalize(uCam - vPos);
  float rim = pow(1.0 - abs(dot(n, v)), 3.0);
  float day = smoothstep(-0.3, 0.6, dot(n, normalize(uLight)));
  float a = rim * (0.25 + day) * uAlpha;
  gl_FragColor = vec4(vec3(0.45, 0.72, 1.0) * a, a);
}
`
const ATMO_VERT = /* glsl */ `
varying vec3 vNormalW;
varying vec3 vPos;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPos = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`

export function createPlanet(): Hero {
  const light = new THREE.Vector3(-1, 0.4, 0.6).normalize()
  const mat = new THREE.ShaderMaterial({
    vertexShader: PLANET_VERT,
    fragmentShader: PLANET_FRAG,
    transparent: true,
    uniforms: { uAlpha: { value: 0 }, uTime: { value: 0 }, uLight: { value: light } },
  })
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(130, 96, 64), mat)
  const atmoMat = new THREE.ShaderMaterial({
    vertexShader: ATMO_VERT,
    fragmentShader: ATMO_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    uniforms: { uAlpha: { value: 0 }, uLight: { value: light }, uCam: { value: new THREE.Vector3(0, 0, 220) } },
  })
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(138, 64, 48), atmoMat)
  const group = new THREE.Group()
  group.add(sphere, atmo)
  sphere.rotation.z = 0.41 // 地軸の傾き（約 23.4°）
  return {
    group,
    setAlpha(a) {
      mat.uniforms.uAlpha.value = a
      atmoMat.uniforms.uAlpha.value = a
      mat.depthWrite = a > 0.98
      group.visible = a > 0.002
    },
    update(dt, time, camera) {
      sphere.rotateY(dt * 0.05)
      mat.uniforms.uTime.value = time
      ;(atmoMat.uniforms.uCam.value as THREE.Vector3).copy(camera.position)
    },
    dispose: () => disposeGroup(group),
  }
}

// ───────────────────────── DNA ─────────────────────────

export function createDna(pixelRatio: number): Hero {
  const turns = 5
  const perTurn = 46
  const n = turns * perTurn
  const height = 360
  const radius = 46
  const pos = new Float32Array(n * 2 * 3)
  const col = new Float32Array(n * 2 * 3)
  const size = new Float32Array(n * 2)
  const a = new THREE.Color('#8ccfff')
  const b = new THREE.Color('#d6b978')
  const rungs: number[] = []
  const rungCol: number[] = []
  const pairs = [new THREE.Color('#7fd8a6'), new THREE.Color('#e9b66b'), new THREE.Color('#8ccfff'), new THREE.Color('#d98bb4')]
  for (let i = 0; i < n; i++) {
    const t = i / perTurn
    const ang = t * Math.PI * 2
    const y = (i / n - 0.5) * height
    for (let s = 0; s < 2; s++) {
      const ph = ang + s * Math.PI * 0.82 // 主溝・副溝のずれ
      const k = (i * 2 + s) * 3
      pos[k] = Math.cos(ph) * radius
      pos[k + 1] = y
      pos[k + 2] = Math.sin(ph) * radius
      const c = s === 0 ? a : b
      col.set([c.r, c.g, c.b], k)
      size[i * 2 + s] = 7
    }
    if (i % 4 === 0) {
      const p1 = [Math.cos(ang) * radius, y, Math.sin(ang) * radius]
      const ph2 = ang + Math.PI * 0.82
      const p2 = [Math.cos(ph2) * radius, y, Math.sin(ph2) * radius]
      rungs.push(...p1, ...p2)
      const c = pairs[(i / 4) % 4]
      rungCol.push(c.r, c.g, c.b, c.r, c.g, c.b)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 3))
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
  const mat = pointsMaterial(pixelRatio)
  const strands = new THREE.Points(g, mat)

  const lg = new THREE.BufferGeometry()
  lg.setAttribute('position', new THREE.Float32BufferAttribute(rungs, 3))
  lg.setAttribute('color', new THREE.Float32BufferAttribute(rungCol, 3))
  const lmat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })
  const lines = new THREE.LineSegments(lg, lmat)

  const helix = new THREE.Group()
  helix.add(strands, lines)
  const group = new THREE.Group()
  group.add(helix)
  group.rotation.z = -0.32
  return {
    group,
    setAlpha(al) {
      mat.uniforms.uAlpha.value = al
      lmat.opacity = al * 0.5
      group.visible = al > 0.002
    },
    update(dt) {
      helix.rotation.y += dt * 0.25
    },
    dispose: () => disposeGroup(group),
  }
}

function radialTexture(color: string) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')!
  const grd = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  grd.addColorStop(0, color)
  grd.addColorStop(0.25, 'rgba(255,230,190,0.45)')
  grd.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = grd
  ctx.fillRect(0, 0, 128, 128)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}
