// Headless check of the neuron simulation: node test/sim-check.mjs
// It needs no install. It runs the same js/sim.js the page uses.
import { createNeuronSim, nernst, PUBLISHED } from '../js/sim.js';

let fails = 0;
function check(name, value, lo, hi, unit = '') {
  const ok = value >= lo && value <= hi;
  if (!ok) fails++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${typeof value === 'number' ? value.toFixed(2) : value}${unit} (want ${lo} to ${hi})`);
}
const DT = 0.01; // ms
function run(sim, ms, each) { for (let t = 0; t < ms; t += DT) { sim.advance(DT); if (each) each(); } sim.drainEvents(); }

// One volley on a quiet cell; record what happens.
function trial(setup) {
  const sim = createNeuronSim();
  sim.setInputs(false);
  setup && setup(sim);
  run(sim, 20);
  const w = sim.watch;
  const rest = sim.V[w.soma];
  let aisMax = -200, nodeMax = -200, tMax = -1, preMax = -200, nodeAbove = 0;
  let first = null, last = null;
  sim.on((e) => { if (e.type === 'node') { if (first === null) first = e; last = e; } });
  sim.stimulate();
  const t0 = sim.state.t;
  run(sim, 15, () => {
    const va = sim.V[w.ais], vn = sim.V[w.node];
    if (va > aisMax) aisMax = va;
    if (vn > nodeMax) { nodeMax = vn; tMax = sim.state.t; }
    if (vn > 0) nodeAbove += DT;
    if (sim.V[w.soma] > preMax && va < -40) preMax = sim.V[w.soma];
  });
  return { sim, rest, aisMax, nodeMax, nodeWidth: nodeAbove, spikes: sim.state.spikes, velocity: sim.state.velocity, t0, first, last };
}

// 1. Ion balance points from published concentrations (Nernst, 37 C).
check('Na+ balance point', nernst(PUBLISHED.naOut, PUBLISHED.naIn), 60, 70, ' mV');
check('K+ balance point', nernst(PUBLISHED.kOut, PUBLISHED.kIn), -100, -90, ' mV');

// 2. Resting potential.
const base = trial();
check('resting potential', base.rest, -72, -68, ' mV');

// 3. One volley fires one spike that overshoots to about +30 to +40 mV.
check('spikes from one volley', base.spikes, 1, 1);
check('spike peak at a node', base.nodeMax, 25, 50, ' mV');

// 4. Saltatory conduction is fast; a bare axon is about ten times slower.
check('myelinated conduction velocity', base.velocity, 6, 15, ' m/s');
const bare = trial((s) => s.setMyelin(false));
check('bare axon still fires', bare.spikes, 1, 1);
check('bare axon conduction velocity', bare.velocity, 0.4, 2, ' m/s');
check('myelin speed-up', base.velocity / bare.velocity, 5, 20, 'x');

// 5. Threshold: a weak volley stays below about -55 mV and does not fire.
const weak = trial((s) => s.setStrength(0.15));
check('weak volley does not fire', weak.spikes, 0, 0);
check('weak volley stays under threshold at the axon start', weak.aisMax, -70, -55, ' mV');

// 6. Toxins. TTX blocks Na+ channels: no spike. TEA blocks K+ channels: a wider spike.
const ttx = trial((s) => s.setToxin('ttx'));
check('TTX: no spike', ttx.spikes, 0, 0);
check('TTX: axon start stays low', ttx.aisMax, -80, -40, ' mV');
const tea = trial((s) => s.setToxin('tea'));
check('TEA: still fires (it can fire twice; slow repolarising lets the cell re-fire)', tea.spikes, 1, 3);
check('TEA: spike is wider', tea.nodeWidth / base.nodeWidth, 1.3, 20, 'x');

console.log(fails ? `\n${fails} check(s) failed` : '\nall checks passed');
process.exit(fails ? 1 : 0);
