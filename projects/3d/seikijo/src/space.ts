import * as THREE from "three";
import { rng } from "./noise";

/** Stars with physically-flavoured colours (blackbody tint) and a few bright ones. */
export function stars(count = 6000) {
  const r = rng(11), pos: number[] = [], col: number[] = [], size: number[] = [];
  const tints = [new THREE.Color("#9db4ff"), new THREE.Color("#cad7ff"), new THREE.Color("#fff4ea"), new THREE.Color("#ffd2a1"), new THREE.Color("#ffb46b")];
  const v = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    v.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize().multiplyScalar(480);
    pos.push(v.x, v.y, v.z);
    const c = tints[Math.floor(Math.pow(r(), 0.8) * tints.length)];
    const b = 0.35 + Math.pow(r(), 6) * 2.4;
    col.push(c.r * b, c.g * b, c.b * b);
    size.push(0.8 + Math.pow(r(), 8) * 3.5);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute("size", new THREE.Float32BufferAttribute(size, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { uPx: { value: Math.min(devicePixelRatio, 2) } },
    vertexShader: `attribute float size; varying vec3 vC; uniform float uPx;
      void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = size * uPx; }`,
    fragmentShader: `varying vec3 vC; void main(){ float d = length(gl_PointCoord - .5); float a = smoothstep(.5, .0, d); gl_FragColor = vec4(vC * a, 1.); }`,
    vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  return new THREE.Points(g, m);
}

/** The galaxy's dust lane: a faint warm band across the sky (no neon nebula). */
export function skyBand() {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `varying vec3 vD;
      float h(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float n(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
        return mix(mix(mix(h(i), h(i+vec3(1,0,0)), f.x), mix(h(i+vec3(0,1,0)), h(i+vec3(1,1,0)), f.x), f.y),
                   mix(mix(h(i+vec3(0,0,1)), h(i+vec3(1,0,1)), f.x), mix(h(i+vec3(0,1,1)), h(i+vec3(1,1,1)), f.x), f.y), f.z); }
      float fbm(vec3 p){ float v = 0., a = .5; for (int i = 0; i < 5; i++){ v += a * n(p); p *= 2.07; a *= .5; } return v; }
      void main(){
        vec3 N = normalize(vec3(.25, .9, .35));
        float d = dot(vD, N);
        float band = exp(-d*d * 34.);
        float dust = fbm(vD * 5.);
        float lanes = smoothstep(.45, .7, fbm(vD * 9. + 3.));     // dark dust lanes cut through the glow
        vec3 glow = mix(vec3(.02, .018, .016), vec3(.085, .066, .05), dust) * band * (1. - lanes * .8);
        glow += vec3(.004, .006, .011) * (1. - band);              // faint cold sky elsewhere
        gl_FragColor = vec4(glow, 1.);
      }`,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(500, 48, 24), m);
}

/** A vast planet below: ocean and cloud bands, terminator, thin atmosphere on the lit limb. */
export function planet(sunDir: THREE.Vector3) {
  const m = new THREE.ShaderMaterial({
    uniforms: { uSun: { value: sunDir.clone().normalize() }, uTime: { value: 0 } },
    vertexShader: `varying vec3 vN; varying vec3 vP; varying vec3 vW;
      void main(){ vN = normalize(mat3(modelMatrix) * normal); vP = position; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform vec3 uSun; uniform float uTime; varying vec3 vN; varying vec3 vP; varying vec3 vW;
      float h(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float n(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
        return mix(mix(mix(h(i), h(i+vec3(1,0,0)), f.x), mix(h(i+vec3(0,1,0)), h(i+vec3(1,1,0)), f.x), f.y),
                   mix(mix(h(i+vec3(0,0,1)), h(i+vec3(1,0,1)), f.x), mix(h(i+vec3(0,1,1)), h(i+vec3(1,1,1)), f.x), f.y), f.z); }
      float fbm(vec3 p){ float v = 0., a = .5; for (int i = 0; i < 6; i++){ v += a * n(p); p *= 2.03; a *= .5; } return v; }
      void main(){
        vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
        vec3 p = normalize(vP);
        float land = smoothstep(.52, .56, fbm(p * 3.2));
        float cloud = smoothstep(.5, .75, fbm(p * vec3(6., 14., 6.) + vec3(uTime * .002, 0., 0.)));
        vec3 surf = mix(vec3(.02, .045, .07), vec3(.09, .085, .065), land);
        surf = mix(surf, vec3(.5, .52, .55), cloud * .7);   // kept dim: the planet is scale, not the subject
        float day = dot(N, uSun);
        float lit = smoothstep(-.08, .25, day);
        vec3 col = surf * lit * 1.3;
        col += vec3(1., .45, .2) * smoothstep(.12, 0., abs(day)) * .12 * (1. - cloud);   // warm terminator
        float rim = pow(1. - max(dot(N, V), 0.), 4.);
        col += vec3(.3, .5, .85) * rim * smoothstep(-.3, .4, day) * .8;               // atmosphere on the lit limb
        gl_FragColor = vec4(col, 1.);
      }`,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(170, 128, 64), m);
}

/** The visible star the castle is lit by: a hot core that bloom turns into a glow. */
export function sun(dir: THREE.Vector3) {
  const s = new THREE.Mesh(new THREE.SphereGeometry(3.2, 24, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 5.6, 5) }));
  s.position.copy(dir).normalize().multiplyScalar(420);
  return s;
}
