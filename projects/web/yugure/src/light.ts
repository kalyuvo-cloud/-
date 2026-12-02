// Full-screen fragment shader: western sun through a shoji screen, fading into a single lamp.
// One quad, one program, no textures. uHour: 0 = 17:40, 1 = 19:20.
const VERT = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes; uniform float uTime; uniform float uHour; uniform vec2 uMouse; uniform float uMobile;
out vec4 o;

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), u.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), u.x), u.y); }
float fbm(vec2 p){ float v = 0., a = .5; mat2 r = mat2(.8,-.6,.6,.8); for(int i=0;i<4;i++){ v += a*noise(p); p = r*p*2.03; a *= .5; } return v; }

// soft lattice shadow of a shoji frame, projected (sheared) onto the wall
float shoji(vec2 q, float soft){
  vec2 g = abs(fract(q) - .5);
  float lx = smoothstep(.5 - soft, .5, g.x + .035);
  float ly = smoothstep(.5 - soft, .5, g.y + .02);
  return max(lx, ly);
}

void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float asp = uRes.x / uRes.y;
  vec2 p = (uv - .5) * vec2(asp, 1.);
  float h = clamp(uHour, 0., 1.);
  float t = uTime * .03;

  // --- the western sun projected through a shoji screen: a sheared window of light with a lattice shadow
  mat2 shear = mat2(1., 0., -.62, 1.);
  float k = clamp(asp, .55, 1.);                    // portrait screens: smaller, higher window
  vec2 sunC = vec2(.30*asp - .12*h*asp, .10 - .42*h + (1. - k)*.55);
  vec2 sp = shear * (p - sunC);
  float soft = .025 + .14*h;                       // the shadow blurs as the light weakens
  vec2 halfSize = vec2(.36, .30 - .16*h) * k;
  vec2 d = abs(sp) - halfSize;
  float window = 1. - smoothstep(-soft, soft, max(d.x, d.y));
  vec2 cell = vec2(.118, .19) * k;                      // kumiko spacing
  vec2 g = abs(fract((sp + halfSize) / cell) - .5) * cell;
  float bars = 1. - min(smoothstep(.006, .006 + soft*.5, g.x), smoothstep(.005, .005 + soft*.5, g.y));
  float paper = fbm(sp * vec2(4., 26.) + t) * .55 + fbm(p * 6. - t) * .45;
  float sunStrength = pow(1. - h, 1.4);
  float glow = exp(-dot(sp, sp) * 2.6);             // light diffusing through washi into the room
  float sun = mix(.62, 1., (k - .55) / .45) * (window * (1. - bars*.88) * (.8 + .35*paper) + glow*.22) * sunStrength;
  vec3 amber = vec3(1., .58, .24);
  vec3 rose  = vec3(.95, .42, .36);
  vec3 sunCol = mix(amber, rose, smoothstep(.2, .7, h));

  // --- ambient room: warm umber at dusk, ink-blue at night
  vec3 duskAmb = vec3(.034, .018, .009);
  vec3 nightAmb = vec3(.0035, .0055, .016);
  vec3 col = mix(duskAmb, nightAmb, smoothstep(0., 1., h));
  col *= .7 + .6 * noise(p * 1.6 + vec2(t, -t));

  col += sunCol * sun * 1.05;
  // bounce light: the patch warms the whole room a little
  col += sunCol * .012 * sunStrength;

  // --- the lamp: lit as the sun leaves (lower left), plus a faint lamp that follows the cursor at night
  float lampOn = smoothstep(.55, .95, h);
  vec2 lampC = vec2(-.32*asp, -.28);
  float flick = .94 + .06 * noise(vec2(uTime * 2.1, 0.));
  float lamp = exp(-length((p - lampC) * vec2(1., 1.25)) * 3.2) * lampOn * flick;
  col += vec3(1., .5, .18) * lamp * .75 + vec3(1., .55, .2) * pow(lamp, 3.) * .8;
  vec2 m = (uMouse - .5) * vec2(asp, 1.);
  float hand = exp(-length(p - m) * 5.5) * smoothstep(.35, 1., h) * (1. - uMobile);
  col += vec3(1., .55, .25) * hand * .12;

  // vignette, tone map, grain-dither
  col *= 1. - .55 * pow(length(p * vec2(.8, 1.)), 2.2);
  col = col / (1. + col);              // Reinhard: keeps highlights soft like light through paper
  col = pow(col, vec3(1./2.2));
  col += (hash(gl_FragCoord.xy + fract(uTime)) - .5) / 255. * 2.;
  o = vec4(col, 1.);
}`;

export function createLight(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });
  if (!gl) return null;
  const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || "shader"); return s; };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || "link");
  gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const u = (n: string) => gl.getUniformLocation(prog, n);
  const uRes = u("uRes"), uTime = u("uTime"), uHour = u("uHour"), uMouse = u("uMouse"), uMobile = u("uMobile");
  const mobile = matchMedia("(pointer: coarse)").matches ? 1 : 0;

  // the image is soft light, so render below native resolution
  const scale = Math.min(devicePixelRatio, 1.5) * (mobile ? 0.5 : 0.75);
  const resize = () => {
    canvas.width = Math.round(innerWidth * scale); canvas.height = Math.round(innerHeight * scale);
    gl.viewport(0, 0, canvas.width, canvas.height);
  };
  resize(); addEventListener("resize", resize);

  return (time: number, hour: number, mouse: [number, number]) => {
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uTime, time); gl.uniform1f(uHour, hour);
    gl.uniform2f(uMouse, mouse[0], mouse[1]); gl.uniform1f(uMobile, mobile);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}
