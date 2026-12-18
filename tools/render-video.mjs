// Frame-exact demo video. It runs the same simulation, 3D cell, instruments
// and callouts as the page, draws the page's layout with a scripted pointer,
// and pipes the frames to ffmpeg. The sound is mixed from the same synthesis
// the page plays, at the exact moments the simulated cell fires.
//
//   xvfb-run -a -s "-screen 0 1280x1024x24" node tools/render-video.mjs landscape
//   xvfb-run -a -s "-screen 0 1280x1024x24" node tools/render-video.mjs portrait
//
// Needs ffmpeg, plus the dev packages "gl" and "@napi-rs/canvas".
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createCanvas, ImageData } from '@napi-rs/canvas';
import { makeRenderer } from './gl-node.mjs';
import { registerFonts, mapFont } from './fonts-node.mjs';
import { createNeuronSim, createPacer } from '../js/sim.js';
import { buildNeuron } from '../js/neuron-model.js';
import { createDirector, VIEWS, VIEW_ORDER } from '../js/director.js';
import * as I from '../js/instruments.js';
import { mixEvents, wavBytes, soundFor } from '../js/audio.js';
import { NARRATION, narrationKey } from '../js/narration.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const FORMAT = process.argv[2] || 'landscape';
const FPS = +(process.env.FPS || 60);
const LIMIT = process.env.SECONDS ? +process.env.SECONDS : null;   // render only the first N seconds (for checks)
const STILLS = process.env.STILLS ? process.env.STILLS.split(',').map(Number) : null; // write PNGs at these times instead
registerFonts();
const { PAL, FONT } = I;

// ---------- the script ----------
// Each step: at time t the pointer starts moving to a target, arrives, then acts.
const SCRIPT = [
  { t: 0.8, go: 'fire', click: true, act: (S) => S.sim.stimulate() },
  { t: 4.6, go: 'inputs', click: true, act: (S) => S.setInputs(true) },
  { t: 6.8, go: 'strength', drag: [0.55, 0.72], dur: 1.6 },
  { t: 10.0, go: 'view:axon', click: true },
  { t: 15.6, go: 'view:channels', click: true },
  { t: 21.6, go: 'view:synapse', click: true },
  { t: 27.2, go: 'view:myelin', click: true },
  { t: 31.2, go: 'view:cell', click: true },
  { t: 32.4, go: 'myelin', click: true, act: (S) => S.setMyelin(false) },
  { t: 33.4, go: 'fire', click: true, act: (S) => S.sim.stimulate() },
  { t: 45.0, go: 'myelin', click: true, act: (S) => S.setMyelin(true) },
  { t: 46.2, go: 'toxin:ttx', click: true, act: (S) => S.setToxin('ttx') },
  { t: 50.2, go: 'toxin:none', click: true, act: (S) => S.setToxin('none') },
];
const DURATION = 53;

// ---------- layout ----------
const L = FORMAT === 'portrait'
  ? { W: 1080, H: 1920, scale: 1.6, logical: [675, 1200] }
  : { W: 1920, H: 1080, scale: 1.2, logical: [1600, 900] };
const S_ = L.scale;
const [LW, LH] = L.logical;

function layoutLandscape() {
  const pad = 30, left = 330, right = 400, gap = 30, stripH = 150;
  const cx = pad + left + gap, cw = LW - pad * 2 - left - right - gap * 2;
  return {
    left: { x: pad, y: 26, w: left - 26, h: LH - 48 },
    stage: { x: cx, y: 26, w: cw, h: LH - 26 - 22 - stripH },
    strip: { x: cx, y: LH - 22 - stripH + 4, w: cw, h: stripH - 4 },
    panel: { x: LW - pad - right + 26, y: 26, w: right - 26, h: LH - 48 },
    rules: [[pad + left, 26, pad + left, LH - 22], [LW - pad - right, 26, LW - pad - right, LH - 22]],
  };
}
function layoutPortrait() {
  const pad = 22;
  return {
    head: { x: pad, y: 26, w: LW - pad * 2, h: 130 },
    stage: { x: 0, y: 160, w: LW, h: 530 },
    controls: { x: pad, y: 700, w: LW - pad * 2, h: 136 },
    strip: { x: pad, y: 852, w: LW - pad * 2, h: 124 },
    panel: { x: pad, y: 990, w: LW - pad * 2, h: 190 },
  };
}
const LAY = FORMAT === 'portrait' ? layoutPortrait() : layoutLandscape();

// ---------- painters for the page's DOM parts ----------
function font(ctx, size, fam, weight = 400, italic = false) { ctx.font = `${size}px ${mapFont(fam, weight, italic)}`; }
function wrap(ctx, text, x, y, maxW, lh) {
  const words = text.split(' ');
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && line) { ctx.fillText(line, x, y); y += lh; line = w; } else line = test;
  }
  if (line) { ctx.fillText(line, x, y); y += lh; }
  return y;
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function kbd(ctx, x, y, k, color = PAL.ink2, border = PAL.rule2) {
  font(ctx, 10, FONT.mono, 600);
  const w = Math.max(16, ctx.measureText(k).width + 6);
  ctx.strokeStyle = border; ctx.lineWidth = 1;
  roundRect(ctx, x + 0.5, y - 11.5, w, 15, 3); ctx.stroke();
  ctx.fillStyle = color; ctx.textAlign = 'center';
  ctx.fillText(k, x + w / 2 + 0.5, y);
  ctx.textAlign = 'left';
  return w + 6;
}
function drawSwitch(ctx, x, y, on, label, small = false, onColor = PAL.volt) {
  const H = small ? 30 : 36, kw = small ? 30 : 34, kh = small ? 18 : 20, fs = small ? 13 : 14;
  font(ctx, fs, FONT.sans, 600);
  const w = (small ? 6 : 8) + kw + 10 + ctx.measureText(label).width + (small ? 12 : 16);
  ctx.strokeStyle = on ? onColor : PAL.ink2; ctx.lineWidth = 1.5;
  roundRect(ctx, x, y, w, H, H / 2); ctx.stroke();
  const kx = x + (small ? 6 : 8), ky = y + (H - kh) / 2;
  ctx.fillStyle = on ? onColor : PAL.panel; ctx.strokeStyle = on ? onColor : PAL.ink3; ctx.lineWidth = 1;
  roundRect(ctx, kx, ky, kw, kh, kh / 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = on ? PAL.bg : PAL.ink2;
  const r = (kh - 6) / 2;
  ctx.beginPath(); ctx.arc(on ? kx + kw - 3 - r : kx + 3 + r, ky + kh / 2, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = PAL.ink; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  ctx.fillText(label, kx + kw + 10, y + H / 2 + 0.5);
  ctx.textBaseline = 'alphabetic';
  return { x, y, w, h: H };
}
function drawFire(ctx, x, y, flash) {
  font(ctx, 14, FONT.sans, 600);
  const w = 10 + 22 + ctx.measureText('Fire once').width + 16, h = 36;
  roundRect(ctx, x, y, w, h, 18);
  ctx.fillStyle = `rgba(255,181,71,${(0.08 + 0.25 * flash).toFixed(3)})`; ctx.fill();
  ctx.strokeStyle = PAL.na; ctx.lineWidth = 1.5; ctx.stroke();
  const cx = x + 10 + kbd(ctx, x + 10, y + 22, 'F', PAL.na, PAL.na);
  font(ctx, 14, FONT.sans, 600); ctx.fillStyle = PAL.na; ctx.textBaseline = 'middle';
  ctx.fillText('Fire once', cx, y + h / 2 + 0.5);
  ctx.textBaseline = 'alphabetic';
  return { x, y, w, h };
}
function drawLever(ctx, x, y, w, frac, label, value, ticks) {
  font(ctx, 10.5, FONT.mono, 400); ctx.fillStyle = PAL.ink2; ctx.textAlign = 'left';
  I.drawTracked(ctx, label.toUpperCase(), x, y + 10, 0.85);
  font(ctx, 12, FONT.mono, 600); ctx.fillStyle = PAL.ink; ctx.textAlign = 'right';
  ctx.fillText(value, x + w, y + 10);
  const ty = y + 28;
  const g = ctx.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, PAL.rule2); g.addColorStop(0.7, PAL.dend); g.addColorStop(1, PAL.volt);
  ctx.fillStyle = g; roundRect(ctx, x, ty - 1.5, w, 3, 1.5); ctx.fill();
  const tx = x + 7 + (w - 14) * frac;
  ctx.fillStyle = PAL.bg; ctx.strokeStyle = PAL.ink; ctx.lineWidth = 1.5;
  roundRect(ctx, tx - 7, ty - 11, 14, 22, 3); ctx.fill(); ctx.stroke();
  font(ctx, 10, FONT.mono, 400); ctx.fillStyle = PAL.ink3;
  ticks.forEach((t, i) => { ctx.textAlign = i === 0 ? 'left' : i === ticks.length - 1 ? 'right' : 'center'; ctx.fillText(t, x + (w * i) / (ticks.length - 1), ty + 24); });
  ctx.textAlign = 'left';
  return { thumb: { x: tx, y: ty }, track: { x: x + 7, w: w - 14, y: ty } };
}
function drawToxins(ctx, x, y, active, h = 30) {
  const items = [['none', 'No toxin', FONT.sans, 12.5], ['ttx', 'TTX', FONT.mono, 11.5], ['tea', 'TEA', FONT.mono, 11.5]];
  const rects = {};
  let cx = x;
  const widths = items.map(([, l, f, s]) => { font(ctx, s, f, 400); return ctx.measureText(l).width + 20; });
  const total = widths.reduce((a, b) => a + b, 0);
  items.forEach(([k, l, f, s], i) => {
    const w = widths[i];
    const on = k === active;
    if (on) { ctx.fillStyle = k === 'ttx' ? PAL.na : k === 'tea' ? PAL.k : PAL.ink; ctx.fillRect(cx, y, w, h); }
    font(ctx, s, f, 400); ctx.fillStyle = on ? PAL.bg : PAL.ink2; ctx.textBaseline = 'middle';
    ctx.fillText(l, cx + 10, y + h / 2 + 0.5);
    if (i > 0) { ctx.strokeStyle = PAL.rule2; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(cx + 0.5, y); ctx.lineTo(cx + 0.5, y + h); ctx.stroke(); }
    rects['toxin:' + k] = { x: cx, y, w, h };
    cx += w;
  });
  ctx.textBaseline = 'alphabetic';
  ctx.strokeStyle = PAL.rule2; ctx.lineWidth = 1; roundRect(ctx, x + 0.5, y + 0.5, total - 1, h - 1, 4); ctx.stroke();
  rects.w = total;
  return rects;
}
function drawViewButtons(ctx, x, y, w, active, cols = 2) {
  const rects = {};
  const bh = 32, g = 6;
  const bw = (w - g * (cols - 1)) / cols;
  VIEW_ORDER.forEach((v, i) => {
    let col = i % cols, row = Math.floor(i / cols);
    let ww = bw;
    if (cols === 2 && i === 4) { ww = w; col = 0; }
    const bx = x + col * (bw + g), by = y + row * (bh + g);
    const on = v === active;
    roundRect(ctx, bx + 0.5, by + 0.5, ww - 1, bh - 1, 4);
    if (on) { ctx.fillStyle = 'rgba(124,247,228,0.1)'; ctx.fill(); }
    ctx.strokeStyle = on ? PAL.volt : PAL.rule2; ctx.lineWidth = 1; ctx.stroke();
    let cx = bx + (cols > 2 ? 7 : 10);
    cx += kbd(ctx, cx, by + bh / 2 + 4, String(i + 1), on ? PAL.volt : PAL.ink2, on ? PAL.volt : PAL.rule2);
    font(ctx, cols > 2 ? 12 : 13, FONT.sans, 400); ctx.fillStyle = on ? PAL.ink : PAL.ink2; ctx.textAlign = 'left';
    const label = cols > 2 && v === 'myelin' ? 'Myelin' : cols > 2 && v === 'channels' ? 'Channels' : VIEWS[v].name;
    ctx.fillText(label, cx, by + bh / 2 + 4.5);
    rects['view:' + v] = { x: bx, y: by, w: ww, h: bh };
  });
  return rects;
}
function drawChip(ctx, x, y, k, label, on) {
  font(ctx, 12, FONT.sans, 400);
  const w = 9 + (k ? 22 : 0) + ctx.measureText(label).width + 9, h = 26;
  roundRect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 4);
  ctx.strokeStyle = on ? PAL.volt : PAL.rule2; ctx.lineWidth = 1; ctx.stroke();
  let cx = x + 9;
  if (k) cx += kbd(ctx, cx, y + 17, k, on ? PAL.volt : PAL.ink2, on ? PAL.volt : PAL.rule2);
  font(ctx, 12, FONT.sans, 400);
  ctx.fillStyle = on ? PAL.volt : PAL.ink2; ctx.textAlign = 'left';
  ctx.fillText(label, cx, y + 17);
  return { x, y, w, h };
}

const LEDE = 'Inputs land on the dendrites and add up in the cell body. If the start of the axon reaches about −55 mV, it fires: a 100 mV spike that leaps from gap to gap in the myelin and empties packets of transmitter onto the next cell.';

function paintLeft(ctx, box, S) {
  const { x } = box;
  let y = box.y;
  const hits = {};
  font(ctx, 10.5, FONT.mono, 400); ctx.fillStyle = PAL.ink2; ctx.textAlign = 'left';
  const k1 = 'CELLULAR NEUROSCIENCE';
  I.drawTracked(ctx, k1, x, y + 10, 1.05);
  const kw = ctx.measureText(k1).width + 1.05 * k1.length;
  ctx.fillStyle = PAL.volt; ctx.fillText(' · ', x + kw, y + 10);
  ctx.fillStyle = PAL.ink2; I.drawTracked(ctx, 'RECORDING 02', x + kw + ctx.measureText(' · ').width, y + 10, 1.05);
  y += 108;
  font(ctx, 104, FONT.display, 400); ctx.fillStyle = PAL.ink;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '-2px';
  ctx.fillText('Neuron', x - 3, y);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  y += 34;
  font(ctx, 24, FONT.display, 400, true); ctx.fillStyle = PAL.volt; ctx.fillText('One spike. Ten jumps.', x, y);
  y += 30;
  font(ctx, 14, FONT.sans, 400); ctx.fillStyle = PAL.ink2;
  y = wrap(ctx, LEDE, x, y, 300, 20.5);
  y += 10;
  hits.inputs = drawSwitch(ctx, x, y, S.inputs, S.inputs ? 'Inputs on' : 'Inputs off');
  hits.fire = drawFire(ctx, x + hits.inputs.w + 10, y, S.fireFlash);
  y += 60;
  font(ctx, 18, FONT.display, 400, true); ctx.fillStyle = PAL.volt;
  ctx.fillText(I.PHASE_NAMES[S.phase] || '', x, y - 6);
  y += 6;
  hits.strength = drawLever(ctx, x, y, box.w, S.strength, 'Input strength', `${Math.round(S.strength * 100)}%`, ['faint', 'firm', 'strong']);
  y += 62;
  drawLever(ctx, x, y, box.w, (S.rate - 2) / 38, 'Input rate', `${S.rate} Hz`, ['2', '20', '40 Hz']);
  y += 62;
  const tx = drawToxins(ctx, -2000, y, S.toxin); // measure, then right-align the group
  const shift = box.w - tx.w;
  hits.myelin = drawSwitch(ctx, x, y, S.myelin, S.myelin ? 'Myelin on' : 'Myelin off', true, PAL.myelin);
  const tx2 = drawToxins(ctx, x + shift, y, S.toxin);
  for (const k of ['toxin:none', 'toxin:ttx', 'toxin:tea']) hits[k] = tx2[k];
  y += 44;
  Object.assign(hits, drawViewButtons(ctx, x, y, box.w, S.view));
  y += 3 * 38 + 6;
  let cx = x;
  const c1 = drawChip(ctx, cx, y, 'S', 'Slow motion', false); hits.slow = c1; cx += c1.w + 6;
  const c2 = drawChip(ctx, cx, y, 'M', 'Sound', true); cx += c2.w + 6;
  drawChip(ctx, cx, y, 'R', 'Reset', false);
  y += 54;
  font(ctx, 18, FONT.display, 400); ctx.fillStyle = PAL.ink;
  wrap(ctx, S.narration, x, y, box.w, 23.5);
  // footer
  font(ctx, 10.5, FONT.sans, 400); ctx.fillStyle = PAL.ink3;
  const fy = box.y + box.h - 44;
  wrap(ctx, 'Simulated values are modelled from published neuroscience, not a recording. No 3D models, no textures, no image files. Shape, motion, traces and sound are all made from code.', x, fy, box.w, 15);
  return hits;
}

function paintHeadPortrait(ctx, box, S) {
  const { x } = box;
  let y = box.y;
  font(ctx, 11, FONT.mono, 400); ctx.fillStyle = PAL.ink2; ctx.textAlign = 'left';
  I.drawTracked(ctx, 'CELLULAR NEUROSCIENCE · RECORDING 02', x, y + 10, 1.1);
  y += 100;
  font(ctx, 104, FONT.display, 400); ctx.fillStyle = PAL.ink;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '-2px';
  ctx.fillText('Neuron', x - 3, y);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  font(ctx, 22, FONT.display, 400, true); ctx.fillStyle = PAL.volt; ctx.fillText('One spike. Ten jumps.', x, y + 30);
  // the running narration sits beside the title
  font(ctx, 17, FONT.display, 400); ctx.fillStyle = PAL.ink;
  wrap(ctx, S.narration, x + 330, box.y + 46, box.w - 330, 22);
}

function paintControlsPortrait(ctx, box, S) {
  const hits = {};
  const { x, y, w } = box;
  hits.inputs = drawSwitch(ctx, x, y, S.inputs, S.inputs ? 'Inputs on' : 'Inputs off');
  hits.fire = drawFire(ctx, x + hits.inputs.w + 8, y, S.fireFlash);
  const tx = drawToxins(ctx, -2000, y + 3, S.toxin); // measure
  const tox = drawToxins(ctx, x + w - tx.w, y + 3, S.toxin);
  for (const k of ['toxin:none', 'toxin:ttx', 'toxin:tea']) hits[k] = tox[k];
  hits.myelin = drawSwitch(ctx, x + w - tx.w - 8 - 128, y + 3, S.myelin, S.myelin ? 'Myelin on' : 'Myelin off', true, PAL.myelin);
  font(ctx, 17, FONT.display, 400, true); ctx.fillStyle = PAL.volt; ctx.textAlign = 'left';
  ctx.fillText(I.PHASE_NAMES[S.phase] || '', x, y + 60);
  hits.strength = drawLever(ctx, x + 210, y + 44, w - 210, S.strength, 'Input strength', `${Math.round(S.strength * 100)}%`, ['faint', 'firm', 'strong']);
  Object.assign(hits, drawViewButtons(ctx, x, y + 104, w, S.view, 5));
  return hits;
}

// ---------- pointer ----------
function drawPointer(ctx, x, y, press) {
  ctx.save();
  ctx.translate(x, y);
  const s = 1 - 0.12 * press;
  ctx.scale(s, s);
  ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(0, 19); ctx.lineTo(4.6, 14.6); ctx.lineTo(8, 22.2); ctx.lineTo(11, 21); ctx.lineTo(7.8, 13.6); ctx.lineTo(14, 13.4); ctx.closePath();
  ctx.fillStyle = PAL.ink; ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = PAL.bg; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.restore();
}
function drawRipple(ctx, x, y, age) {
  if (age < 0 || age > 0.5) return;
  const k = age / 0.5;
  ctx.strokeStyle = `rgba(124,247,228,${(0.6 * (1 - k)).toFixed(3)})`;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, 6 + 22 * k, 0, Math.PI * 2); ctx.stroke();
}
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// ---------- main ----------
async function main() {
  const t0 = Date.now();
  const sim = createNeuronSim();
  sim.setInputs(false);
  const pacer = createPacer(sim);
  const rec = I.createRecorder();
  const stage = LAY.stage;
  const SW = Math.round(stage.w * S_), SH = Math.round(stage.h * S_);
  const { renderer, read, THREE } = makeRenderer(SW, SH);
  const neuron = buildNeuron(THREE, sim, { pixelRatio: S_ });
  const director = createDirector(THREE, neuron);
  director.resize(stage.w, stage.h, SH);
  console.log(`[${FORMAT}] built in ${Date.now() - t0} ms`, neuron.stats);

  const frame = createCanvas(L.W, L.H);
  const ctx = frame.getContext('2d');
  const glImg = createCanvas(SW, SH);
  const glCtx = glImg.getContext('2d');

  const S = {
    sim, inputs: false, strength: 0.55, rate: 10, myelin: true, toxin: 'none', view: 'cell', phase: 'resting',
    narration: NARRATION.idle, fireFlash: 0,
    setInputs(on) { this.inputs = on; sim.setInputs(on); },
    setMyelin(on) { this.myelin = on; sim.setMyelin(on); },
    setToxin(x) { this.toxin = x; sim.setToxin(x); },
  };
  const audioEvents = [];
  const raster = { items: [], now: 0, span: 8 };
  let videoT = 0;
  sim.on((e) => {
    neuron.onEvent(e);
    const snd = soundFor(e);
    if (snd) audioEvents.push({ t: videoT, kind: snd.kind, intensity: snd.intensity });
    if (e.type === 'volley') raster.items.push({ t: videoT, kind: 'volley', w: e.strength });
    if (e.type === 'spike') raster.items.push({ t: videoT, kind: 'spike', w: 1 });
  });

  // pointer state
  let hits = {};
  const pointer = { x: LW * 0.62, y: LH * 0.72 };
  const steps = SCRIPT.map((s) => ({ ...s, done: false, from: null }));
  const MOVE = 0.85;
  let lastKey = 'idle', holdUntil = 0, lastFire = -10;

  const total = LIMIT ? Math.min(LIMIT, DURATION) : DURATION;
  const nFrames = Math.round(total * FPS);
  const outDir = path.join(root, 'media');
  fs.mkdirSync(outDir, { recursive: true });
  const base = FORMAT === 'portrait' ? 'neuron-ig-portrait-1080x1920' : 'neuron-x-landscape-1920x1080';
  const silent = path.join(outDir, base + '.video.mp4');
  let ff = null;
  if (!STILLS) {
    ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${L.W}x${L.H}`, '-r', String(FPS), '-i', '-',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', silent], { stdio: ['pipe', 'inherit', 'inherit'] });
  }
  const stillSet = STILLS ? new Set(STILLS.map((s) => Math.round(s * FPS))) : null;

  for (let f = 0; f < nFrames; f++) {
    videoT = f / FPS;
    const wall = 1 / FPS;
    raster.now = videoT;
    while (raster.items.length && raster.items[0].t < videoT - raster.span) raster.items.shift();
    // script
    let press = 0, ripple = null;
    for (const st of steps) {
      const target = () => {
        if (st.drag) {
          const tr = hits[st.go] && hits[st.go].track;
          if (!tr) return pointer;
          return { x: tr.x + tr.w * S.strength, y: tr.y };
        }
        const r = hits[st.go];
        return r ? { x: r.x + Math.min(r.w * 0.5, 40), y: r.y + r.h * 0.55 } : pointer;
      };
      if (videoT >= st.t && !st.from) st.from = { ...pointer };
      if (st.from && !st.finished) {
        const k = Math.min(1, (videoT - st.t) / MOVE);
        const tg = target();
        const e = ease(k);
        pointer.x = st.from.x + (tg.x - st.from.x) * e;
        pointer.y = st.from.y + (tg.y - st.from.y) * e;
        if (k >= 1) {
          if (st.click) {
            const ca = videoT - st.t - MOVE;
            press = ca < 0.12 ? Math.sin(Math.PI * ca / 0.12) : 0;
            if (!st.done && ca >= 0.06) {
              st.done = true;
              audioEvents.push({ t: videoT, kind: 'click', intensity: 1 });
              if (st.act) st.act(S);
              if (st.go === 'fire') lastFire = videoT;
              if (st.go.startsWith('view:')) { S.view = st.go.slice(5); director.setView(S.view); }
            }
            ripple = { x: pointer.x, y: pointer.y, age: ca - 0.06 };
            if (ca > 0.6) st.finished = true;
          } else if (st.drag) {
            const da = videoT - st.t - MOVE;
            press = da > 0 && da < st.dur + 0.3 ? 1 : 0;
            if (!st.started && da >= 0.05) { st.started = true; audioEvents.push({ t: videoT, kind: 'click', intensity: 0.7 }); }
            const p = Math.max(0, Math.min(1, (da - 0.15) / st.dur));
            S.strength = st.drag[0] + (st.drag[1] - st.drag[0]) * ease(p);
            sim.setStrength(S.strength);
            if (da > st.dur + 0.4) st.finished = true;
          } else st.finished = true;
        }
      }
    }
    S.fireFlash = Math.max(0, 1 - (videoT - lastFire) / 0.5);

    // advance the model exactly as the page does
    pacer.advance(wall, () => rec.sample(sim));
    sim.drainEvents();
    S.phase = sim.phase();
    const key = narrationKey(sim, S, S.phase);
    if (key !== lastKey && (videoT > holdUntil || key === 'ttx' || key === 'tea' || key === 'bare')) {
      lastKey = key; holdUntil = videoT + 2.2; S.narration = NARRATION[key] || '';
    }
    director.update(sim, wall);
    renderer.render(director.scene, director.camera);

    if (stillSet && !stillSet.has(f)) continue;

    // compose the frame
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PAL.bg; ctx.fillRect(0, 0, L.W, L.H);
    // the page's faint glow behind the cell
    const gl = ctx.createRadialGradient(L.W * 0.55, L.H * 0.4, 0, L.W * 0.55, L.H * 0.4, L.W * 0.6);
    gl.addColorStop(0, 'rgba(124,247,228,0.05)'); gl.addColorStop(1, 'rgba(124,247,228,0)');
    ctx.fillStyle = gl; ctx.fillRect(0, 0, L.W, L.H);
    // 3D cell
    const px = read();
    glCtx.putImageData(new ImageData(px, SW, SH), 0, 0);
    ctx.drawImage(glImg, Math.round(stage.x * S_), Math.round(stage.y * S_));
    ctx.setTransform(S_, 0, 0, S_, 0, 0);
    // callouts
    ctx.save(); ctx.translate(stage.x, stage.y);
    I.drawLabels(ctx, director.labelItems(stage.w, stage.h), stage.w, stage.h, director.labelAlpha,
      FORMAT === 'portrait' ? { margin: 22, gap: 44, top: 24, bottom: 40 } : {});
    const vx = FORMAT === 'portrait' ? 22 : 0;
    font(ctx, 10.5, FONT.mono, 400); ctx.fillStyle = PAL.ink; ctx.textAlign = 'left';
    I.drawTracked(ctx, VIEWS[S.view].name.toUpperCase(), vx, stage.h - 24, 1.25);
    font(ctx, 15, FONT.display, 400, true); ctx.fillStyle = PAL.ink2;
    ctx.fillText(VIEWS[S.view].sub, vx, stage.h - 6);
    ctx.restore();

    const info = { firing: sim.firingRate(), stretch: pacer.stretch };
    ctx.strokeStyle = PAL.rule; ctx.lineWidth = 1;
    if (FORMAT === 'portrait') {
      paintHeadPortrait(ctx, LAY.head, S);
      hits = paintControlsPortrait(ctx, LAY.controls, S);
      ctx.strokeStyle = PAL.rule; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(22, LAY.strip.y - 6.5); ctx.lineTo(LW - 22, LAY.strip.y - 6.5); ctx.stroke();
      const B = LAY.strip;
      ctx.save(); ctx.translate(B.x, B.y); I.drawBottomStrip(ctx, B.w, B.h, sim, raster); ctx.restore();
      const P = LAY.panel;
      ctx.save(); ctx.translate(P.x, P.y); I.drawCompactPanel(ctx, P.w, P.h, sim, rec, info); ctx.restore();
    } else {
      for (const [a, b, c, d] of LAY.rules) { ctx.beginPath(); ctx.moveTo(a + 0.5, b); ctx.lineTo(c + 0.5, d); ctx.stroke(); }
      hits = paintLeft(ctx, LAY.left, S);
      const P = LAY.panel;
      ctx.save(); ctx.translate(P.x, P.y); I.drawRightPanel(ctx, P.w, P.h, sim, rec, info); ctx.restore();
      const B = LAY.strip;
      ctx.strokeStyle = PAL.rule; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(B.x, B.y - 4.5); ctx.lineTo(B.x + B.w, B.y - 4.5); ctx.stroke();
      ctx.save(); ctx.translate(B.x, B.y); I.drawBottomStrip(ctx, B.w, B.h, sim, raster); ctx.restore();
    }
    if (ripple) drawRipple(ctx, ripple.x, ripple.y, ripple.age);
    drawPointer(ctx, pointer.x, pointer.y, press);

    if (STILLS) {
      fs.writeFileSync(`/tmp/vstill-${FORMAT}-${(f / FPS).toFixed(1)}.png`, frame.toBuffer('image/png'));
      continue;
    }
    const img = ctx.getImageData(0, 0, L.W, L.H);
    const ok = ff.stdin.write(Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength));
    if (!ok) await new Promise((r) => ff.stdin.once('drain', r));
    if (f % (FPS * 5) === 0) console.log(`[${FORMAT}] ${videoT.toFixed(1)} s, ${((Date.now() - t0) / 1000).toFixed(0)} s elapsed`);
  }
  if (STILLS) { console.log('stills written'); process.exit(0); }
  ff.stdin.end();
  await new Promise((r) => ff.on('close', r));

  // sound, then mux
  const wav = path.join(outDir, base + '.wav');
  fs.writeFileSync(wav, wavBytes(mixEvents(audioEvents, total), 48000));
  const out = path.join(outDir, base + '.mp4');
  await new Promise((resolve, reject) => {
    const m = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-i', silent, '-i', wav, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', out], { stdio: 'inherit' });
    m.on('close', (c) => (c === 0 ? resolve() : reject(new Error('ffmpeg mux failed'))));
  });
  fs.unlinkSync(silent); fs.unlinkSync(wav);
  console.log(`[${FORMAT}] wrote ${out} in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
