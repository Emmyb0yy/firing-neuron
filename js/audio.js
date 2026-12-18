// Sound, made from code. The page plays it through Web Audio and the video
// mixes the same samples offline, so both sound alike.
//   spike:   the crackle of a spike, as heard on a lab audio monitor
//   input:   a soft low tap for each volley of inputs reaching the dendrites
//   release: a small glassy tick when vesicles empty into the cleft
//   click:   the video's pointer

function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export function synth(kind, sampleRate = 48000, intensity = 1) {
  const r = rng({ spike: 5, input: 9, release: 13, click: 3 }[kind] || 1);
  if (kind === 'click') {
    const n = Math.floor(sampleRate * 0.018);
    const out = new Float32Array(n);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sampleRate;
      lp += ((r() * 2 - 1) - lp) * 0.35;
      out[i] = 0.12 * intensity * Math.exp(-t / 0.004) * lp + 0.05 * intensity * Math.exp(-t / 0.006) * Math.sin(2 * Math.PI * 1800 * t);
    }
    return out;
  }
  if (kind === 'spike') {
    // a sharp biphasic pop with a short noisy tail, band-limited so it is not harsh
    const dur = 0.045;
    const n = Math.floor(sampleRate * dur);
    const out = new Float32Array(n);
    let lp = 0, hp = 0, prev = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sampleRate;
      const pop = Math.exp(-t / 0.0016) * Math.sin(2 * Math.PI * 620 * t) - 0.55 * Math.exp(-t / 0.004) * Math.sin(2 * Math.PI * 310 * t);
      const nz = r() * 2 - 1;
      lp += (nz - lp) * 0.3;
      hp = lp - prev; prev = lp;
      const tail = Math.exp(-t / 0.009) * hp * 1.4;
      out[i] = 0.62 * intensity * (pop + tail) * Math.min(1, t / 0.0004);
    }
    return out;
  }
  if (kind === 'input') {
    const dur = 0.07;
    const n = Math.floor(sampleRate * dur);
    const out = new Float32Array(n);
    let ph = 0, lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sampleRate;
      ph += (2 * Math.PI * (150 - 50 * t / dur)) / sampleRate;
      lp += ((r() * 2 - 1) - lp) * 0.04;
      out[i] = 0.2 * intensity * Math.min(1, t / 0.003) * Math.exp(-t / 0.018) * (Math.sin(ph) + lp * 0.8);
    }
    return out;
  }
  // release
  const dur = 0.09;
  const n = Math.floor(sampleRate * dur);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    const env = Math.min(1, t / 0.002) * Math.exp(-t / 0.02);
    out[i] = 0.09 * intensity * env * (Math.sin(2 * Math.PI * 2350 * t) + 0.5 * Math.sin(2 * Math.PI * 3530 * t));
  }
  return out;
}

// Build a soundtrack from a list of { t, kind, intensity } events.
export function mixEvents(events, seconds, sampleRate = 48000, gain = 1) {
  const out = new Float32Array(Math.ceil(seconds * sampleRate));
  const cache = {};
  for (const e of events) {
    const key = e.kind + ':' + (e.intensity || 1).toFixed(2);
    const buf = cache[key] || (cache[key] = synth(e.kind, sampleRate, e.intensity || 1));
    const start = Math.floor(e.t * sampleRate);
    for (let i = 0; i < buf.length && start + i < out.length; i++) if (start + i >= 0) out[start + i] += buf[i] * gain;
  }
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * 1.2) / Math.tanh(1.2);
  return out;
}

export function wavBytes(samples, sampleRate = 48000) {
  const n = samples.length;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
  return new Uint8Array(buf);
}

// Which sounds a simulation event makes. Shared by page and video.
export function soundFor(e) {
  if (e.type === 'spike') return { kind: 'spike', intensity: 1 };
  if (e.type === 'volley') return { kind: 'input', intensity: 0.5 + 0.6 * (e.strength ?? 0.5) };
  if (e.type === 'release') return { kind: 'release', intensity: Math.min(1.2, 0.5 + 0.2 * (e.count || 1)) };
  return null;
}

// Live player for the page. Sound starts only after the visitor turns it on.
export function createPlayer() {
  let ctx = null, master = null, on = false;
  const buffers = {};
  let lastRelease = 0;
  function ensure() {
    if (ctx) return;
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    for (const k of ['spike', 'input', 'release']) {
      const data = synth(k, ctx.sampleRate);
      const b = ctx.createBuffer(1, data.length, ctx.sampleRate);
      b.copyToChannel(data, 0);
      buffers[k] = b;
    }
  }
  return {
    get on() { return on; },
    setOn(v) { on = v; if (v) { ensure(); ctx && ctx.resume(); } },
    play(kind, intensity = 1) {
      if (!on || !ctx || !buffers[kind]) return;
      if (kind === 'release') { const now = ctx.currentTime; if (now - lastRelease < 0.06) return; lastRelease = now; }
      const src = ctx.createBufferSource();
      src.buffer = buffers[kind];
      const g = ctx.createGain(); g.gain.value = intensity;
      src.connect(g); g.connect(master);
      src.start();
    },
  };
}
