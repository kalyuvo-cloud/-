export const VERT = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;

export const FRAG = `#version 300 es
precision highp float;
out vec4 o;
uniform vec2 uRes; uniform float uT, uFrame;
uniform float uTheta, uHalfW, uLamp, uTrailK, uTrailMix, uLen;
uniform vec2 uPivot;
uniform float uSweep;
uniform float uSea, uHorizon, uLens, uLensA, uDial, uDialR, uTextGain, uGlow;
uniform sampler2D uText;
const float PI = 3.14159265, TAU = 6.2831853;
const vec3 LAMP = vec3(1.0, .84, .60);

float h1(float n){ return fract(sin(n * 127.1) * 43758.5453); }
float h2(vec2 p){ p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for(int i=0;i<5;i++){ s += a * vn(p); p = p * 2.03 + 11.7; a *= .5; } return s; }

void main(){
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);     // top-left pixel space
  float H = uRes.y;
  vec2 v = p - uPivot; float dist = length(v);
  float phi = atan(v.y, v.x);
  float d = mod(uTheta - phi + PI, TAU) - PI;                 // signed angle to beam centre
  float behind = mod(uTheta - phi, TAU);                       // angle since the beam passed
  float core = smoothstep(uHalfW, uHalfW * .3, abs(d)) * smoothstep(uLen, uLen * .92, dist);
  float trail = exp(-behind / max(uTrailK, 1e-3)) * smoothstep(uLen, uLen * .92, dist) * step(behind, uSweep);

  vec3 col = vec3(.0010, .0014, .0021);

  // --- atmosphere: mist and rain visible only inside light
  float mist = fbm(p / H * vec2(2.2, 5.) + vec2(uT * .06, -uT * .02));
  vec2 rp = mat2(.866, .5, -.5, .866) * p;                     // rain falls at 30deg
  float lane = floor(rp.x / 3.);
  float rain = step(.86, h1(lane)) * smoothstep(.0, .25, fract(rp.y / (70. + 60. * h1(lane + 7.)) - uT * (6. + 3. * h1(lane + 3.)) + h1(lane + 1.)))
             * (1. - smoothstep(.25, .5, fract(rp.y / (70. + 60. * h1(lane + 7.)) - uT * (6. + 3. * h1(lane + 3.)) + h1(lane + 1.))));
  float fall = 1. / (1. + dist / (uRes.x * .55));
  col += LAMP * core * uLamp * fall * (.05 + .55 * mist * mist + .9 * rain * uSea);

  // --- the swell, lit only along the wedge
  float yH = H * .62;
  if (p.y > yH && uSea > 0.) {
    float z = (p.y - yH) / H + .004;
    vec2 sp = vec2((p.x - uRes.x * .5) / H / z * .09, .22 / z);
    float w = fbm(sp * vec2(1., 1.6) + vec2(uT * .05, uT * .18));
    float spec = pow(smoothstep(.45, .85, w), 3.);
    float seaBeam = smoothstep(uHalfW * 1.8, 0., abs(d));
    col += LAMP * uSea * uLamp * spec * seaBeam * (.9 + 1.5 * z) * fall;
    col += vec3(.0025, .0035, .005) * uSea * w * (1. - z) + LAMP * .006 * uSea * uHorizon * w * exp(-z * 18.);
  }
  // horizon: a hairline that breathes in
  col += LAMP * uHorizon * (exp(-abs(p.y - yH) / 1.3) * .22 + exp(-abs(p.y - yH) / 40.) * .025) * uSea;

  // --- Fresnel lens: stepped prism rings; each ring catches light on its outer bevel and bends the beam
  if (uLensA > 0.) {
    float r = dist / max(uLens, 1.);
    float ringI = floor(r * 9.), band = fract(r * 9.);
    float inside = smoothstep(1.0, .985, r);
    float dRef = d + (mod(ringI, 2.) < .5 ? 1. : -1.) * .045 * (1. - r);            // refraction: alternate rings bend the beam
    float coreL = smoothstep(uHalfW * 1.3, uHalfW * .2, abs(dRef));
    float bevel = pow(band, 7.) * 1.2 + smoothstep(.06, .0, band) * .25;          // bright outer bevel, dark seam
    float panel = .3 + .7 * pow(.5 + .5 * cos((phi - uTheta) * 8.), 8.);          // eight bullseye panels
    col += LAMP * uLensA * inside * (.012 + bevel * panel * (.18 + coreL * 2.2 + trail * .4) + coreL * .25 * (1. - band));
    col *= 1. - uLensA * smoothstep(.035, .0, band) * inside * .6;                 // seams cut the light
  }
  // --- the dial: 60 ticks, long every 5, lit by the hand's trail
  if (uDial > 0.) {
    float a = fract((phi + PI * .5) / TAU) * 60.;
    float ti = floor(a + .5), fa = abs(a - ti);
    bool major = mod(ti, 5.) < .5;
    float len = major ? H * .05 : H * .022;
    float w = major ? .10 : .06;
    float tick = smoothstep(w, w * .4, fa) * step(uDialR - len, dist) * step(dist, uDialR);
    col += LAMP * uDial * tick * (.10 + .9 * trail) * (major ? 1. : .6);
    col += LAMP * uDial * .05 * smoothstep(1.5, 0., abs(dist - uDialR - 10.)) ;
  }

  // --- lamp glow at the pivot
  col += LAMP * uGlow * (exp(-dist / 10.) * 1.4 + exp(-dist / 90.) * .12);

  // --- credits: exist only in the light, then linger as an afterimage
  vec2 uv = p / uRes;
  float txt = texture(uText, uv).a;
  float tcore = smoothstep(uHalfW * 1.6, uHalfW * .3, abs(d));
  float ttrail = exp(-behind / max(uTrailK, 1e-3)) * step(behind, uSweep);
  float lit = tcore * fall * 2.2 + uTrailMix * ttrail;
  col += LAMP * txt * clamp(lit, 0., 1.) * uTextGain;

  // tone, grain, vignette
  col = 1. - exp(-col * 1.6);
  float vig = smoothstep(1.25, .35, length((uv - .5) * vec2(1.4, 1.)));
  col *= mix(.55, 1., vig);
  col = pow(max(col, 0.), vec3(1. / 2.2));
  float g = h2(p + fract(uFrame * .6180339) * 1000.) - .5;
  col += g * .028 * (.25 + col);
  o = vec4(col, 1.);
}`;
