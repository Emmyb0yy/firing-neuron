// The page: wires the simulation, the 3D cell, the instruments and the controls.
import * as THREE from '../vendor/three.module.js';
import { createNeuronSim, createPacer } from './sim.js';
import { buildNeuron } from './neuron-model.js';
import { createDirector, VIEWS, VIEW_ORDER } from './director.js';
import { createRecorder, drawRightPanel, drawBottomStrip, drawLabels, PHASE_NAMES } from './instruments.js';
import { createPlayer, soundFor } from './audio.js';
import { NARRATION, narrationKey } from './narration.js';

const $ = (id) => document.getElementById(id);
const phoneish = matchMedia('(max-width: 980px)').matches;


// ---------- renderer, with a WebGL 1 fallback for older machines ----------
const glCanvas = $('gl');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, alpha: true });
} catch (e) {
  try {
    renderer = new THREE.WebGL1Renderer({ canvas: glCanvas, antialias: true, alpha: true });
  } catch (e2) {
    const note = $('loading');
    if (note) note.textContent = 'This page needs WebGL. Turn on hardware acceleration, or open it in Chrome, Safari or Firefox.';
    throw e2;
  }
}
renderer.setClearColor(0x000000, 0);
const dpr = Math.min(2, window.devicePixelRatio || 1);
renderer.setPixelRatio(dpr);

let sim = createNeuronSim();
let pacer = createPacer(sim);
const rec = createRecorder();
const player = createPlayer();
let neuron = null, director = null;
const state = { slow: false, view: 'cell', strength: 0.55, rate: 10, inputs: false, myelin: true, toxin: 'none' };
const raster = { items: [], now: 0, span: 8 };
let wallNow = 0;

function wire(s) {
  s.on((e) => {
    if (neuron) neuron.onEvent(e);
    const snd = soundFor(e);
    if (snd) player.play(snd.kind, snd.intensity);
    if (e.type === 'volley') raster.items.push({ t: wallNow, kind: 'volley', w: e.strength });
    if (e.type === 'spike') raster.items.push({ t: wallNow, kind: 'spike', w: 1 });
  });
}
wire(sim);
sim.setInputs(false);

function build() {
  neuron = buildNeuron(THREE, sim, { pixelRatio: dpr, particles: phoneish ? 1400 : 2600 });
  director = createDirector(THREE, neuron);
  $('loading').classList.add('done');
  resize();
}

// ---------- sizing ----------
const labelsCanvas = $('labels'), lctx = labelsCanvas.getContext('2d');
const panel = $('panel'), pctx = panel.getContext('2d');
const strip = $('strip'), sctx = strip.getContext('2d');
function fit(canvas, ctx) {
  const r = canvas.getBoundingClientRect();
  canvas.width = Math.max(1, Math.round(r.width * dpr));
  canvas.height = Math.max(1, Math.round(r.height * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return r;
}
let stageW = 1, stageH = 1, panelR, stripR;
function resize() {
  const r = $('stage').getBoundingClientRect();
  stageW = r.width; stageH = r.height;
  renderer.setSize(stageW, stageH, false);
  fit(labelsCanvas, lctx);
  panelR = fit(panel, pctx);
  stripR = fit(strip, sctx);
  if (director) director.resize(stageW, stageH, stageH * dpr);
}
addEventListener('resize', resize);

// ---------- controls ----------
function setInputs(on) {
  state.inputs = on;
  sim.setInputs(on);
  $('inputs').setAttribute('aria-pressed', String(on));
  $('inputs').querySelector('.lbl').textContent = on ? 'Inputs on' : 'Inputs off';
}
$('inputs').addEventListener('click', () => setInputs(!state.inputs));
function fire() { sim.stimulate(); }
$('fire').addEventListener('click', fire);

const strengthInput = $('strength'), rateInput = $('rate');
function setStrength(v) {
  state.strength = Math.max(0, Math.min(1, v));
  strengthInput.value = String(state.strength);
  sim.setStrength(state.strength);
  $('strengthVal').textContent = `${Math.round(state.strength * 100)}%`;
}
function setRate(v) {
  state.rate = Math.max(2, Math.min(40, v));
  rateInput.value = String(state.rate);
  sim.setRate(state.rate);
  $('rateVal').textContent = `${Math.round(state.rate)} Hz`;
}
strengthInput.addEventListener('input', () => setStrength(parseFloat(strengthInput.value)));
rateInput.addEventListener('input', () => setRate(parseFloat(rateInput.value)));

function setMyelin(on) {
  state.myelin = on;
  sim.setMyelin(on);
  $('myelin').setAttribute('aria-pressed', String(on));
  $('myelin').querySelector('.lbl').textContent = on ? 'Myelin on' : 'Myelin off';
  lastKey = '';
}
$('myelin').addEventListener('click', () => setMyelin(!state.myelin));
function setToxin(x) {
  state.toxin = x;
  sim.setToxin(x);
  for (const b of document.querySelectorAll('.toxins button')) b.classList.toggle('on', b.dataset.toxin === x);
  lastKey = '';
}
for (const b of document.querySelectorAll('.toxins button')) b.addEventListener('click', () => setToxin(b.dataset.toxin));

function setView(v) {
  state.view = v;
  director && director.setView(v);
  for (const b of document.querySelectorAll('.views button')) b.classList.toggle('on', b.dataset.view === v);
  $('viewName').innerHTML = `<span>${VIEWS[v].name}</span><i>${VIEWS[v].sub}</i>`;
}
for (const b of document.querySelectorAll('.views button')) b.addEventListener('click', () => setView(b.dataset.view));
function toggle(id, on) { $(id).classList.toggle('on', on); }
function setSlow(on) { state.slow = on; pacer.slow = on ? 4 : 1; toggle('slow', on); }
$('slow').addEventListener('click', () => setSlow(!state.slow));
function setSound(on) { player.setOn(on); toggle('sound', player.on); }
$('sound').addEventListener('click', () => setSound(!player.on));
$('reset').addEventListener('click', reset);
function reset() {
  sim = createNeuronSim();
  pacer = createPacer(sim);
  wire(sim);
  rec.reset();
  raster.items.length = 0;
  setInputs(false);
  setStrength(0.55); setRate(10); setMyelin(true); setToxin('none');
  setView('cell');
  setSlow(false);
  if (director) { director.drag.yaw = 0; director.drag.pitch = 0; director.drag.zoom = 0; }
}
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.target.tagName === 'INPUT' && e.key !== ' ') return;
  const k = e.key.toLowerCase();
  if (k === ' ') { e.preventDefault(); setInputs(!state.inputs); }
  else if (k === 'f') fire();
  else if (k >= '1' && k <= '5') setView(VIEW_ORDER[+k - 1]);
  else if (k === 's') setSlow(!state.slow);
  else if (k === 'm') setSound(!player.on);
  else if (k === 'y') setMyelin(!state.myelin);
  else if (k === 't') setToxin(state.toxin === 'ttx' ? 'none' : 'ttx');
  else if (k === 'r') reset();
  else if (k === 'arrowup' || k === 'arrowright') setStrength(state.strength + 0.05);
  else if (k === 'arrowdown' || k === 'arrowleft') setStrength(state.strength - 0.05);
});

// drag to turn the cell, wheel to zoom
const stage = $('stage');
let dragging = null;
stage.addEventListener('pointerdown', (e) => { dragging = { x: e.clientX, y: e.clientY }; stage.setPointerCapture(e.pointerId); });
stage.addEventListener('pointermove', (e) => {
  if (!dragging || !director) return;
  director.drag.yaw -= (e.clientX - dragging.x) * 0.006;
  if (e.pointerType !== 'touch') director.drag.pitch += (e.clientY - dragging.y) * 0.004;
  dragging = { x: e.clientX, y: e.clientY };
});
stage.addEventListener('pointerup', () => { dragging = null; });
stage.addEventListener('pointercancel', () => { dragging = null; });
stage.addEventListener('dblclick', () => { if (director) { director.drag.yaw = 0; director.drag.pitch = 0; director.drag.zoom = 0; } });
stage.addEventListener('wheel', (e) => {
  if (!director) return;
  e.preventDefault();
  director.drag.zoom = Math.max(-0.6, Math.min(0.8, director.drag.zoom + e.deltaY * 0.0012));
}, { passive: false });

// ---------- main loop ----------
let last = performance.now();
let lastKey = '', lastPhase = '', holdUntil = 0;
function frame(now) {
  const wall = Math.min(0.05, (now - last) / 1000);
  last = now;
  wallNow += wall;
  raster.now = wallNow;
  while (raster.items.length && raster.items[0].t < wallNow - raster.span) raster.items.shift();
  pacer.advance(wall, () => rec.sample(sim));
  sim.drainEvents();
  if (director) {
    director.update(sim, wall);
    renderer.render(director.scene, director.camera);
    lctx.clearRect(0, 0, stageW, stageH);
    drawLabels(lctx, director.labelItems(stageW, stageH), stageW, stageH, director.labelAlpha);
  }
  pctx.clearRect(0, 0, panelR.width, panelR.height);
  drawRightPanel(pctx, panelR.width, panelR.height, sim, rec, { firing: sim.firingRate(), stretch: pacer.stretch });
  sctx.clearRect(0, 0, stripR.width, stripR.height);
  drawBottomStrip(sctx, stripR.width, stripR.height - 4, sim, raster);

  const ph = sim.phase();
  if (ph !== lastPhase) { lastPhase = ph; $('phase').innerHTML = `<span class="phase-name">${PHASE_NAMES[ph] || ''}</span>`; }
  // hold each line long enough to read
  const key = narrationKey(sim, state, ph);
  if (key !== lastKey && (wallNow > holdUntil || key === 'ttx' || key === 'tea' || key === 'bare')) {
    lastKey = key; holdUntil = wallNow + 2.2;
    $('narration').textContent = NARRATION[key] || '';
  }
  requestAnimationFrame(frame);
}

resize();
setStrength(0.55);
setRate(10);
setInputs(false);
setView('cell');
requestAnimationFrame(() => setTimeout(() => { build(); requestAnimationFrame(frame); }, 30));
