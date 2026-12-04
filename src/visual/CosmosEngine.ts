import * as THREE from 'three'
import type { Camera } from '../../shared/scene.ts'
import { LOOK_KEYS_NUM, LOOK_KEYS_VEC, type Look } from './looks.ts'
import { createDna, createGalaxy, createPlanet, type Hero, type HeroName } from './heroes.ts'

/**
 * CosmosEngine — ORIGIN VISUAL のプロシージャル基盤（Three.js）
 *
 * 素材がなくても上品に成立する「宇宙的な空間」を常時描画する。
 *  - 背景グラデーション + fBm ノイズの星雲（フルスクリーンシェーダ）
 *  - 瞬く星（Points / 加算合成）
 *  - 中心光（ビッグバン等）、漂う光の粒子、時空グリッド、軌道リング
 * Look パラメータは毎フレーム目標値へ減衰補間されるため、どの変化も滑らかになる。
 */

const NEBULA_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.9999, 1.0); }
`
const NEBULA_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform vec2 uRes;
uniform vec2 uOffset;
uniform vec3 uTop, uBottom, uA, uB;
uniform float uNebula;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), u.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), u.x), u.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 6; i++) { v += a * noise(p); p = r * p * 2.03 + 11.7; a *= 0.5; }
  return v;
}
void main(){
  vec2 uv = vUv;
  vec2 p = (uv - 0.5) * vec2(uRes.x / uRes.y, 1.0) * 2.2 + uOffset;
  float t = uTime * 0.012;
  vec3 col = mix(uBottom, uTop, smoothstep(0.0, 1.0, uv.y));
  vec2 q = vec2(fbm(p + t), fbm(p - t + 4.3));
  float n = fbm(p * 0.9 + q * 1.6 + vec2(t * 0.6, -t * 0.3));
  float m = smoothstep(0.35, 0.95, n);
  vec3 neb = mix(uA, uB, clamp(q.x * 1.4 - 0.2, 0.0, 1.0));
  col += neb * m * m * uNebula * 0.95;
  col += uA * pow(max(n - 0.45, 0.0), 2.0) * uNebula * 1.6;
  // vignette
  float d = length((uv - 0.5) * vec2(1.0, 0.85));
  col *= 1.0 - smoothstep(0.35, 0.95, d) * 0.65;
  // film grain (very subtle)
  col += (hash(uv * uRes + fract(uTime)) - 0.5) * 0.012;
  gl_FragColor = vec4(col, 1.0);
}
`

const STAR_VERT = /* glsl */ `
attribute float aSize;
attribute float aPhase;
uniform float uTime;
uniform float uPixelRatio;
varying float vTw;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  vTw = 0.65 + 0.35 * sin(uTime * (0.6 + aPhase) + aPhase * 40.0);
  gl_PointSize = aSize * uPixelRatio * (700.0 / -mv.z);
}
`
const STAR_FRAG = /* glsl */ `
uniform float uIntensity;
uniform vec3 uColor;
varying float vTw;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float a = smoothstep(0.5, 0.0, d);
  a = pow(a, 2.2) * vTw * uIntensity;
  if (a < 0.003) discard;
  gl_FragColor = vec4(uColor * a, a);
}
`

const CORE_FRAG = /* glsl */ `
uniform float uIntensity;
uniform vec3 uColor;
uniform float uTime;
varying vec2 vUv;
void main(){
  vec2 c = vUv - 0.5;
  float d = length(c);
  float pulse = 1.0 + 0.04 * sin(uTime * 0.8);
  float g = exp(-d * 9.0 / pulse) + 0.35 * exp(-d * 3.2);
  float a = g * uIntensity;
  gl_FragColor = vec4(uColor * a, a);
}
`
const PLAIN_VERT = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`

type Vec3 = [number, number, number]

function makeStars(count: number, radius: number, sizeMin: number, sizeMax: number) {
  const pos = new Float32Array(count * 3)
  const size = new Float32Array(count)
  const phase = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    // 球殻上にランダム分布
    const u = Math.random() * 2 - 1
    const th = Math.random() * Math.PI * 2
    const r = radius * (0.35 + 0.65 * Math.cbrt(Math.random()))
    const s = Math.sqrt(1 - u * u)
    pos[i * 3] = r * s * Math.cos(th)
    pos[i * 3 + 1] = r * u
    pos[i * 3 + 2] = r * s * Math.sin(th)
    // 小さい星が多く、明るい星は少ない
    size[i] = sizeMin + (sizeMax - sizeMin) * Math.pow(Math.random(), 6)
    phase[i] = Math.random()
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
  g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1))
  return g
}

export class CosmosEngine {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(55, 1, 0.1, 4000)
  private lastFrame = performance.now()
  private raf = 0
  private ro: ResizeObserver
  private time = 0

  private nebulaMat: THREE.ShaderMaterial
  private starMat: THREE.ShaderMaterial
  private dustMat: THREE.ShaderMaterial
  private coreMat: THREE.ShaderMaterial
  private stars: THREE.Points
  private dust: THREE.Points
  private grid: THREE.GridHelper
  private rings: THREE.Group

  private current: Look
  private target: Look
  /** 補間速度（1/秒）。CROSSFADE では遅く、CUT では即時 */
  private blendRate = 1.2
  private cameraMode: Camera = 'DRIFT'
  private camT = 0
  private fovKick = 0
  private heroes = new Map<HeroName, Hero>()
  private heroActive: HeroName = 'NONE'
  private heroTarget: HeroName = 'NONE'
  private heroAlpha = 0
  /** 図解表示中は 3D オブジェクトを右へ寄せて控えめにする（図解の可読性を優先） */
  private asideTarget = 0
  private aside = 0
  private paused = false

  private host: HTMLElement

  constructor(host: HTMLElement, initial: Look) {
    this.host = host
    this.current = structuredClone(initial)
    this.target = structuredClone(initial)

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.domElement.style.display = 'block'
    this.renderer.domElement.style.width = '100%'
    this.renderer.domElement.style.height = '100%'
    host.appendChild(this.renderer.domElement)

    // nebula backdrop
    this.nebulaMat = new THREE.ShaderMaterial({
      vertexShader: NEBULA_VERT,
      fragmentShader: NEBULA_FRAG,
      depthWrite: false,
      depthTest: false,
      uniforms: {
        uTime: { value: 0 },
        uRes: { value: new THREE.Vector2(1, 1) },
        uOffset: { value: new THREE.Vector2() },
        uTop: { value: new THREE.Color() },
        uBottom: { value: new THREE.Color() },
        uA: { value: new THREE.Color() },
        uB: { value: new THREE.Color() },
        uNebula: { value: 0 },
      },
    })
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.nebulaMat)
    quad.frustumCulled = false
    quad.renderOrder = -10
    this.scene.add(quad)

    const additive = (color: string) =>
      new THREE.ShaderMaterial({
        vertexShader: STAR_VERT,
        fragmentShader: STAR_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uPixelRatio: { value: this.renderer.getPixelRatio() },
          uIntensity: { value: 1 },
          uColor: { value: new THREE.Color(color) },
        },
      })

    this.starMat = additive('#e8f1ff')
    this.stars = new THREE.Points(makeStars(7000, 1600, 1.2, 9), this.starMat)
    this.scene.add(this.stars)

    this.dustMat = additive('#d6b978')
    this.dust = new THREE.Points(makeStars(900, 260, 1.5, 5), this.dustMat)
    this.scene.add(this.dust)

    this.coreMat = new THREE.ShaderMaterial({
      vertexShader: PLAIN_VERT,
      fragmentShader: CORE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uIntensity: { value: 0 }, uColor: { value: new THREE.Color() }, uTime: { value: 0 } },
    })
    const core = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), this.coreMat)
    core.position.set(0, 0, -400)
    this.scene.add(core)

    this.grid = new THREE.GridHelper(2400, 48, 0x8ccfff, 0x273244)
    this.grid.position.y = -160
    const gm = this.grid.material as THREE.Material
    gm.transparent = true
    gm.depthWrite = false
    this.scene.add(this.grid)

    this.rings = new THREE.Group()
    for (let i = 1; i <= 5; i++) {
      const r = 70 * i
      const pts = Array.from({ length: 257 }, (_, k) => {
        const a = (k / 256) * Math.PI * 2
        return new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)
      })
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: 0x8ccfff, transparent: true, depthWrite: false }),
      )
      this.rings.add(line)
    }
    this.rings.rotation.x = -0.35
    this.rings.position.z = -380
    this.scene.add(this.rings)

    this.camera.position.set(0, 0, 220)
    this.heroTarget = initial.hero
    this.heroActive = initial.hero
    this.heroAlpha = initial.hero === 'NONE' ? 0 : 1

    this.ro = new ResizeObserver(() => this.resize())
    this.ro.observe(host)
    this.resize()
    this.applyUniforms()
    this.loop()
  }

  /** 新しい Look を目標に設定。rate=Infinity で即時切替 */
  setLook(look: Look, rate = 1.2) {
    this.target = structuredClone(look)
    this.blendRate = rate
    this.heroTarget = look.hero
    if (!Number.isFinite(rate)) {
      this.current = structuredClone(look)
      this.heroActive = look.hero
      this.heroAlpha = look.hero === 'NONE' ? 0 : 1
    }
  }

  /**
   * 不透明な素材が全面を覆っている間は描画を止めて GPU を空ける（OBS 収録時の負荷対策）
   */
  setPaused(p: boolean) {
    if (p === this.paused) return
    this.paused = p
    if (!p) this.lastFrame = performance.now()
  }

  /** 図解レイヤーの表示状態を伝える */
  setGraphicActive(on: boolean) {
    this.asideTarget = on ? 1 : 0
  }

  private hero(name: HeroName): Hero | undefined {
    if (name === 'NONE') return undefined
    let h = this.heroes.get(name)
    if (!h) {
      const pr = this.renderer.getPixelRatio()
      h = name === 'GALAXY' ? createGalaxy(pr) : name === 'PLANET' ? createPlanet() : createDna(pr)
      // 画面下 1/3 はテロップ用に空けるため、少し上に置く
      h.group.position.set(0, 70, -400)
      h.setAlpha(0)
      this.scene.add(h.group)
      this.heroes.set(name, h)
    }
    return h
  }

  private updateHero(dt: number) {
    // 切替: 現在のオブジェクトをフェードアウト → 入れ替え → フェードイン
    if (this.heroActive !== this.heroTarget) {
      this.heroAlpha -= dt * 1.4
      if (this.heroAlpha <= 0) {
        this.hero(this.heroActive)?.setAlpha(0)
        this.heroActive = this.heroTarget
        this.heroAlpha = 0
      }
    } else if (this.heroActive !== 'NONE' && this.heroAlpha < 1) {
      this.heroAlpha = Math.min(1, this.heroAlpha + dt * 0.7)
    }
    this.aside += (this.asideTarget - this.aside) * Math.min(1, dt * 1.6)
    const h = this.hero(this.heroActive)
    if (h) {
      const a = this.aside * this.aside * (3 - 2 * this.aside)
      h.group.position.x = 170 * a
      h.setAlpha(this.heroAlpha * this.heroAlpha * (3 - 2 * this.heroAlpha) * (1 - 0.6 * a))
      h.update(dt, this.time, this.camera)
    }
  }

  setCamera(mode: Camera, reset = false) {
    this.cameraMode = mode
    if (reset) this.camT = 0
  }

  /** ZOOM トランジション用: 画角を一時的に狭めて戻す */
  kick(amount = 18) {
    this.fovKick = amount
  }

  private resize() {
    const w = Math.max(1, this.host.clientWidth)
    const h = Math.max(1, this.host.clientHeight)
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    const pr = this.renderer.getPixelRatio()
    ;(this.nebulaMat.uniforms.uRes.value as THREE.Vector2).set(w * pr, h * pr)
  }

  private blend(dt: number) {
    const k = Number.isFinite(this.blendRate) ? 1 - Math.exp(-this.blendRate * dt) : 1
    const c = this.current as unknown as Record<string, number | Vec3>
    const t = this.target as unknown as Record<string, number | Vec3>
    for (const key of LOOK_KEYS_NUM) c[key] = (c[key] as number) + ((t[key] as number) - (c[key] as number)) * k
    for (const key of LOOK_KEYS_VEC) {
      const a = c[key] as Vec3
      const b = t[key] as Vec3
      c[key] = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
    }
  }

  private applyUniforms() {
    const L = this.current
    const u = this.nebulaMat.uniforms
    ;(u.uTop.value as THREE.Color).setRGB(...L.bgTop)
    ;(u.uBottom.value as THREE.Color).setRGB(...L.bgBottom)
    ;(u.uA.value as THREE.Color).setRGB(...L.nebulaA)
    ;(u.uB.value as THREE.Color).setRGB(...L.nebulaB)
    u.uNebula.value = L.nebula
    this.starMat.uniforms.uIntensity.value = L.stars
    this.dustMat.uniforms.uIntensity.value = L.dust * 0.8
    this.coreMat.uniforms.uIntensity.value = L.core
    ;(this.coreMat.uniforms.uColor.value as THREE.Color).setRGB(...L.coreColor)
    ;(this.grid.material as THREE.Material).opacity = L.grid * 0.35
    this.grid.visible = L.grid > 0.01
    this.rings.children.forEach((r, i) => {
      ;((r as THREE.Line).material as THREE.Material).opacity = L.rings * (0.35 - i * 0.05)
    })
    this.rings.visible = L.rings > 0.01
  }

  private updateCamera(dt: number) {
    this.camT += dt * this.current.speed
    const t = this.camT
    const cam = this.camera
    let x = 0, y = 0, z = 220
    switch (this.cameraMode) {
      case 'STATIC':
        break
      case 'SLOW_ZOOM_IN':
        z = 220 - Math.min(t * 3.2, 170)
        break
      case 'SLOW_ZOOM_OUT':
        z = 60 + Math.min(t * 3.2, 260)
        break
      case 'ORBIT':
        x = Math.sin(t * 0.05) * 220
        z = Math.cos(t * 0.05) * 220
        y = Math.sin(t * 0.03) * 30
        break
      case 'PAN_LEFT':
        x = -t * 2.2
        break
      case 'PAN_RIGHT':
        x = t * 2.2
        break
      case 'DRIFT':
      default:
        x = Math.sin(t * 0.045) * 26
        y = Math.sin(t * 0.031) * 14
        z = 220 + Math.sin(t * 0.02) * 20
    }
    // 慣性を持たせてカメラモード切替時も跳ねないようにする
    const k = 1 - Math.exp(-1.6 * dt)
    cam.position.x += (x - cam.position.x) * k
    cam.position.y += (y - cam.position.y) * k
    cam.position.z += (z - cam.position.z) * k
    cam.lookAt(0, 0, -400)

    this.fovKick *= Math.exp(-2.2 * dt)
    const fov = 55 - this.fovKick
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov
      cam.updateProjectionMatrix()
    }
    ;(this.nebulaMat.uniforms.uOffset.value as THREE.Vector2).set(cam.position.x * 0.0012, cam.position.y * 0.0012)
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop)
    if (this.paused) return
    const now = performance.now()
    const dt = Math.min((now - this.lastFrame) / 1000, 0.1)
    this.lastFrame = now
    this.time += dt * this.current.speed
    this.blend(dt)
    this.applyUniforms()
    this.updateCamera(dt)

    this.nebulaMat.uniforms.uTime.value = this.time
    this.starMat.uniforms.uTime.value = this.time
    this.dustMat.uniforms.uTime.value = this.time
    this.coreMat.uniforms.uTime.value = this.time
    this.stars.rotation.y += dt * 0.004 * this.current.speed
    this.dust.rotation.y -= dt * 0.012 * this.current.speed
    this.dust.rotation.x += dt * 0.004 * this.current.speed
    this.rings.rotation.z += dt * 0.02 * this.current.speed
    this.updateHero(dt)

    this.renderer.render(this.scene, this.camera)
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.ro.disconnect()
    this.heroes.forEach((h) => h.dispose())
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh
      m.geometry?.dispose()
      const mat = m.material as THREE.Material | THREE.Material[] | undefined
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose())
      else mat?.dispose()
    })
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
