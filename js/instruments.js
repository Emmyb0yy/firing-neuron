// Live instruments, drawn on 2D canvases. The page and the video capture use
// the same drawers, so both always show the same thing.
import { PUBLISHED, nernst } from './sim.js';

export const PAL = {
  bg: '#0B0E13',
  panel: '#10151D',
  ink: '#E8E4DA',
  ink2: '#A9ABB0',
  ink3: '#6A707A',
  rule: '#232A35',
  rule2: '#313946',
  volt: '#7CF7E4',
  dend: '#6FA8FF',
  na: '#FFB547',
  k: '#B48CFF',
  nt: '#FF6B9A',
  myelin: '#CFC4AE',
  under: '#8F7BFF',
};
export const FONT = {
  display: '"Instrument Serif", Georgia, serif',
  sans: '"IBM Plex Sans Condensed", "Arial Narrow", Arial, sans-serif',
  mono: '"IBM Plex Mono", ui-monospace, Menlo, monospace',
};

export const PHASE_NAMES = {
  resting: 'At rest',
  summing: 'Adding up inputs',
  rising: 'Rising: Na+ rushes in',
  falling: 'Falling: K+ flows out',
  undershoot: 'Undershoot',
  refractory: 'Resetting',
};
const PHASE_ORDER = ['resting', 'summing', 'rising', 'falling', 'undershoot', 'refractory'];

// ---------- a rolling record, in simulated time ----------
export function createRecorder(ms = 12, dt = 0.025) {
  const N = Math.ceil(ms / dt);
  const keys = ['t', 'dend', 'soma', 'node', 'term'];
  const buf = {};
  for (const k of keys) buf[k] = new Float32Array(N).fill(-70);
  let head = 0, count = 0, next = 0;
  return {
    N, dt, ms, buf,
    get count() { return count; },
    sample(sim) {
      const t = sim.state.t;
      if (t < next) return;
      next = t + dt;
      const w = sim.watch, V = sim.V;
      buf.t[head] = t; buf.dend[head] = V[w.dend]; buf.soma[head] = V[w.soma]; buf.node[head] = V[w.node]; buf.term[head] = V[w.term];
      head = (head + 1) % N; count = Math.min(N, count + 1);
    },
    back(k) { return (head - 1 - k + N * 2) % N; },
    reset() { head = 0; count = 0; next = 0; for (const k of keys) buf[k].fill(k === 't' ? 0 : -70); },
  };
}

// ---------- text helpers ----------
export const fontHook = { map: null };
export function setFont(ctx, size, fam, weight = 400, italic = false) {
  if (fontHook.map) { ctx.font = `${size}px ${fontHook.map(fam, weight, italic)}`; return; }
  ctx.font = `${italic ? 'italic ' : ''}${weight} ${size}px ${fam}`;
}
export function drawTracked(ctx, text, x, y, track) {
  if ('letterSpacing' in ctx) {
    const prev = ctx.letterSpacing;
    ctx.letterSpacing = `${track}px`;
    ctx.fillText(text, x, y);
    ctx.letterSpacing = prev;
    return;
  }
  let cx = x;
  for (const ch of text) { ctx.fillText(ch, cx, y); cx += ctx.measureText(ch).width + track; }
}
function trackedWidth(ctx, text, track) { return ctx.measureText(text).width + track * Math.max(0, text.length - 1); }
function caption(ctx, x, y, text, color = PAL.ink2, align = 'left') {
  setFont(ctx, 10.5, FONT.sans, 600);
  ctx.fillStyle = color; ctx.textBaseline = 'alphabetic';
  const t = text.toUpperCase();
  const tw = trackedWidth(ctx, t, 1.2);
  ctx.textAlign = 'left';
  drawTracked(ctx, t, align === 'right' ? x - tw : x, y, 1.2);
  return tw;
}
// draws "Na+" and "K+" with a raised plus sign
export function chemText(ctx, text, x, y, size, fam, weight = 400, align = 'left') {
  setFont(ctx, size, fam, weight);
  const parts = text.split(/(\+)/);
  const widths = parts.map((p) => (p === '+' ? (setFont(ctx, size * 0.7, fam, weight), ctx.measureText('+').width) : (setFont(ctx, size, fam, weight), ctx.measureText(p).width)));
  const total = widths.reduce((a, b) => a + b, 0);
  let cx = align === 'right' ? x - total : align === 'center' ? x - total / 2 : x;
  ctx.textAlign = 'left';
  parts.forEach((p, i) => {
    if (p === '+') { setFont(ctx, size * 0.7, fam, weight); ctx.fillText('+', cx, y - size * 0.38); }
    else { setFont(ctx, size, fam, weight); ctx.fillText(p, cx, y); }
    cx += widths[i];
  });
  return total;
}
const fmt = (v, d = 0) => (v < 0 ? '−' : '') + Math.abs(v).toFixed(d);

// ---------- oscilloscope ----------
export function drawScope(ctx, x, y, w, h, rec) {
  const lo = -100, hi = 50;
  const Y = (v) => y + h - ((v - lo) / (hi - lo)) * h;
  ctx.fillStyle = PAL.panel;
  ctx.fillRect(x, y, w, h);
  // grid
  ctx.strokeStyle = PAL.rule; ctx.lineWidth = 1;
  for (let i = 1; i < 6; i++) { const gx = Math.round(x + (w * i) / 6) + 0.5; ctx.beginPath(); ctx.moveTo(gx, y); ctx.lineTo(gx, y + h); ctx.stroke(); }
  for (let v = -100; v <= 50; v += 25) { const gy = Math.round(Y(v)) + 0.5; ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(x + w, gy); ctx.stroke(); }
  // reference lines
  const ref = (v, label, color, dash) => {
    const gy = Math.round(Y(v)) + 0.5;
    ctx.strokeStyle = color; ctx.setLineDash(dash || []); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(x + w, gy); ctx.stroke(); ctx.setLineDash([]);
    setFont(ctx, 9.5, FONT.mono, 400); ctx.fillStyle = color; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
    ctx.fillText(label, x + w - 4, gy - 2);
  };
  ref(PUBLISHED.peak, `peak +${PUBLISHED.peak}`, PAL.ink3, [2, 3]);
  ref(0, '0 mV', PAL.rule2);
  ref(PUBLISHED.threshold, `threshold ${fmt(PUBLISHED.threshold)}`, PAL.na, [5, 4]);
  ref(PUBLISHED.rest, `rest ${fmt(PUBLISHED.rest)}`, PAL.ink3);
  // traces, newest at the right
  const n = rec.count;
  const span = rec.N;
  const trace = (key, color, width) => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let k = 0; k < n; k++) {
      const i = rec.back(k);
      const px = x + w - (k / (span - 1)) * w;
      const py = Math.max(y, Math.min(y + h, Y(rec.buf[key][i])));
      if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
  };
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  trace('dend', PAL.dend, 1.2);
  trace('term', PAL.nt, 1.2);
  trace('soma', PAL.ink, 1.4);
  ctx.shadowColor = PAL.volt; ctx.shadowBlur = 6;
  trace('node', PAL.volt, 1.8);
  ctx.restore();
  // axes
  setFont(ctx, 9.5, FONT.mono, 400); ctx.fillStyle = PAL.ink3; ctx.textBaseline = 'top';
  for (let i = 0; i <= 6; i += 2) {
    ctx.textAlign = i === 0 ? 'left' : i === 6 ? 'right' : 'center';
    ctx.fillText(i === 6 ? 'now' : `−${rec.ms - (rec.ms * i) / 6} ms`, x + (w * i) / 6, y + h + 4);
  }
  ctx.strokeStyle = PAL.rule2; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}

function legend(ctx, x, y, items) {
  let cx = x;
  for (const [label, color] of items) {
    ctx.fillStyle = color; ctx.fillRect(cx, y - 4, 10, 2);
    setFont(ctx, 10.5, FONT.sans, 400); ctx.fillStyle = PAL.ink2; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(label, cx + 14, y - 3);
    cx += 14 + ctx.measureText(label).width + 12;
  }
}

function reading(ctx, x, y, w, label, value, unit, tag, color = PAL.ink) {
  caption(ctx, x, y, label, PAL.ink3);
  setFont(ctx, 26, FONT.mono, 400);
  ctx.fillStyle = color; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillText(value, x, y + 30);
  const vw = ctx.measureText(value).width;
  setFont(ctx, 11, FONT.mono, 400); ctx.fillStyle = PAL.ink2;
  ctx.fillText(unit, x + vw + 5, y + 30);
  if (tag) { setFont(ctx, 9.5, FONT.mono, 400); ctx.fillStyle = PAL.ink3; ctx.fillText(tag, x, y + 45); }
}

function bar(ctx, x, y, w, h, frac, color) {
  ctx.fillStyle = PAL.rule; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color; ctx.fillRect(x, y, Math.max(0, Math.min(1, frac)) * w, h);
}

// ---------- right column ----------
export function drawRightPanel(ctx, w, h, sim, rec, info) {
  const pad = 0;
  let y = 14;
  const W = w - pad * 2;
  caption(ctx, pad, y, 'Membrane potential', PAL.ink);
  setFont(ctx, 10.5, FONT.mono, 400); ctx.fillStyle = PAL.ink3; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
  ctx.fillText('mV, recorded in four places', pad + W, y);
  y += 16;
  legend(ctx, pad, y, [['dendrite', PAL.dend], ['cell body', PAL.ink], ['node 5', PAL.volt], ['terminal', PAL.nt]]);
  y += 10;
  const scopeH = Math.max(150, Math.min(250, h * 0.3));
  drawScope(ctx, pad, y, W, scopeH, rec);
  y += scopeH + 30;

  // readings
  const colW = W / 3;
  const vSoma = sim.V[sim.watch.soma];
  reading(ctx, pad, y, colW, 'Cell body', fmt(vSoma, 1), 'mV', 'modelled');
  reading(ctx, pad + colW, y, colW, 'Spikes', String(sim.state.spikes), '', `${fmt(info.firing, 1)} per second`);
  const vel = sim.state.velocity;
  reading(ctx, pad + colW * 2, y, colW, 'Conduction', vel ? vel.toFixed(1) : '--', 'm/s', sim.state.myelin ? 'modelled, myelinated' : 'modelled, bare axon', PAL.volt);
  y += 64;
  // slowed-down time
  caption(ctx, pad, y, 'Time on screen', PAL.ink3);
  setFont(ctx, 12, FONT.mono, 400); ctx.fillStyle = PAL.ink2; ctx.textAlign = 'right';
  const st = info.stretch;
  const stTxt = st >= 1 ? `${st.toFixed(1)} s` : `${(st * 1000).toFixed(0)} ms`;
  ctx.fillText(`1 ms in the cell = ${stTxt} here`, pad + W, y);
  y += 9;
  bar(ctx, pad, y, W, 3, Math.log10(st / 0.004) / Math.log10(3 / 0.004), PAL.ink3);
  y += 30;

  // channel gates at the watched node
  caption(ctx, pad, y, 'Channels at node 5', PAL.ink);
  setFont(ctx, 10.5, FONT.mono, 400); ctx.fillStyle = PAL.ink3; ctx.textAlign = 'right';
  ctx.fillText('share open, modelled', pad + W, y);
  y += 16;
  const c = sim.watch.node;
  const m = sim.m[c], hh = sim.h[c], n = sim.n[c];
  const tox = sim.state.toxin;
  const naOpen = tox === 'ttx' ? 0 : m * m * m * hh;
  const kOpen = n ** 4 * (tox === 'tea' ? 0.2 : 1);
  const rows = [
    ['Na+ gate m (opens fast)', m, PAL.na],
    ['Na+ gate h (shuts later)', hh, PAL.na],
    ['K+ gate n (opens slowly)', n, PAL.k],
    ['Na+ channels open', naOpen * 4, PAL.na, tox === 'ttx' ? 'blocked' : `${(naOpen * 100).toFixed(0)}%`],
    ['K+ channels open', kOpen * 3, PAL.k, tox === 'tea' ? `${(kOpen * 100).toFixed(0)}% TEA` : `${(kOpen * 100).toFixed(0)}%`],
  ];
  for (const [label, v, col, txt] of rows) {
    ctx.fillStyle = PAL.ink2; ctx.textBaseline = 'alphabetic';
    chemText(ctx, label, pad, y + 9, 11, FONT.sans, 400);
    bar(ctx, pad + W * 0.5, y + 3, W * 0.36, 6, v, col);
    setFont(ctx, 10.5, FONT.mono, 400); ctx.fillStyle = PAL.ink2; ctx.textAlign = 'right';
    ctx.fillText(txt || v.toFixed(2), pad + W, y + 9);
    y += 19;
  }
  y += 20;

  // ions
  caption(ctx, pad, y, 'Ions across the membrane', PAL.ink);
  setFont(ctx, 10.5, FONT.mono, 400); ctx.fillStyle = PAL.ink3; ctx.textAlign = 'right';
  ctx.fillText('published, 37 °C', pad + W, y);
  y += 20;
  const cols = [pad, pad + W * 0.3, pad + W * 0.52, pad + W * 0.74];
  setFont(ctx, 10, FONT.sans, 600); ctx.fillStyle = PAL.ink3; ctx.textAlign = 'left';
  ['', 'OUTSIDE', 'INSIDE', 'BALANCE AT'].forEach((t, i) => ctx.fillText(t, cols[i], y));
  y += 18;
  const ions = [
    ['Na+', PUBLISHED.naOut, PUBLISHED.naIn, nernst(PUBLISHED.naOut, PUBLISHED.naIn), PAL.na],
    ['K+', PUBLISHED.kOut, PUBLISHED.kIn, nernst(PUBLISHED.kOut, PUBLISHED.kIn), PAL.k],
  ];
  for (const [nm, o, i, E, col] of ions) {
    ctx.fillStyle = col; ctx.textBaseline = 'alphabetic';
    chemText(ctx, nm, cols[0], y, 15, FONT.mono, 600);
    setFont(ctx, 13, FONT.mono, 400); ctx.fillStyle = PAL.ink; ctx.textAlign = 'left';
    ctx.fillText(`${o} mM`, cols[1], y); ctx.fillText(`${i} mM`, cols[2], y);
    ctx.fillText(`${fmt(E, 0)} mV`, cols[3], y);
    y += 20;
  }
  setFont(ctx, 10, FONT.sans, 400); ctx.fillStyle = PAL.ink3; ctx.textAlign = 'left';
  ctx.fillText('Balance from the Nernst equation. The spike swings between these two.', pad, y + 2);
  y += 30;

  // phase ladder
  caption(ctx, pad, y, 'Where the spike is', PAL.ink);
  y += 14;
  const ph = sim.phase();
  const stepW = W / PHASE_ORDER.length;
  PHASE_ORDER.forEach((p, i) => {
    const on = p === ph;
    const x0 = pad + i * stepW;
    ctx.fillStyle = on ? (p === 'rising' ? PAL.na : p === 'falling' ? PAL.k : PAL.volt) : PAL.rule;
    ctx.fillRect(x0 + 1, y, stepW - 2, 4);
    setFont(ctx, 10, FONT.sans, on ? 600 : 400);
    ctx.fillStyle = on ? PAL.ink : PAL.ink3; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    const short = { resting: 'rest', summing: 'sum', rising: 'rise', falling: 'fall', undershoot: 'dip', refractory: 'reset' }[p];
    ctx.fillText(short, x0 + 1, y + 8);
  });
}

// ---------- bottom strip: voltage along the axon ----------
export function drawBottomStrip(ctx, w, h, sim, raster) {
  const morph = sim.morph, comps = morph.comps, V = sim.V;
  // path from the cell body out to the middle bouton
  if (!sim.__path) {
    const path = [];
    let c = morph.boutons[1];
    while (c >= 0) { path.unshift(c); c = comps[c].parent; }
    sim.__path = path;
  }
  const path = sim.__path;
  const xMax = comps[path[path.length - 1]].x;
  const rx = w * 0.74;
  const left = 0, plotW = rx - 26;
  const top = 26, bot = h - 22, ph = bot - top;
  const lo = -100, hi = 50;
  const X = (um) => left + (um / xMax) * plotW;
  const Y = (v) => bot - ((v - lo) / (hi - lo)) * ph;
  caption(ctx, left, 14, 'Voltage along the axon', PAL.ink);
  setFont(ctx, 10.5, FONT.mono, 400); ctx.fillStyle = PAL.ink3; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
  ctx.fillText(`${(xMax / 1000).toFixed(1)} mm from cell body to terminal`, left + plotW, 14);
  // threshold and rest
  ctx.strokeStyle = PAL.rule; ctx.lineWidth = 1;
  for (const v of [-70, 0, 40]) { const gy = Math.round(Y(v)) + 0.5; ctx.beginPath(); ctx.moveTo(left, gy); ctx.lineTo(left + plotW, gy); ctx.stroke(); }
  setFont(ctx, 9.5, FONT.mono, 400); ctx.fillStyle = PAL.ink3; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('+40', left + plotW + 4, Y(40)); ctx.fillText('0', left + plotW + 4, Y(0)); ctx.fillText('−70', left + plotW + 4, Y(-70));
  // myelin bars and node ticks
  const nodeSet = new Set(morph.nodes);
  for (const segs of morph.internodes) {
    const a = comps[segs[0]], b = comps[segs[segs.length - 1]];
    ctx.fillStyle = sim.state.myelin ? 'rgba(207,196,174,0.22)' : 'rgba(207,196,174,0.05)';
    ctx.fillRect(X(a.x - a.L / 2) + 1, bot + 5, X(b.x + b.L / 2) - X(a.x - a.L / 2) - 2, 5);
  }
  morph.nodes.forEach((ci, k) => {
    const gx = Math.round(X(comps[ci].x)) + 0.5;
    ctx.strokeStyle = PAL.rule2; ctx.beginPath(); ctx.moveTo(gx, top); ctx.lineTo(gx, bot + 10); ctx.stroke();
    if (k > 0 && k < morph.nodes.length - 1 && k % 3 === 0) {
      setFont(ctx, 9, FONT.mono, 400); ctx.fillStyle = PAL.ink3; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.fillText(`n${k + 1}`, gx, bot + 12);
    }
  });
  // the curve, filled
  ctx.beginPath();
  path.forEach((ci, i) => { const px = X(comps[ci].x), py = Y(V[ci]); if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); });
  const grad = ctx.createLinearGradient(0, top, 0, bot);
  grad.addColorStop(0, 'rgba(124,247,228,0.35)'); grad.addColorStop(1, 'rgba(124,247,228,0.0)');
  ctx.save();
  ctx.lineTo(X(xMax), bot); ctx.lineTo(X(0), bot); ctx.closePath();
  ctx.fillStyle = grad; ctx.fill();
  ctx.restore();
  ctx.beginPath();
  path.forEach((ci, i) => { const px = X(comps[ci].x), py = Y(V[ci]); if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); });
  ctx.strokeStyle = PAL.volt; ctx.lineWidth = 1.6; ctx.shadowColor = PAL.volt; ctx.shadowBlur = 6; ctx.stroke(); ctx.shadowBlur = 0;
  // the labels for the two ends
  setFont(ctx, 9.5, FONT.sans, 600); ctx.fillStyle = PAL.ink3; ctx.textBaseline = 'top'; ctx.textAlign = 'left';
  ctx.fillText('AXON START', left, bot + 12);
  ctx.textAlign = 'right';
  ctx.fillText('TERMINAL', left + plotW, bot + 12);

  // raster: inputs and spikes over the last few seconds on screen
  const x0 = rx + 18, rw = w - x0;
  caption(ctx, x0, 14, 'Inputs and spikes', PAL.ink);
  const span = raster.span;
  const rowY = [top + ph * 0.28, top + ph * 0.72];
  setFont(ctx, 9.5, FONT.mono, 400); ctx.fillStyle = PAL.ink3; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('in', x0, rowY[0]); ctx.fillText('out', x0, rowY[1]);
  const gx0 = x0 + 26, gw = rw - 26;
  ctx.strokeStyle = PAL.rule; ctx.beginPath(); ctx.moveTo(gx0, rowY[0] + 0.5); ctx.lineTo(gx0 + gw, rowY[0] + 0.5); ctx.moveTo(gx0, rowY[1] + 0.5); ctx.lineTo(gx0 + gw, rowY[1] + 0.5); ctx.stroke();
  for (const e of raster.items) {
    const age = raster.now - e.t;
    if (age > span) continue;
    const px = gx0 + gw - (age / span) * gw;
    if (e.kind === 'volley') { ctx.strokeStyle = PAL.dend; ctx.lineWidth = 1 + 1.5 * e.w; ctx.beginPath(); ctx.moveTo(px, rowY[0] - 8); ctx.lineTo(px, rowY[0] + 8); ctx.stroke(); }
    else { ctx.strokeStyle = PAL.volt; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(px, rowY[1] - 12); ctx.lineTo(px, rowY[1] + 12); ctx.stroke(); }
  }
  ctx.lineWidth = 1;
  setFont(ctx, 9.5, FONT.mono, 400); ctx.fillStyle = PAL.ink3; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
  ctx.fillText('now', gx0 + gw, bot + 12);
  ctx.textAlign = 'left';
  ctx.fillText(`−${span} s`, gx0, bot + 12);
}

// ---------- callouts on the 3D view ----------
export function drawLabels(ctx, items, w, h, alpha = 1, opts = {}) {
  if (alpha <= 0.01 || !items.length) return;
  const margin = opts.margin ?? 16, gap = opts.gap ?? 46;
  const cx = opts.centerX ?? w / 2;
  const left = items.filter((it) => it.x < cx).sort((a, b) => a.y - b.y);
  const right = items.filter((it) => it.x >= cx).sort((a, b) => a.y - b.y);
  ctx.save();
  ctx.globalAlpha = alpha;
  const place = (list, side) => {
    const ys = list.map((it) => it.y - 26);
    for (let pass = 0; pass < 40; pass++) {
      for (let i = 1; i < ys.length; i++) if (ys[i] - ys[i - 1] < gap) { const d = (gap - (ys[i] - ys[i - 1])) / 2; ys[i - 1] -= d; ys[i] += d; }
      for (let i = 0; i < ys.length; i++) ys[i] = Math.max(opts.top ?? 36, Math.min(h - (opts.bottom ?? 40), ys[i]));
    }
    list.forEach((it, i) => {
      const tx = side < 0 ? (opts.leftX ?? margin) : w - (opts.rightX ?? margin);
      const ty = ys[i];
      setFont(ctx, 11.5, FONT.sans, 600);
      const en = it.en.toUpperCase();
      const tw = trackedWidth(ctx, en, 1);
      setFont(ctx, 14, FONT.display, 400, true);
      const lw = it.note ? ctx.measureText(it.note).width : 0;
      const blockW = Math.max(tw, lw);
      const elbowX = side < 0 ? tx + blockW + 8 : tx - blockW - 8;
      ctx.strokeStyle = 'rgba(232,228,218,0.55)'; ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(elbowX, ty - 4);
      ctx.lineTo(elbowX + (side < 0 ? 12 : -12), ty - 4);
      ctx.lineTo(it.x, it.y);
      ctx.stroke();
      ctx.fillStyle = PAL.bg;
      ctx.beginPath(); ctx.arc(it.x, it.y, 3.6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = PAL.ink; ctx.lineWidth = 1.2; ctx.stroke();
      // a dark card behind the words so they read over the cell
      {
        const bx = side < 0 ? tx - 7 : tx - blockW - 7, by = ty - 14, bh = it.note ? 38 : 20;
        ctx.fillStyle = 'rgba(11,14,19,0.78)';
        ctx.fillRect(bx, by, blockW + 14, bh);
        ctx.fillStyle = side < 0 ? PAL.volt : PAL.volt;
        ctx.fillRect(side < 0 ? bx : bx + blockW + 13, by, 1, bh);
      }
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = PAL.ink;
      // label, with Na+ / K+ written as ions
      if (/\+/.test(en)) chemText(ctx, en, side < 0 ? tx : tx, ty, 11.5, FONT.sans, 600, side < 0 ? 'left' : 'right');
      else { setFont(ctx, 11.5, FONT.sans, 600); ctx.textAlign = 'left'; drawTracked(ctx, en, side < 0 ? tx : tx - tw, ty, 1); }
      if (it.note) {
        ctx.fillStyle = PAL.ink2; ctx.textAlign = side < 0 ? 'left' : 'right';
        if (/\+/.test(it.note)) chemText(ctx, it.note, tx, ty + 16, 14, FONT.display, 400, side < 0 ? 'left' : 'right');
        else { setFont(ctx, 14, FONT.display, 400, true); ctx.fillText(it.note, tx, ty + 16); }
      }
    });
  };
  place(left, -1); place(right, 1);
  ctx.restore();
}

// ---------- compact panel for tall frames (the portrait video) ----------
export function drawCompactPanel(ctx, w, h, sim, rec, info) {
  caption(ctx, 0, 12, 'Membrane potential', PAL.ink);
  legend(ctx, 0, 30, [['dendrite', PAL.dend], ['cell body', PAL.ink], ['node 5', PAL.volt], ['terminal', PAL.nt]]);
  const sw = w * 0.64;
  drawScope(ctx, 0, 40, sw, h - 58, rec);
  const x = sw + 22, cw = w - x;
  const vel = sim.state.velocity;
  reading(ctx, x, 14, cw, 'Cell body', fmt(sim.V[sim.watch.soma], 1), 'mV', 'modelled');
  reading(ctx, x, 78, cw, 'Spikes', String(sim.state.spikes), '', `${fmt(info.firing, 1)} per second`);
  reading(ctx, x, 142, cw, 'Conduction', vel ? vel.toFixed(1) : '--', 'm/s', sim.state.myelin ? 'myelinated' : 'bare axon', PAL.volt);
}
