// The whole score is synthesised offline on the same clock as the picture: deterministic and licence-clean.
const SR = 48000, DUR = 40;

function noiseBuffer(ctx: BaseAudioContext, secs: number) {
  const b = ctx.createBuffer(2, Math.floor(SR * secs), SR);
  let s = 1;
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = s / 1073741823.5 - 1; } }
  return b;
}
function env(g: AudioParam, pts: [number, number][]) { g.setValueAtTime(pts[0][1], pts[0][0]); for (const [t, v] of pts.slice(1)) g.linearRampToValueAtTime(v, t); }

export async function renderAudio(): Promise<string> {
  const ctx = new OfflineAudioContext(2, SR * DUR, SR);
  const master = ctx.createGain(); master.gain.value = 0.8;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3;
  master.connect(comp).connect(ctx.destination);
  const noise = noiseBuffer(ctx, DUR);

  // 1. drone: the sea's pressure. Two detuned saws, filtered dark.
  const droneG = ctx.createGain(); const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 220; lp.Q.value = 0.4;
  for (const [f, det] of [[55, 0], [55, 7], [82.4, -4]] as const) { const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = f; o.detune.value = det; o.connect(lp); o.start(0); }
  lp.connect(droneG).connect(master);
  env(droneG.gain, [[0, 0], [4, 0.07], [17, 0.09], [23, 0.13], [32, 0.1], [36, 0.12], [38.6, 0.0], [40, 0]]);
  env(lp.frequency, [[0, 120], [17, 260], [24, 600], [32, 300], [36, 500], [39, 120]]);

  // 2. wind & surf: band-passed noise that fades as the image becomes graphic
  const surf = ctx.createBufferSource(); surf.buffer = noise;
  const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 500; bp.Q.value = 0.6;
  const surfG = ctx.createGain(); surf.connect(bp).connect(surfG).connect(master); surf.start(0);
  const sp: [number, number][] = [[0, 0]]; for (let t = 0.5; t < 24; t += 0.5) sp.push([t, Math.min(1, t / 3) * (1 - Math.max(0, (t - 18) / 6)) * (0.05 + 0.035 * Math.sin(t * 0.9) + 0.02 * Math.sin(t * 2.3))]); sp.push([24.5, 0]);
  env(surfG.gain, sp);

  // 3. beam passes: a breath of air each time the light crosses the lens of the camera
  for (const t0 of [6.0, 10.3, 14.6]) {
    const s = ctx.createBufferSource(); s.buffer = noise; const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.Q.value = 2; const g = ctx.createGain();
    s.connect(f).connect(g).connect(master);
    env(f.frequency, [[t0 - 0.9, 300], [t0, 1800], [t0 + 0.9, 400]]); env(g.gain, [[t0 - 0.9, 0], [t0, 0.16], [t0 + 1.1, 0]]);
    s.start(t0 - 0.9, t0, 2.2);
  }

  // 4. foghorn: a distant fifth, soft triangle tone (no trailer 'hit'), at 0.6, 18 and 33
  for (const [t0, gain] of [[0.6, 0.07], [18, 0.09], [33, 0.06]] as const) {
    const g = ctx.createGain(); const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 380;
    for (const fr of [98, 147]) { const o = ctx.createOscillator(); o.type = "triangle"; o.frequency.value = fr; o.connect(f); o.start(t0); o.stop(t0 + 4); }
    f.connect(g).connect(master); env(g.gain, [[t0, 0], [t0 + 0.7, gain], [t0 + 2.6, gain * 0.8], [t0 + 3.8, 0]]);
  }

  // 5. the keeper's hours: a tick per beat (25–31), one bell per hour
  for (let k = 0; k < 7; k++) {
    const t0 = 25 + k;
    const c = ctx.createBufferSource(); c.buffer = noise; const hf = ctx.createBiquadFilter(); hf.type = "highpass"; hf.frequency.value = 3000; const cg = ctx.createGain();
    c.connect(hf).connect(cg).connect(master); env(cg.gain, [[t0, 0.25], [t0 + 0.02, 0]]); c.start(t0, 5 + k, 0.05);
    const o = ctx.createOscillator(); o.frequency.value = 1760; const og = ctx.createGain(); o.connect(og).connect(master);
    og.gain.setValueAtTime(0.04, t0); og.gain.exponentialRampToValueAtTime(1e-4, t0 + 0.12); o.start(t0); o.stop(t0 + 0.15);
  }

  // 6. title: a struck bronze bell, inharmonic partials, as the hand completes its circle
  for (const [t0, g0] of [[35.8, 0.16], [39.4, 0.05]] as const) {
    for (const [ratio, amp, decay] of [[1, 1, 6], [2.32, 0.5, 4], [3.01, 0.35, 3], [4.16, 0.22, 2], [5.43, 0.12, 1.5]] as const) {
      const o = ctx.createOscillator(); o.frequency.value = 130.8 * ratio; const g = ctx.createGain(); o.connect(g).connect(master);
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(g0 * amp, t0 + 0.005); g.gain.exponentialRampToValueAtTime(1e-4, Math.min(DUR, t0 + decay)); o.start(t0); o.stop(Math.min(DUR, t0 + decay));
    }
  }

  const buf = await ctx.startRendering();
  return "data:audio/wav;base64," + toWavBase64(buf);
}

function toWavBase64(b: AudioBuffer) {
  const n = b.length, ch = b.numberOfChannels, out = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); out.setUint32(4, 36 + n * ch * 2, true); w(8, "WAVE"); w(12, "fmt "); out.setUint32(16, 16, true); out.setUint16(20, 1, true);
  out.setUint16(22, ch, true); out.setUint32(24, SR, true); out.setUint32(28, SR * ch * 2, true); out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true);
  w(36, "data"); out.setUint32(40, n * ch * 2, true);
  const chans = [...Array(ch)].map((_, c) => b.getChannelData(c));
  for (let i = 0, o = 44; i < n; i++) for (let c = 0; c < ch; c++, o += 2) out.setInt16(o, Math.max(-1, Math.min(1, chans[c][i])) * 0x7fff, true);
  let bin = ""; const u8 = new Uint8Array(out.buffer); for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(bin);
}
