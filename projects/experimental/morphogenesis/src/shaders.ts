// State texture: r = A (substrate), g = B (organism), b = species (0..1 across 4 presets),
// a = origin (0 = title, 1 = the visitor's brush); it is carried along with the organism as it grows.

export const INIT = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uSeed; uniform float uAspect;
float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
void main(){
  float letters = texture(uSeed, vUv).r;
  // a: origin of the living matter — 0 = grown from the title, 1 = inoculated by the visitor
  o = vec4(1., letters, 0., 0.);
}`;

export const SIM = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uState; uniform vec2 uTexel;
uniform vec4 uBrush;      // xy = from, zw = to (uv); radius in uBrushR
uniform float uBrushR, uBrushOn, uSpecies, uAspect; uniform vec2 uDish;
uniform sampler2D uTerritory; // blurred title: the only ground (besides the visitor's own growth) with nutrients
// presets (feed, kill): coral, labyrinth, mitosis, fingerprint
const vec2 P0 = vec2(.0545, .062), P1 = vec2(.029, .057), P2 = vec2(.0367, .0649), P3 = vec2(.037, .06);
vec2 preset(float s){
  float x = s * 3.;
  return x < 1. ? mix(P0, P1, x) : x < 2. ? mix(P1, P2, x - 1.) : mix(P2, P3, x - 2.);
}
float segDist(vec2 p, vec2 a, vec2 b){
  vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-8), 0., 1.);
  return length(pa - ba * h);
}
void main(){
  vec4 c = texture(uState, vUv);
  vec2 l = vec2(0.);
  l += texture(uState, vUv + vec2(-uTexel.x, 0.)).rg * .2;
  l += texture(uState, vUv + vec2( uTexel.x, 0.)).rg * .2;
  l += texture(uState, vUv + vec2(0., -uTexel.y)).rg * .2;
  l += texture(uState, vUv + vec2(0.,  uTexel.y)).rg * .2;
  l += texture(uState, vUv + uTexel * vec2(-1., -1.)).rg * .05;
  l += texture(uState, vUv + uTexel * vec2( 1., -1.)).rg * .05;
  l += texture(uState, vUv + uTexel * vec2(-1.,  1.)).rg * .05;
  l += texture(uState, vUv + uTexel * vec2( 1.,  1.)).rg * .05;
  l -= c.rg;
  vec2 fk = preset(c.b);
  // Nutrients exist only around the word and around the visitor's own growth, so the specimen's
  // silhouette IS the title plus the gesture — not a generic oval. The screen edge is a hard limit.
  float territory = texture(uTerritory, vUv).r;
  vec2 dq = (vUv - .5) / vec2(.47, .45);
  float wob = sin(atan(dq.y, dq.x) * 3. + uDish.x) * .06 + sin(atan(dq.y, dq.x) * 5. + uDish.y) * .04;
  float edge = smoothstep(.9, 1.04, length(dq) - wob);
  float fertile = max(smoothstep(.12, .55, territory), smoothstep(.15, .6, c.a));
  fk.y += max((1. - fertile) * .028, edge * .03);
  float abb = c.r * c.g * c.g;
  float A = c.r + (1.0 * l.x - abb + fk.x * (1. - c.r));
  float B = c.g + (.5 * l.y + abb - (fk.y + fk.x) * c.g);
  float species = c.b;
  // origin travels WITH the organism: B-weighted average of living neighbours (substrate is not a sink)
  vec4 n0 = texture(uState, vUv + vec2(uTexel.x, 0.)), n1 = texture(uState, vUv - vec2(uTexel.x, 0.));
  vec4 n2 = texture(uState, vUv + vec2(0., uTexel.y)), n3 = texture(uState, vUv - vec2(0., uTexel.y));
  float wsum = n0.g + n1.g + n2.g + n3.g + c.g + 1e-4;
  float carried = (n0.a*n0.g + n1.a*n1.g + n2.a*n2.g + n3.a*n3.g + c.a*c.g) / wsum;
  float age = c.g > .05 ? carried : c.a;   // averaging (not max): origin blends at the meeting line instead of conquering
  if (uBrushOn > .5) {
    vec2 asp = vec2(uAspect, 1.);
    float d = segDist(vUv * asp, uBrush.xy * asp, uBrush.zw * asp);
    float core = 1. - smoothstep(uBrushR * .45, uBrushR, d);
    B = mix(B, .9, core * .9);
    A = mix(A, .25, core * .5);
    // the brush also changes the species of the ground it touches (soft edge = gradual mutation)
    float halo = 1. - smoothstep(uBrushR * 1.2, uBrushR * 4., d);
    species = mix(species, uSpecies, halo * .35);
    age = mix(age, 1., core);
  }
  o = vec4(clamp(A, 0., 1.), clamp(B, 0., 1.), species, min(age, 1.));
}`;

export const DRAW = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uState; uniform vec2 uTexel; uniform vec2 uRes; uniform float uTime; uniform vec2 uLight; uniform float uLife; // 0 in the specimen hold → 1 once growing
float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x), u.y); }
float H(vec2 uv){ return smoothstep(.12, .38, texture(uState, uv).g); }
vec3 film(float t){ return .55 + .45 * cos(6.28318 * (t * vec3(1., .92, .85) + vec3(.02, .22, .52))); } // bismuth: gold → magenta → blue // thin-film interference

void main(){
  vec2 uv = vUv;
  float h = H(uv);
  vec2 e = uTexel * 1.5;
  float hx = H(uv + vec2(e.x, 0.)) - H(uv - vec2(e.x, 0.));
  float hy = H(uv + vec2(0., e.y)) - H(uv - vec2(0., e.y));
  vec3 n = normalize(vec3(-hx * 2.2, -hy * 2.2, 1.));
  vec3 L = normalize(vec3(uLight, .55));
  float diff = clamp(dot(n, L), 0., 1.);
  vec3 V = vec3(0., 0., 1.);
  float spec = pow(clamp(dot(reflect(-L, n), V), 0., 1.), 22.);
  float slope = clamp(length(vec2(hx, hy)) * 2.6, 0., 1.);

  // cast shadow: is the relief taller toward the light?
  vec2 toL = normalize(uLight) * uTexel * .9;
  float occ = 0.;
  for (int i = 1; i <= 3; i++) occ = max(occ, (H(uv + toL * float(i)) - h) * (1. - float(i) * .22));
  float shadow = 1. - smoothstep(0., .3, occ) * .12;

  // paper with fibre
  float fibre = noise(uv * uRes * vec2(.08, .6)) * .5 + noise(uv * uRes * .25) * .5;
  vec3 paper = vec3(.925, .9, .85) * (.965 + .05 * fibre);
  paper *= .9 + .1 * diff;                    // paper also embossed slightly

  // the organism: dark nacre body; structural colour lives on its slopes and sweeps as the lamp circles
  float origin = texture(uState, uv).a;
  float mine = smoothstep(.15, .55, origin);
  vec3 body = mix(vec3(.35, .22, .12), vec3(.12, .18, .44), mine); // title: warm umber · visitor: deep indigo // title: warm bronze-graphite · visitor: indigo nacre
  float phase = h * .7 + slope * .35 + dot(n.xy, uLight) * .18 + mix(.05, .5, mine) + uTime * .004; // title film gold-magenta, visitor film blue-green
  vec3 irid = film(phase);
  vec3 col = mix(paper * shadow, body * (.55 + .6 * diff), h * .86);
  float filmW = mix(.14, .42, mine) * smoothstep(.3, .75, slope);       // structural colour only on steep slopes; restrained on title matter
  col = mix(col, irid * (.35 + .75 * diff), clamp(filmW * h, 0., .8) * uLife);
  col += spec * h * .3 * smoothstep(.3, .6, texture(uState, uv).g);   // no glare on the thin fringe (the old centre smear)

  // soft vignette like a lit specimen tray
  vec2 q = uv - .5; col *= 1. - .18 * dot(q, q) * 2.;
  col += (hash(gl_FragCoord.xy + uTime) - .5) / 255.;
  o = vec4(col, 1.);
}`;
