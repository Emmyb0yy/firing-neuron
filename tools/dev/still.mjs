// dev: render stills of each view at a chosen moment
import { makeRenderer } from '../gl-node.mjs';
import { createCanvas } from '@napi-rs/canvas';
import fs from 'fs';
import { createNeuronSim } from '../../js/sim.js';
import { buildNeuron } from '../../js/neuron-model.js';
import { createDirector, VIEW_ORDER } from '../../js/director.js';
const W = +(process.env.W || 1000), H = +(process.env.H || 640);
const { renderer, read, THREE } = makeRenderer(W, H);
const sim = createNeuronSim();
sim.setInputs(false);
const neuron = buildNeuron(THREE, sim, { pixelRatio: 1 });
console.log('stats', neuron.stats);
const dir = createDirector(THREE, neuron);
dir.resize(W, H);
const at = +(process.env.AT || 1.6); // ms after stimulus
const views = (process.env.VIEWS || VIEW_ORDER.join(',')).split(',');
for (const v of views) {
  const s2 = createNeuronSim(); s2.setInputs(false);
  // re-use the model with a fresh sim
  dir.jump(v);
  s2.on((e) => neuron.onEvent(e));
  for (let t = 0; t < 2; t += 0.01) s2.advance(0.01);
  s2.stimulate();
  const steps = Math.round(at / 0.005);
  for (let i = 0; i < steps; i++) { s2.advance(0.005); s2.drainEvents && s2.drainEvents(); if (i % 20 === 0) dir.update(s2, 1 / 30); }
  for (let i = 0; i < 4; i++) dir.update(s2, 1 / 60);
  renderer.render(dir.scene, dir.camera);
  const px = read();
  const c = createCanvas(W, H), ctx = c.getContext('2d');
  ctx.fillStyle = '#0B0E13'; ctx.fillRect(0, 0, W, H);
  const tmp = createCanvas(W, H); const tctx = tmp.getContext('2d');
  const img = tctx.createImageData(W, H); img.data.set(px); tctx.putImageData(img, 0, 0);
  ctx.drawImage(tmp, 0, 0);
  ctx.fillStyle = '#fff'; ctx.font = '16px sans-serif';
  ctx.fillText(`${v}  t=${at}ms  soma ${s2.V[0].toFixed(1)}`, 12, 22);
  for (const it of dir.labelItems(W, H)) { ctx.fillStyle = '#ff0'; ctx.fillRect(it.x - 2, it.y - 2, 4, 4); ctx.fillText(it.en, it.x + 4, it.y); }
  fs.writeFileSync(`/tmp/nstill/${v}-${at}.png`, c.toBuffer('image/png'));
  console.log('wrote', v);
}
