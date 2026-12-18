// A firing neuron. Pure model: no DOM, no three.js.
//
// A compartmental cable model of one myelinated neuron: a passive dendritic
// tree with excitatory synapses, a soma, an axon initial segment, ten myelinated
// internodes with nodes of Ranvier between them, and a terminal that splits into
// three boutons. Active membrane uses Hodgkin-Huxley sodium and potassium
// channels. Voltage is solved implicitly on the tree (Hines), gates by
// exponential Euler, so the model is stable at any step size we use.
//
// Units: mV, ms, cm, uF, mS, uA.

// ---------- published ----------
export const PUBLISHED = {
  rest: -70,            // mV, typical neuron resting potential
  threshold: -55,       // mV, typical firing threshold
  peak: 40,             // mV, overshoot reaches about +30 to +40
  cm: 1.0,              // uF/cm2, specific capacitance of bare membrane
  naOut: 145, naIn: 12, // mM, mammalian extracellular / intracellular Na+
  kOut: 4, kIn: 140,    // mM, mammalian extracellular / intracellular K+
  tempC: 37,
};
export function nernst(out, inn, z = 1, tempC = PUBLISHED.tempC) {
  const RT_F = (8.314 * (273.15 + tempC)) / 96485; // volts
  return 1000 * (RT_F / z) * Math.log(out / inn);
}
const E_NA = nernst(PUBLISHED.naOut, PUBLISHED.naIn); // about +66 mV
const E_K = nernst(PUBLISHED.kOut, PUBLISHED.kIn);    // about -95 mV
const E_SYN = 0;                                       // mV, excitatory (glutamate) synapse reversal

// ---------- modelled ----------
export const MODEL = {
  ra: 100,           // ohm cm, axial resistivity
  phi: 3,            // HH rate speed-up for body temperature (also sets a spike of about 1 ms)
  shift: 5,          // mV, HH kinetics shifted so the cell rests at -70 mV
  somaD: 25,         // um
  axonD: 3,          // um
  internodeL: 300,   // um, about 100 axon diameters
  internodeSegs: 5,
  nodeL: 1.5,        // um
  nInternodes: 10,
  myelinCm: 0.005,   // uF/cm2, many wraps of membrane in series
  myelinGl: 0.0015,  // mS/cm2
  dens: {            // mS/cm2: Na, K, leak; and Cm
    dend: [0, 0, 0.1, 1],
    soma: [120, 36, 0.3, 1],
    ais: [700, 140, 0.3, 1],
    node: [800, 300, 3, 1],
    bare: [120, 36, 0.3, 1],    // unmyelinated axon membrane (myelin off)
    term: [120, 36, 0.3, 1],
  },
  synRise: 0.4, synDecay: 3.0,  // ms
  synMax: 1.3e-6,               // mS per synapse at full strength (1.3 nS)
  release: { synDelay: 0.5 },   // ms
};

const SYN_NORM = (() => {
  const tr = MODEL.synRise, td = MODEL.synDecay;
  const tp = ((tr * td) / (td - tr)) * Math.log(td / tr);
  return 1 / (Math.exp(-tp / td) - Math.exp(-tp / tr));
})();
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ---------- morphology ----------
function seeded(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

export function buildMorphology() {
  const M = MODEL;
  const comps = [];
  const branches = [];
  function add(kind, parent, L, d, extra = {}) {
    const i = comps.length;
    comps.push({ i, kind, parent, L, d, ...extra });
    return i;
  }
  const soma = add('soma', -1, M.somaD, M.somaD);
  // dendrites: six primaries, each splitting in two
  const rnd = seeded(7);
  const synapses = [];
  for (let b = 0; b < 6; b++) {
    const prim = [];
    let p = soma;
    for (let k = 0; k < 3; k++) { p = add('dend', p, 40, 3 - 0.35 * k); prim.push(p); }
    const pb = branches.length;
    branches.push({ kind: 'dend', comps: prim, from: soma, order: 1, id: b });
    for (let c = 0; c < 2; c++) {
      const kids = [];
      let q = p;
      for (let k = 0; k < 3; k++) { q = add('dend', q, 45, 1.6 - 0.25 * k); kids.push(q); }
      branches.push({ kind: 'dend', comps: kids, from: p, order: 2, id: b * 2 + c, parentBranch: pb });
      synapses.push({ comp: kids[2], dist: 1 }, { comp: kids[1], dist: 0.6 });
    }
    synapses.push({ comp: prim[1], dist: 0.2 });
  }
  void rnd;
  // axon initial segment
  const ais = [];
  let p = soma;
  for (let k = 0; k < 3; k++) { p = add('ais', p, 15, 2.2 - 0.25 * k); ais.push(p); }
  branches.push({ kind: 'ais', comps: ais, from: soma });
  // myelinated axon
  const internodes = [], nodes = [];
  const axon = [];
  for (let n = 0; n < M.nInternodes; n++) {
    const segs = [];
    for (let k = 0; k < M.internodeSegs; k++) { p = add('inter', p, M.internodeL / M.internodeSegs, M.axonD, { internode: n }); segs.push(p); axon.push(p); }
    internodes.push(segs);
    p = add('node', p, M.nodeL, M.axonD * 0.8, { node: n });
    nodes.push(p); axon.push(p);
  }
  branches.push({ kind: 'axon', comps: axon, from: ais[ais.length - 1] });
  // terminal: a short bare stretch, then three boutons
  const pre = [];
  for (let k = 0; k < 2; k++) { p = add('term', p, 30, 1.8); pre.push(p); }
  branches.push({ kind: 'term', comps: pre, from: nodes[nodes.length - 1] });
  const boutons = [];
  const split = p;
  for (let b = 0; b < 3; b++) {
    const a = add('term', split, 25, 1.0, { twig: b });
    const bt = add('term', a, 3, 3.0, { bouton: b });
    branches.push({ kind: 'twig', comps: [a, bt], from: split, id: b });
    boutons.push(bt);
  }
  // physical path distance from the soma along the parent chain, um
  for (const c of comps) c.x = c.parent < 0 ? 0 : comps[c.parent].x + 0.5 * (comps[c.parent].kind === 'soma' ? M.somaD : comps[c.parent].L) + 0.5 * c.L;
  return { comps, branches, synapses, soma, ais, internodes, nodes, boutons, pre };
}

// ---------- Hodgkin-Huxley rates (per ms, before phi) ----------
function vtrap(x, y) { return Math.abs(x / y) < 1e-6 ? y * (1 - x / y / 2) : x / (Math.exp(x / y) - 1); }
function rates(V, out) {
  const u = V + MODEL.shift; // shifted to classic HH where rest is -65
  out.am = 0.1 * vtrap(-(u + 40), 10);
  out.bm = 4 * Math.exp(-(u + 65) / 18);
  out.ah = 0.07 * Math.exp(-(u + 65) / 20);
  out.bh = 1 / (1 + Math.exp(-(u + 35) / 10));
  out.an = 0.01 * vtrap(-(u + 55), 10);
  out.bn = 0.125 * Math.exp(-(u + 65) / 80);
  return out;
}
export function steadyGates(V) {
  const r = rates(V, {});
  return { m: r.am / (r.am + r.bm), h: r.ah / (r.ah + r.bh), n: r.an / (r.an + r.bn) };
}

// ---------- the simulation ----------
export function createNeuronSim(opts = {}) {
  const morph = buildMorphology();
  const { comps } = morph;
  const N = comps.length;
  const M = MODEL;
  const V0 = PUBLISHED.rest;
  const g0 = steadyGates(V0);

  const parent = new Int32Array(N);
  const area = new Float64Array(N), C = new Float64Array(N);
  const gNa = new Float64Array(N), gK = new Float64Array(N), gL = new Float64Array(N), EL = new Float64Array(N);
  const gAx = new Float64Array(N);
  const V = new Float64Array(N).fill(V0), m = new Float64Array(N).fill(g0.m), h = new Float64Array(N).fill(g0.h), n = new Float64Array(N).fill(g0.n);
  const iNa = new Float64Array(N), iK = new Float64Array(N); // current density, uA/cm2, + outward
  const dV = new Float64Array(N);
  const d = new Float64Array(N), rhs = new Float64Array(N);
  const synG = new Float64Array(N), synA = new Float64Array(N), synB = new Float64Array(N); // conductance (mS) = decay part - rise part
  const kindCode = new Uint8Array(N);
  const KIND = { soma: 0, dend: 1, ais: 2, inter: 3, node: 4, term: 5 };

  const state = {
    t: 0, myelin: true, toxin: 'none', strength: 0.55, rate: 10, inputs: true,
    spikes: 0, lastSpikeT: -1e9, spikeTimes: [], velocity: null, velocityMyelin: null,
    lastNodeT: new Float64Array(morph.nodes.length).fill(-1e9),
    phase: 'resting', releases: 0,
  };

  function geometry() {
    for (const c of comps) {
      const i = c.i;
      parent[i] = c.parent;
      kindCode[i] = KIND[c.kind];
      const r = (c.d / 2) * 1e-4, L = c.L * 1e-4;
      area[i] = c.kind === 'soma' ? Math.PI * (c.d * 1e-4) ** 2 : c.bouton != null ? Math.PI * (c.d * 1e-4) ** 2 : 2 * Math.PI * r * L;
      let D;
      if (c.kind === 'inter') D = state.myelin ? [0, 0, M.myelinGl, M.myelinCm] : M.dens.bare;
      else D = M.dens[c.kind];
      const naK = state.toxin === 'ttx' ? 0 : 1;
      const kK = state.toxin === 'tea' ? 0.2 : 1;
      gNa[i] = D[0] * naK * area[i];
      gK[i] = D[1] * kK * area[i];
      gL[i] = D[2] * area[i];
      C[i] = D[3] * area[i];
      // leak reversal chosen so every compartment, alone, rests at -70 mV
      // (the resting balance is held by background channels that the toxins leave alone)
      const ina = D[0] * naK * g0.m ** 3 * g0.h * (V0 - E_NA);
      const ik = D[1] * kK * g0.n ** 4 * (V0 - E_K);
      EL[i] = V0 + (ina + ik) / D[2];
      if (c.parent >= 0) {
        const pc = comps[c.parent];
        const R = (x) => (x.kind === 'soma' ? 0 : (M.ra * x.L * 1e-4) / (Math.PI * ((x.d / 2) * 1e-4) ** 2));
        gAx[i] = 1000 / (0.5 * R(c) + 0.5 * R(pc)); // mS
      }
    }
  }
  geometry();

  // synapses
  const syn = morph.synapses.map((s, k) => ({ ...s, k, pending: [] }));
  const rnd = seeded(opts.seed || 11);
  let nextVolley = 2;

  // listeners
  const listeners = [];
  const queue = [];
  function emit(e) { queue.push(e); }
  function drainEvents() { while (queue.length) { const e = queue.shift(); for (const f of listeners) f(e); } }

  const R = {};
  const aisWatch = morph.ais[morph.ais.length - 1];
  const prevV = new Float64Array(N);
  const boutonHigh = new Float64Array(3).fill(-1e9);
  const nodeArmed = new Float64Array(morph.nodes.length).fill(-1e9);

  function volley(scale = 1, all = false) {
    // a burst of input arrives on a random set of synapses within about a millisecond
    const s = state.strength * scale;
    for (const sy of syn) {
      if (!all && rnd() > 0.65) continue;
      sy.pending.push({ t: state.t + rnd() * 1.2, w: s * (0.75 + 0.5 * rnd()) });
    }
    emit({ type: 'volley', t: state.t, strength: s });
  }

  function step(dt) {
    const t = state.t;
    // inputs
    if (state.inputs && state.rate > 0 && t >= nextVolley) {
      volley();
      const isi = 1000 / state.rate;
      nextVolley = t + isi * (0.85 + 0.3 * rnd());
    }
    for (const sy of syn) {
      for (let q = sy.pending.length - 1; q >= 0; q--) {
        const p = sy.pending[q];
        if (t >= p.t) { const w = M.synMax * p.w * SYN_NORM; synA[sy.comp] += w; synB[sy.comp] += w; sy.pending.splice(q, 1); emit({ type: 'syn', comp: sy.comp, k: sy.k, w: p.w, t }); }
      }
    }
    // synaptic conductance: two time constants (rise, decay)
    const ar = Math.exp(-dt / M.synRise), ad = Math.exp(-dt / M.synDecay);
    // gates, exponential Euler at the old voltage
    const phi = M.phi;
    for (let i = 0; i < N; i++) {
      if (gNa[i] === 0 && gK[i] === 0) continue;
      rates(V[i], R);
      let a = R.am * phi, b = R.bm * phi, tau = 1 / (a + b);
      m[i] = a * tau + (m[i] - a * tau) * Math.exp(-dt / tau);
      a = R.ah * phi; b = R.bh * phi; tau = 1 / (a + b);
      h[i] = a * tau + (h[i] - a * tau) * Math.exp(-dt / tau);
      a = R.an * phi; b = R.bn * phi; tau = 1 / (a + b);
      n[i] = a * tau + (n[i] - a * tau) * Math.exp(-dt / tau);
    }
    // voltage, backward Euler on the whole tree
    for (let i = 0; i < N; i++) {
      // synaptic conductance relaxes from its rising partner
      synA[i] *= ad; synB[i] *= ar;
      const gs = Math.max(0, synA[i] - synB[i]);
      synG[i] = gs;
      const GNa = gNa[i] * m[i] * m[i] * m[i] * h[i];
      const n2 = n[i] * n[i];
      const GK = gK[i] * n2 * n2;
      const cdt = C[i] / dt;
      d[i] = cdt + GNa + GK + gL[i] + gs;
      rhs[i] = cdt * V[i] + GNa * E_NA + GK * E_K + gL[i] * EL[i] + gs * E_SYN;
      if (i > 0) d[i] += gAx[i];
      prevV[i] = V[i];
    }
    for (let i = 1; i < N; i++) d[parent[i]] += gAx[i];
    for (let i = N - 1; i >= 1; i--) {
      const p = parent[i];
      const f = -gAx[i] / d[i];
      d[p] += f * gAx[i];
      rhs[p] -= f * rhs[i];
    }
    V[0] = rhs[0] / d[0];
    for (let i = 1; i < N; i++) V[i] = (rhs[i] + gAx[i] * V[parent[i]]) / d[i];
    // currents (for drawing ions) and slopes
    for (let i = 0; i < N; i++) {
      const A = area[i];
      iNa[i] = (gNa[i] * m[i] ** 3 * h[i] * (V[i] - E_NA)) / A;
      iK[i] = (gK[i] * n[i] ** 4 * (V[i] - E_K)) / A;
      dV[i] = (V[i] - prevV[i]) / dt;
    }
    state.t = t + dt;
    // events: spike starts at the initial segment, then each node, then the boutons
    const tt = state.t;
    if (prevV[aisWatch] < -20 && V[aisWatch] >= -20) {
      state.spikes++; state.lastSpikeT = tt; state.spikeTimes.push(tt);
      if (state.spikeTimes.length > 200) state.spikeTimes.shift();
      emit({ type: 'spike', t: tt });
    }
    morph.nodes.forEach((c, k) => {
      if (prevV[c] < 0 && V[c] >= 0 && tt - nodeArmed[k] > 2.5) {
        nodeArmed[k] = tt;
        const tc = tt - dt * (V[c] / (V[c] - prevV[c])); // interpolated crossing time
        state.lastNodeT[k] = tc;
        emit({ type: 'node', k, t: tc });
        if (k === morph.nodes.length - 2) {
          const a = 1, bnode = morph.nodes.length - 2;
          const ta = state.lastNodeT[a];
          if (ta >= state.lastSpikeT - 0.05 && tc - ta > 0 && tc - ta < 10) {
            const dist = comps[morph.nodes[bnode]].x - comps[morph.nodes[a]].x; // um
            const v = dist / (tc - ta) / 1000; // um/ms = mm/s; /1000 = m/s
            state.velocity = v;
            if (state.myelin) state.velocityMyelin = v; else state.velocityBare = v;
            emit({ type: 'velocity', v, myelin: state.myelin });
          }
        }
      }
    });
    // calcium comes in while the bouton is depolarised: a first burst of vesicles,
    // then more for as long as the spike lasts (so a wider spike releases more)
    morph.boutons.forEach((c, k) => {
      if (prevV[c] < 0 && V[c] >= 0) { boutonHigh[k] = tt; fire(k, 2 + Math.floor(rnd() * 3)); }
      else if (V[c] >= 0 && tt - boutonHigh[k] > 0.35) { boutonHigh[k] = tt; fire(k, 1 + Math.floor(rnd() * 2)); }
    });
  }

  function fire(k, count) {
    state.releases += count;
    emit({ type: 'release', k, t: state.t, count, delay: M.release.synDelay });
  }

  function phase() {
    const v = V[aisWatch], s = dV[aisWatch];
    const since = state.t - state.lastSpikeT;
    if (v > -45) return s >= 0 ? 'rising' : 'falling';
    if (since < 6 && v < -71) return 'undershoot';
    if (since < 4) return 'refractory';
    if (v > -68.5) return 'summing';
    return 'resting';
  }

  // public
  function advance(dt) { step(dt); }
  function activity() {
    // how much is happening, to decide how far to slow time
    let maxSlope = 0, maxV = -200, dend = -200;
    for (let i = 0; i < N; i++) {
      const k = kindCode[i];
      if (k === 1) { if (V[i] > dend) dend = V[i]; continue; }
      if (V[i] > maxV) maxV = V[i];
      const a = Math.abs(dV[i]);
      if (a > maxSlope) maxSlope = a;
    }
    let pend = 0;
    for (const sy of syn) pend += sy.pending.length;
    return { maxSlope, maxV, dend, pending: pend, sinceSpike: state.t - state.lastSpikeT, untilVolley: nextVolley - state.t };
  }
  function setMyelin(on) { if (state.myelin !== !!on) state.velocity = null; state.myelin = !!on; geometry(); }
  function setToxin(x) { state.toxin = x; geometry(); }
  function setStrength(v) { state.strength = clamp(v, 0, 1); }
  function setRate(r) { state.rate = clamp(r, 0, 100); if (nextVolley - state.t > 1000 / Math.max(1, r)) nextVolley = state.t + 1000 / Math.max(1, r) * rnd(); }
  function setInputs(on) { state.inputs = !!on; if (on) nextVolley = Math.min(nextVolley, state.t + 1); }
  function stimulate() { volley(1.9, true); }

  function firingRate() {
    const win = 1000, t = state.t;
    let c = 0;
    for (let i = state.spikeTimes.length - 1; i >= 0 && t - state.spikeTimes[i] < win; i--) c++;
    return t < win ? (c * 1000) / Math.max(200, t) : c;
  }

  return {
    morph, N, V, m, h, n, iNa, iK, dV, synG, kindCode, comps, state,
    E: { Na: E_NA, K: E_K, syn: E_SYN },
    advance, drainEvents, on: (f) => listeners.push(f), phase: () => (state.phase = phase()),
    activity, setMyelin, setToxin, setStrength, setRate, setInputs, stimulate, firingRate,
    watch: { soma: 0, ais: aisWatch, dend: morph.synapses[0].comp, node: morph.nodes[4], term: morph.boutons[1] },
  };
}

// How far to stretch time, in wall seconds per simulated millisecond.
// A spike front lasts a fraction of a millisecond, so it is slowed the most;
// quiet stretches between inputs run fast.
export function stretchFor(a) {
  if (a.maxSlope > 40 || a.maxV > -50) return 1.6;
  if (a.sinceSpike < 4) return 0.22;
  if (a.maxV > -64) return 0.25;
  if (a.pending > 0 || a.dend > -67) return 0.12;
  if (a.untilVolley < 1) return 0.12;
  return 0.006;
}

// Runs the model against the wall clock with the stretch above. The page and
// the video both use this, so they keep the same pace.
export function createPacer(sim) {
  let s = 0.006;
  const pacer = {
    slow: 1,          // extra slow motion factor
    get stretch() { return s * pacer.slow; },
    advance(wall, onStep) {
      let left = wall;
      let guard = 0;
      while (left > 1e-9 && guard++ < 20000) {
        const tgt = stretchFor(sim.activity());
        const dt = s > 0.1 ? 0.0025 : s > 0.02 ? 0.005 : 0.02;
        // slow down at once, speed up gently (in simulated time)
        s = tgt > s ? tgt : s + (tgt - s) * (1 - Math.exp(-dt / 0.6));
        const eff = s * pacer.slow;
        const h = Math.min(dt, left / eff);
        sim.advance(h);
        if (onStep) onStep(h);
        left -= h * eff;
      }
    },
  };
  return pacer;
}
