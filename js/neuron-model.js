// The specimen: one neuron drawn in three.js from the simulation's own
// compartments. Every tube, sheath, bouton, channel, vesicle and ion is made
// here in code. Drawn not to scale: a node of Ranvier is about 1 um long and an
// internode about 300 um, so the layout keeps the order of the parts and
// stretches the small ones until they can be seen.

const TAU = Math.PI * 2;

export const INK = {
  bg: 0x07090d,
  membrane: [0.16, 0.22, 0.30],
  membraneLit: [0.36, 0.45, 0.56],
  epsp: [0.20, 0.55, 0.70],
  spike: [0.55, 1.0, 0.93],
  under: [0.55, 0.45, 1.0],
  myelin: [0.86, 0.82, 0.72],
  na: [1.0, 0.71, 0.28],
  k: [0.71, 0.55, 1.0],
  nt: [1.0, 0.42, 0.62],
  target: [0.25, 0.23, 0.33],
};

function seeded(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// ---------- layout: a curve and a drawn length for every branch ----------
export function layoutNeuron(THREE, morph) {
  const V3 = (x, y, z = 0) => new THREE.Vector3(x, y, z);
  const rnd = seeded(21);
  const comps = morph.comps;
  const soma = V3(-13, 4.2, 0);
  const somaR = 1.75;
  const B = []; // drawn branches
  const compInfo = comps.map(() => ({ branch: -1, s: 0, len: 0 }));
  const branchByFirst = new Map();

  function addBranch(br, points, lens, radius, opts = {}) {
    const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
    const L = lens.reduce((a, b) => a + b, 0);
    const centres = [];
    let acc = 0;
    lens.forEach((l, k) => { centres.push(acc + l / 2); compInfo[br.comps[k]] = { branch: B.length, s: acc + l / 2, len: l }; acc += l; });
    const b = { ...br, curve, L, lens, centres, radius, chain: [br.from, ...br.comps], chainS: [0, ...centres], ...opts };
    branchByFirst.set(br.comps[0], B.length);
    B.push(b);
    return b;
  }
  const dir2 = (deg, z = 0) => V3(Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180), z).normalize();

  // dendrites
  const primAngles = [96, 138, 182, 226, 268, 52];
  const ends = {};
  for (const br of morph.branches.filter((b) => b.kind === 'dend' && b.order === 1)) {
    const a = primAngles[br.id];
    const d = dir2(a, (rnd() - 0.5) * 0.6);
    const L = 3.6 + rnd() * 0.6;
    const p0 = soma.clone().addScaledVector(d, somaR * 0.7);
    const bend = d.clone().applyAxisAngle(V3(0, 0, 1), (rnd() - 0.5) * 0.5);
    const p1 = p0.clone().addScaledVector(d, L * 0.5).add(V3(0, 0, (rnd() - 0.5) * 0.8));
    const p2 = p1.clone().addScaledVector(bend, L * 0.5);
    const b = addBranch(br, [p0, p1, p2], br.comps.map(() => L / 3), (t) => 0.46 - 0.24 * t);
    ends[br.comps[br.comps.length - 1]] = { p: p2, d: bend, a };
    b.angle = a;
  }
  for (const br of morph.branches.filter((b) => b.kind === 'dend' && b.order === 2)) {
    const e = ends[br.from];
    const side = br.id % 2 === 0 ? 1 : -1;
    const d = e.d.clone().applyAxisAngle(V3(0, 0, 1), side * (0.42 + rnd() * 0.2)).add(V3(0, 0, (rnd() - 0.5) * 0.5)).normalize();
    const L = 3.2 + rnd() * 0.9;
    const p0 = e.p.clone();
    const p1 = p0.clone().addScaledVector(d, L * 0.5).add(V3((rnd() - 0.5) * 0.4, (rnd() - 0.5) * 0.4, (rnd() - 0.5) * 0.6));
    const d2 = d.clone().applyAxisAngle(V3(0, 0, 1), side * (rnd() - 0.3) * 0.5);
    const p2 = p1.clone().addScaledVector(d2, L * 0.5);
    addBranch(br, [p0, p1, p2], br.comps.map(() => L / 3), (t) => 0.22 - 0.15 * t);
  }
  // axon initial segment and hillock
  const aisBr = morph.branches.find((b) => b.kind === 'ais');
  const axDir = V3(1, -0.42, 0.05).normalize();
  const a0 = soma.clone().addScaledVector(axDir, somaR * 0.8);
  const a1 = a0.clone().addScaledVector(axDir, 1.9);
  addBranch(aisBr, [a0, a0.clone().lerp(a1, 0.5), a1], aisBr.comps.map(() => 1.9 / 3), (t) => 0.5 * (1 - t) ** 2 + 0.2 + 0.0 * t);
  // the myelinated axon, an easy S across the plate
  const axBr = morph.branches.find((b) => b.kind === 'axon');
  const INT = 2.4, NODE = 0.17;
  const axLens = axBr.comps.map((c) => (comps[c].kind === 'node' ? NODE : INT / 5));
  const axPts = [a1, V3(-6.4, 0.2, 0.6), V3(-0.6, 0.9, -0.5), V3(5.6, -2.9, 0.5), V3(11.0, -3.2, 0)];
  const ax = addBranch(axBr, axPts, axLens, () => 0.2);
  // terminal
  const preBr = morph.branches.find((b) => b.kind === 'term');
  const endP = ax.curve.getPointAt(1), endT = ax.curve.getTangentAt(1);
  const split = endP.clone().addScaledVector(endT, 1.5);
  addBranch(preBr, [endP, endP.clone().lerp(split, 0.5).add(V3(0, 0.08, 0)), split], [0.75, 0.75], (t) => 0.2 - 0.06 * t);
  const boutonR = 0.42;
  const targetR = 1.7;
  const target = split.clone().addScaledVector(endT, 1.35 + boutonR + 0.12 + targetR);
  const boutons = [];
  for (const br of morph.branches.filter((b) => b.kind === 'twig')) {
    const ang = (br.id - 1) * 0.62;
    const d = endT.clone().multiplyScalar(-1).applyAxisAngle(V3(0, 0, 1), ang);
    const bc = target.clone().addScaledVector(d, targetR + 0.1 + boutonR);
    const mid = split.clone().lerp(bc, 0.5).addScaledVector(V3(-endT.y, endT.x, 0), ang * 0.35);
    const neck = bc.clone().addScaledVector(d, boutonR * 0.85);
    const b = addBranch({ ...br, comps: [br.comps[0]] }, [split.clone(), mid, neck], [1.2], () => 0.12);
    compInfo[br.comps[1]] = { branch: B.length - 1, s: 1.2, len: 0 };
    boutons.push({ comp: br.comps[1], centre: bc, normal: d.clone().multiplyScalar(-1), branch: b });
  }
  return { soma, somaR, branches: B, compInfo, boutons, target, targetR, targetAxis: V3(0.25, 1, 0.1).normalize(), axon: ax, INT, NODE };
}

// ---------- geometry helpers ----------
function tube(THREE, curve, samples, radial, radiusAt, attrFor, opts = {}) {
  const frames = curve.computeFrenetFrames(samples, false);
  const pos = [], nor = [], uvs = [], cen = [], idx = [];
  const extra = {};
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const P = curve.getPointAt(t);
    const N = frames.normals[i], Bn = frames.binormals[i];
    const r = radiusAt(t);
    const a = attrFor(t);
    for (let j = 0; j <= radial; j++) {
      const th = (j / radial) * TAU;
      const nx = Math.cos(th) * N.x + Math.sin(th) * Bn.x;
      const ny = Math.cos(th) * N.y + Math.sin(th) * Bn.y;
      const nz = Math.cos(th) * N.z + Math.sin(th) * Bn.z;
      pos.push(P.x + nx * r, P.y + ny * r, P.z + nz * r);
      nor.push(nx, ny, nz);
      uvs.push(t, j / radial);
      cen.push(P.x, P.y, P.z);
      for (const k in a) (extra[k] ||= []).push(a[k]);
    }
  }
  const row = radial + 1;
  for (let i = 0; i < samples; i++) for (let j = 0; j < radial; j++) {
    const a = i * row + j, b = a + row;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  // round caps so tips read as solid
  if (opts.capEnd) {
    const P = curve.getPointAt(1), T = curve.getTangentAt(1), r = radiusAt(1);
    const base = pos.length / 3;
    const a = attrFor(1);
    const rings = 4;
    const N = frames.normals[samples], Bn = frames.binormals[samples];
    for (let k = 1; k <= rings; k++) {
      const ph = (k / rings) * (Math.PI / 2);
      for (let j = 0; j <= radial; j++) {
        const th = (j / radial) * TAU;
        const rx = Math.cos(th) * N.x + Math.sin(th) * Bn.x, ry = Math.cos(th) * N.y + Math.sin(th) * Bn.y, rz = Math.cos(th) * N.z + Math.sin(th) * Bn.z;
        const c = Math.cos(ph), s = Math.sin(ph);
        const nx = rx * c + T.x * s, ny = ry * c + T.y * s, nz = rz * c + T.z * s;
        pos.push(P.x + nx * r, P.y + ny * r, P.z + nz * r);
        nor.push(nx, ny, nz); uvs.push(1, j / radial); cen.push(P.x, P.y, P.z);
        for (const q in a) extra[q].push(a[q]);
      }
    }
    for (let k = 0; k < rings; k++) for (let j = 0; j < radial; j++) {
      const a0 = (k === 0 ? samples * row : base + (k - 1) * row) + j;
      const b0 = base + k * row + j;
      idx.push(a0, b0, a0 + 1, b0, b0 + 1, a0 + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('centre', new THREE.Float32BufferAttribute(cen, 3));
  for (const k in extra) g.setAttribute(k, new THREE.Float32BufferAttribute(extra[k], 1));
  g.setIndex(idx);
  return g;
}

function sphere(THREE, c, r, detail, attrs, warp) {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const p = g.attributes.position;
  const n = p.count;
  const cen = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (warp) [x, y, z] = warp(x, y, z);
    p.setXYZ(i, x + c.x, y + c.y, z + c.z);
    cen[i * 3] = c.x; cen[i * 3 + 1] = c.y; cen[i * 3 + 2] = c.z;
  }
  // smooth normals: the shapes stay close to round, so the direction from the centre will do
  const nrm = g.attributes.normal;
  for (let i = 0; i < n; i++) {
    const x = p.getX(i) - c.x, y = p.getY(i) - c.y, z = p.getZ(i) - c.z;
    const l = Math.hypot(x, y, z) || 1;
    nrm.setXYZ(i, x / l, y / l, z / l);
  }
  g.setAttribute('centre', new THREE.BufferAttribute(cen, 3));
  for (const k in attrs) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n).fill(attrs[k]), 1));
  return g;
}

function merge(THREE, geos) {
  // a small merge for indexed geometries with identical attribute sets
  const out = new THREE.BufferGeometry();
  const names = Object.keys(geos[0].attributes);
  let total = 0, totalIdx = 0;
  for (const g of geos) { total += g.attributes.position.count; totalIdx += g.index ? g.index.count : g.attributes.position.count; }
  for (const nm of names) {
    const size = geos[0].attributes[nm].itemSize;
    const arr = new Float32Array(total * size);
    let o = 0;
    for (const g of geos) { arr.set(g.attributes[nm].array, o); o += g.attributes[nm].array.length; }
    out.setAttribute(nm, new THREE.BufferAttribute(arr, size));
  }
  const idx = new Uint32Array(totalIdx);
  let o = 0, base = 0;
  for (const g of geos) {
    if (g.index) { for (let i = 0; i < g.index.count; i++) idx[o++] = g.index.array[i] + base; }
    else for (let i = 0; i < g.attributes.position.count; i++) idx[o++] = i + base;
    base += g.attributes.position.count;
  }
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

// ---------- shaders ----------
const MEMBRANE_VS = `
attribute float vu;
attribute float seg;
attribute vec3 centre;
uniform float uExplode;
uniform float uHalo;
varying vec3 vN;
varying vec3 vW;
varying float vU;
varying vec3 vC;
void main() {
  vU = vu;
  vec3 p = position;
  // the explode view lifts each sheath off the axon
  if (seg > 0.5) {
    float k = uExplode;
    float s = mod(seg, 2.0) < 0.5 ? 1.0 : -1.0;
    p += vec3(0.0, (1.9 + 0.35 * s) * k, 1.2 * s * k);
  }
  p += normal * uHalo;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vW = w.xyz;
  vC = (modelMatrix * vec4(centre + (p - position - normal * uHalo), 1.0)).xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const MEMBRANE_FS = `
uniform sampler2D uVolt;
uniform vec3 uBase, uBaseLit, uEpsp, uSpike, uUnder, uNa;
uniform float uAlpha;
uniform float uGlow;
uniform float uCut;
varying vec3 vN;
varying vec3 vW;
varying vec3 vC;
varying float vU;
void main() {
  vec4 tx = texture2D(uVolt, vec2(vU, 0.5));
  float v = tx.r * 160.0 - 100.0;
  vec3 n = normalize(vN);
  vec3 vd = normalize(cameraPosition - vW);
  if (!gl_FrontFacing) n = -n;
  vec3 L1 = normalize(vec3(-0.4, 0.8, 0.6));
  float lam = max(dot(n, L1), 0.0);
  float rim = pow(1.0 - max(dot(n, vd), 0.0), 2.4);
  vec3 col = mix(uBase, uBaseLit, lam) + rim * vec3(0.25, 0.36, 0.48);
  float dep = clamp((v + 69.0) / 26.0, 0.0, 1.0);
  float spk = clamp((v + 45.0) / 80.0, 0.0, 1.0);
  float und = clamp((-71.0 - v) / 18.0, 0.0, 1.0);
  vec3 H = normalize(L1 + vd);
  col += vec3(0.55, 0.7, 0.85) * pow(max(dot(n, H), 0.0), 40.0) * 0.35;
  col += uEpsp * dep * (0.25 + 0.55 * rim) * uGlow;
  col = mix(col, uSpike * (0.42 + 0.42 * lam + 0.55 * rim), spk * 0.85 * uGlow);
  col += vec3(0.9, 1.0, 1.0) * pow(spk, 4.0) * 0.22 * uGlow;
  col += uNa * tx.g * 0.55 * uGlow;
  col = mix(col, col + uUnder * 0.35, und * uGlow);
#ifdef CUT
  // the terminal opens toward the camera in the synapse view
  vec3 toCam = normalize(cameraPosition - vC);
  float sideC = dot(normalize(vW - vC), toCam);
  if (sideC > mix(1.5, 0.05, uCut)) discard;
  if (!gl_FrontFacing) col = uBase * (0.5 + 0.35 * lam) + uEpsp * dep * 0.12 + uSpike * spk * 0.22;
#endif
  gl_FragColor = vec4(col, uAlpha);
}`;

const HALO_FS = `
uniform sampler2D uVolt;
uniform vec3 uSpike, uEpsp;
uniform float uGlow;
varying vec3 vN;
varying vec3 vW;
varying float vU;
void main() {
  float v = texture2D(uVolt, vec2(vU, 0.5)).r * 160.0 - 100.0;
  vec3 n = normalize(vN);
  vec3 vd = normalize(cameraPosition - vW);
  float f = pow(max(dot(n, vd), 0.0), 2.2);
  float spk = clamp((v + 45.0) / 80.0, 0.0, 1.0);
  float dep = clamp((v + 69.0) / 26.0, 0.0, 1.0);
  float a = (spk * 0.9 + dep * 0.06) * f * uGlow;
  gl_FragColor = vec4(mix(uEpsp, uSpike, spk) * a, a);
}`;

const SHEATH_FS = `
uniform vec3 uCol;
uniform float uCut;
uniform float uFade;
uniform sampler2D uVolt;
varying vec3 vN;
varying vec3 vW;
varying vec3 vC;
varying float vU;
void main() {
  vec3 toCam = normalize(cameraPosition - vC);
  vec3 rad = normalize(vW - vC);
  float side = dot(rad, toCam);
  if (side > mix(1.5, -0.05, uCut)) discard;
  if (!gl_FrontFacing && uCut < 0.02) discard;
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  vec3 vd = normalize(cameraPosition - vW);
  float lam = max(dot(n, normalize(vec3(-0.4, 0.8, 0.6))), 0.0);
  float fr = pow(1.0 - abs(dot(n, vd)), 1.6);
  vec3 H = normalize(normalize(vec3(-0.4, 0.8, 0.6)) + vd);
  float sp = pow(max(dot(n, H), 0.0), 30.0);
  // faint lines where the wraps lie
  float wrap = 0.94 + 0.06 * sin(vU * 9000.0);
  vec3 col = uCol * (0.62 + 0.42 * lam) * wrap + fr * vec3(0.30, 0.28, 0.24) + sp * 0.25;
  float a = 0.9;
  if (!gl_FrontFacing) {
    // the inside face of a cut sheath shows its wraps
    float r = length(vW - vC);
    col = uCol * (0.55 + 0.25 * sin(r * 140.0));
    a = 0.85;
  }
  gl_FragColor = vec4(col, a * uFade);
}`;

const POINTS_VS = `
attribute float size;
attribute vec3 tint;
attribute float alpha;
uniform float uScale;
uniform float uWorld;
varying vec3 vTint;
varying float vA;
void main() {
  vTint = tint; vA = alpha;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float px = size * uWorld * uScale / max(0.02, -mv.z);
  vA *= clamp(px / 2.0, 0.25, 1.0);
  gl_PointSize = max(2.0, px);
  gl_Position = projectionMatrix * mv;
}`;
const POINTS_FS = `
varying vec3 vTint;
varying float vA;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d);
  if (r > 0.5) discard;
  float core = smoothstep(0.5, 0.0, r);
  float a = vA * (core * core * 0.9 + 0.1 * smoothstep(0.5, 0.35, r));
  gl_FragColor = vec4(vTint * (0.6 + 0.8 * core) * a, a);
}`;

const SOLID_VS = `
attribute vec3 iColor;
attribute float iGlow;
varying vec3 vN; varying vec3 vW; varying vec3 vCol; varying float vG;
void main() {
  vCol = iColor; vG = iGlow;
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const SOLID_FS = `
uniform float uFade;
varying vec3 vN; varying vec3 vW; varying vec3 vCol; varying float vG;
void main() {
  vec3 n = normalize(vN);
  vec3 vd = normalize(cameraPosition - vW);
  float lam = max(dot(n, normalize(vec3(-0.4, 0.8, 0.6))), 0.0);
  float rim = pow(1.0 - max(dot(n, vd), 0.0), 2.0);
  vec3 col = vCol * (0.35 + 0.55 * lam + 0.4 * rim) + vCol * vG * 1.2;
  gl_FragColor = vec4(col, uFade);
}`;

const TARGET_FS = `
uniform vec3 uCol;
uniform float uHit;
uniform vec3 uHitCol;
varying vec3 vN; varying vec3 vW;
void main() {
  vec3 n = normalize(vN);
  vec3 vd = normalize(cameraPosition - vW);
  float lam = max(dot(n, normalize(vec3(-0.4, 0.8, 0.6))), 0.0);
  float rim = pow(1.0 - max(dot(n, vd), 0.0), 2.2);
  vec3 col = uCol * (0.45 + 0.55 * lam) + rim * vec3(0.22, 0.17, 0.16) + uHitCol * uHit * 0.35 * rim;
  gl_FragColor = vec4(col, 1.0);
}`;

// ---------- build ----------
export function buildNeuron(THREE, sim, opts = {}) {
  const morph = sim.morph;
  const lay = layoutNeuron(THREE, morph);
  const root = new THREE.Group();
  const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  const col3 = (a) => new THREE.Color(a[0], a[1], a[2]);
  const detail = opts.detail || 1;

  // ---- voltage texture layout ----
  const texels = [];
  const branchTex = lay.branches.map((b) => {
    const n = Math.max(8, Math.ceil(b.L * 22));
    const start = texels.length;
    for (let j = 0; j < n; j++) {
      const s = (j / (n - 1)) * b.L;
      // which two compartments this point sits between
      let k = 0;
      while (k < b.chainS.length - 2 && s > b.chainS[k + 1]) k++;
      const s0 = b.chainS[k], s1 = b.chainS[k + 1];
      const w = s1 > s0 ? Math.max(0, Math.min(1, (s - s0) / (s1 - s0))) : 0;
      texels.push([b.chain[k], b.chain[k + 1], w]);
    }
    return { start, n };
  });
  const somaTex = texels.length;
  for (let j = 0; j < 4; j++) texels.push([morph.soma, morph.soma, 0]);
  const boutonTex = lay.boutons.map((bt) => { const s = texels.length; texels.push([bt.comp, bt.comp, 0], [bt.comp, bt.comp, 0]); return s; });
  const TW = texels.length;
  const texData = new Uint8Array(TW * 4);
  const voltTex = new THREE.DataTexture(texData, TW, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  voltTex.magFilter = THREE.LinearFilter; voltTex.minFilter = THREE.LinearFilter;
  voltTex.generateMipmaps = false; voltTex.needsUpdate = true;
  const uOf = (bi, t) => { const bt = branchTex[bi]; return (bt.start + t * (bt.n - 1) + 0.5) / TW; };
  const uAt = (start, n = 1) => (start + n / 2) / TW;

  // ---- materials ----
  const common = {
    uVolt: { value: voltTex },
    uBase: { value: v3(INK.membrane) }, uBaseLit: { value: v3(INK.membraneLit) },
    uEpsp: { value: v3(INK.epsp) }, uSpike: { value: v3(INK.spike) }, uUnder: { value: v3(INK.under) }, uNa: { value: v3(INK.na) },
    uExplode: { value: 0 }, uHalo: { value: 0 }, uAlpha: { value: 1 }, uGlow: { value: 1 },
  };
  const memMat = new THREE.ShaderMaterial({ uniforms: common, vertexShader: MEMBRANE_VS, fragmentShader: MEMBRANE_FS });
  const haloUniforms = { ...common, uHalo: { value: 0.16 } };
  const haloMat = new THREE.ShaderMaterial({ uniforms: haloUniforms, vertexShader: MEMBRANE_VS, fragmentShader: HALO_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const boutonUniforms = { ...common, uAlpha: { value: 1 }, uCut: { value: 0 } };
  const boutonMat = new THREE.ShaderMaterial({ uniforms: boutonUniforms, vertexShader: MEMBRANE_VS, fragmentShader: MEMBRANE_FS, defines: { CUT: '' }, side: THREE.DoubleSide });
  const sheathUniforms = { ...common, uCol: { value: v3(INK.myelin) }, uCut: { value: 0 }, uFade: { value: 1 } };
  const sheathMat = new THREE.ShaderMaterial({ uniforms: sheathUniforms, vertexShader: MEMBRANE_VS, fragmentShader: SHEATH_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide });

  // ---- membrane: branches, soma ----
  const geos = [];
  lay.branches.forEach((b, bi) => {
    const samples = Math.max(12, Math.ceil(b.L * (b.kind === 'axon' ? 40 : 14) * detail));
    const radial = b.kind === 'dend' ? 12 : 16;
    let rad = b.radius;
    if (b.kind === 'axon') {
      // a slight pinch at each node
      const nodeS = b.comps.map((c, k) => [morph.comps[c].kind === 'node', b.centres[k], b.lens[k]]).filter((x) => x[0]);
      rad = (t) => {
        const s = t * b.L;
        let r = 0.2;
        for (const [, c, l] of nodeS) { const d = Math.abs(s - c) / (l * 0.9); if (d < 1) r = Math.min(r, 0.2 - 0.045 * (1 - d * d)); }
        return r;
      };
    }
    const g = tube(THREE, b.curve, samples, radial, rad, (t) => ({ vu: uOf(bi, t), seg: 0 }), { capEnd: b.kind === 'dend' && b.order === 2 });
    geos.push(g);
  });
  // fine twigs at the dendrite tips: drawn for the look, they share the voltage of the tip they grow from
  const rt = seeded(77);
  lay.branches.forEach((b, bi) => {
    if (b.kind !== 'dend' || b.order !== 2) return;
    const tipU = uOf(bi, 0.98);
    for (let q = 0; q < 3; q++) {
      const t0 = 0.45 + q * 0.22 + rt() * 0.08;
      const P = b.curve.getPointAt(Math.min(0.97, t0)), T = b.curve.getTangentAt(Math.min(0.97, t0));
      const sgn = q % 2 ? 1 : -1;
      const d = T.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), sgn * (0.6 + rt() * 0.4)).add(new THREE.Vector3(0, 0, (rt() - 0.5) * 0.8)).normalize();
      const L = 0.9 + rt() * 0.9;
      const p1 = P.clone().addScaledVector(d, L * 0.5).add(new THREE.Vector3((rt() - 0.5) * 0.3, (rt() - 0.5) * 0.3, 0));
      const p2 = p1.clone().addScaledVector(d.applyAxisAngle(new THREE.Vector3(0, 0, 1), sgn * 0.3), L * 0.5);
      const c = new THREE.CatmullRomCurve3([P, p1, p2]);
      const r0 = b.radius(t0) * 0.55;
      const u = uOf(bi, t0) * 0.5 + tipU * 0.5;
      geos.push(tube(THREE, c, 10, 8, (t) => r0 * (1 - 0.7 * t) + 0.012, () => ({ vu: u, seg: 0 }), { capEnd: true }));
    }
  });
  // soma: a pear-shaped body, a little lumpy
  const somaG = sphere(THREE, lay.soma, lay.somaR, 5, { vu: uAt(somaTex, 4), seg: 0 }, (x, y, z) => {
    const r = Math.hypot(x, y, z) || 1;
    const nx = x / r, ny = y / r, nz = z / r;
    const lump = 1 + 0.06 * Math.sin(nx * 5.1 + ny * 3.3) * Math.cos(nz * 4.2 - ny * 2.1);
    const stretch = 1 + 0.18 * Math.max(0, nx * 0.9 - ny * 0.4);
    return [x * lump * stretch, y * lump * 0.94, z * lump * 0.9];
  });
  geos.push(somaG);
  const memGeo = merge(THREE, geos);
  const membrane = new THREE.Mesh(memGeo, memMat);
  root.add(membrane);
  const halo = new THREE.Mesh(memGeo, haloMat);
  halo.renderOrder = 5;
  root.add(halo);

  // boutons, with their own material so they can turn see-through
  const bGeos = lay.boutons.map((bt, k) => sphere(THREE, bt.centre, 0.42, 4, { vu: uAt(boutonTex[k], 2), seg: 0 }, (x, y, z) => [x, y, z]));
  const boutonGeo = merge(THREE, bGeos);
  const boutonMesh = new THREE.Mesh(boutonGeo, boutonMat);
  boutonMesh.renderOrder = 3;
  root.add(boutonMesh);
  const boutonHalo = new THREE.Mesh(boutonGeo, haloMat);
  boutonHalo.renderOrder = 6;
  root.add(boutonHalo);

  // ---- myelin sheaths: one per internode ----
  const ax = lay.axon;
  const sheaths = [];
  const sheathGeos = morph.internodes.map((segs, n) => {
    const first = lay.compInfo[segs[0]], last = lay.compInfo[segs[segs.length - 1]];
    const s0 = first.s - first.len / 2 + 0.02, s1 = last.s + last.len / 2 - 0.02;
    const t0 = s0 / ax.L, t1 = s1 / ax.L;
    const sub = { getPointAt: (t) => ax.curve.getPointAt(t0 + (t1 - t0) * t), getTangentAt: (t) => ax.curve.getTangentAt(t0 + (t1 - t0) * t) };
    sub.computeFrenetFrames = (segs2, closed) => THREE.Curve.prototype.computeFrenetFrames.call(sub, segs2, closed);
    const g = tube(THREE, sub, Math.ceil(60 * detail), 28, (t) => {
      const e = Math.min(t, 1 - t) / 0.07;
      const cap = e >= 1 ? 1 : Math.sqrt(Math.max(0, 1 - (1 - e) * (1 - e)));
      return 0.215 + 0.36 * cap * (1 + 0.025 * Math.sin(t * 40 + n));
    }, (t) => ({ vu: uOf(lay.branches.indexOf(ax), (s0 + (s1 - s0) * t) / ax.L), seg: n + 1 }));
    sheaths.push({ n, mid: sub.getPointAt(0.5), t0, t1 });
    return g;
  });
  const sheathGeo = merge(THREE, sheathGeos);
  const sheathMesh = new THREE.Mesh(sheathGeo, sheathMat);
  sheathMesh.renderOrder = 4;
  root.add(sheathMesh);

  // ---- the next cell, which the boutons talk to ----
  const tgtCurve = new THREE.CatmullRomCurve3([
    lay.target.clone().addScaledVector(lay.targetAxis, -6), lay.target.clone().addScaledVector(lay.targetAxis, -2).add(new THREE.Vector3(0.3, 0, 0)),
    lay.target.clone(), lay.target.clone().addScaledVector(lay.targetAxis, 2.5).add(new THREE.Vector3(-0.2, 0, 0.3)), lay.target.clone().addScaledVector(lay.targetAxis, 6),
  ]);
  const tgtGeo = tube(THREE, tgtCurve, 80, 40, (t) => lay.targetR * (1 - 0.25 * Math.abs(t - 0.5) * 2) * (1 + 0.03 * Math.sin(t * 30)), () => ({}));
  const tgtUniforms = { uCol: { value: v3(INK.target) }, uHit: { value: 0 }, uHitCol: { value: v3(INK.nt) } };
  const tgtMat = new THREE.ShaderMaterial({
    uniforms: tgtUniforms,
    vertexShader: `varying vec3 vN; varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: TARGET_FS,
  });
  const targetMesh = new THREE.Mesh(tgtGeo, tgtMat);
  root.add(targetMesh);

  // ---- input synapses on the dendrites: small knobs that flash ----
  const synList = morph.synapses.map((sy) => {
    const ci = lay.compInfo[sy.comp];
    const b = lay.branches[ci.branch];
    const t = Math.min(0.98, ci.s / b.L);
    const P = b.curve.getPointAt(t), T = b.curve.getTangentAt(t);
    const side = new THREE.Vector3(0, 0, 1).cross(T).normalize();
    if (side.lengthSq() < 0.5) side.set(0, 1, 0);
    const r = b.radius(t);
    const pos = P.clone().addScaledVector(side, r + 0.16).add(new THREE.Vector3(0, 0, 0.05));
    return { comp: sy.comp, pos, flash: 0, surf: P.clone().addScaledVector(side, r) };
  });
  const knobGeo = new THREE.SphereGeometry(0.12, 14, 10);
  const knobMat = new THREE.ShaderMaterial({ uniforms: { uFade: { value: 1 } }, vertexShader: SOLID_VS, fragmentShader: SOLID_FS, transparent: true });
  const knobs = new THREE.InstancedMesh(knobGeo, knobMat, synList.length);
  const knobCol = new Float32Array(synList.length * 3), knobGlow = new Float32Array(synList.length);
  const m4 = new THREE.Matrix4();
  synList.forEach((s, i) => { m4.makeTranslation(s.pos.x, s.pos.y, s.pos.z); knobs.setMatrixAt(i, m4); knobCol.set([0.42, 0.62, 0.7], i * 3); });
  knobs.geometry.setAttribute('iColor', new THREE.InstancedBufferAttribute(knobCol, 3));
  knobs.geometry.setAttribute('iGlow', new THREE.InstancedBufferAttribute(knobGlow, 1));
  root.add(knobs);

  // ---- ion channels at one node (the one the close-up looks at) ----
  const chanNode = morph.nodes[4];
  const cn = lay.compInfo[chanNode];
  const ctN = cn.s / ax.L;
  const cP = ax.curve.getPointAt(ctN), cT = ax.curve.getTangentAt(ctN);
  const cFr = (() => { const up = Math.abs(cT.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0); const N = up.clone().cross(cT).normalize(); const Bn = cT.clone().cross(N).normalize(); return { N, Bn }; })();
  const chans = [];
  const rndc = seeded(5);
  const nNa = 20, nK = 13;
  for (let i = 0; i < nNa + nK; i++) {
    const type = i < nNa ? 0 : 1;
    const th = (i * 2.399963) % TAU + rndc() * 0.2;
    const along = (rndc() - 0.5) * cn.len * 0.85;
    const n = cFr.N.clone().multiplyScalar(Math.cos(th)).addScaledVector(cFr.Bn, Math.sin(th));
    const base = cP.clone().addScaledVector(cT, along).addScaledVector(n, 0.158);
    chans.push({ type, n, base, open: 0, target: 0, dwell: 0, r: rndc() });
  }
  const chanGeo = (() => {
    const parts = [];
    for (let q = 0; q < 4; q++) {
      const a = (q / 4) * TAU + Math.PI / 4;
      const c = new THREE.CylinderGeometry(0.0052, 0.0062, 0.034, 10, 1);
      c.translate(Math.cos(a) * 0.0068, 0.004, Math.sin(a) * 0.0068);
      parts.push(c.index ? c.toNonIndexed() : c);
    }
    const g = new THREE.BufferGeometry();
    const pos = [], nor = [];
    for (const c of parts) { pos.push(...c.attributes.position.array); nor.push(...c.attributes.normal.array); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    return g;
  })();
  const chanMat = new THREE.ShaderMaterial({ uniforms: { uFade: { value: 0 } }, vertexShader: SOLID_VS, fragmentShader: SOLID_FS, transparent: true });
  const chanMesh = new THREE.InstancedMesh(chanGeo, chanMat, chans.length * 2);
  const chanCol = new Float32Array(chans.length * 2 * 3), chanGlow = new Float32Array(chans.length * 2);
  chanMesh.geometry.setAttribute('iColor', new THREE.InstancedBufferAttribute(chanCol, 3));
  chanMesh.geometry.setAttribute('iGlow', new THREE.InstancedBufferAttribute(chanGlow, 1));
  chanMesh.renderOrder = 7;
  root.add(chanMesh);
  let blockedNa = false;
  const qtmp = new THREE.Quaternion(), yUp = new THREE.Vector3(0, 1, 0), stmp = new THREE.Vector3(1, 1, 1), ptmp = new THREE.Vector3();
  function placeChannels() {
    chans.forEach((c, i) => {
      qtmp.setFromUnitVectors(yUp, c.n);
      for (let h = 0; h < 2; h++) {
        // the four subunits splay apart as the pore opens; the second instance is hidden
        const sc = h ? 0.0001 : 0.8;
        ptmp.copy(c.base);
        stmp.set(sc * (1 + 0.55 * c.open), sc, sc * (1 + 0.55 * c.open));
        m4.compose(ptmp, qtmp, stmp);
        chanMesh.setMatrixAt(i * 2 + h, m4);
        const colr = c.type === 0 ? (blockedNa ? [0.35, 0.35, 0.38] : INK.na) : INK.k;
        const dim = 0.62 + 0.38 * c.open;
        chanCol.set([colr[0] * dim, colr[1] * dim, colr[2] * dim], (i * 2 + h) * 3);
        chanGlow[i * 2 + h] = c.open * 0.6;
      }
    });
    chanMesh.instanceMatrix.needsUpdate = true;
    chanMesh.geometry.attributes.iColor.needsUpdate = true;
    chanMesh.geometry.attributes.iGlow.needsUpdate = true;
  }
  placeChannels();

  // ---- vesicles in each bouton ----
  const vesicles = [];
  const rndv = seeded(9);
  lay.boutons.forEach((bt, k) => {
    for (let i = 0; i < 34; i++) {
      const home = randomInBall(rndv, 0.3).add(bt.centre).addScaledVector(bt.normal, -0.04);
      vesicles.push({ k, home, pos: home.clone(), state: 'rest', t: 0, scale: 1 });
    }
  });
  const vesGeo = new THREE.SphereGeometry(0.036, 14, 10);
  const vesMat = new THREE.ShaderMaterial({ uniforms: { uFade: { value: 0.0 } }, vertexShader: SOLID_VS, fragmentShader: SOLID_FS, transparent: true });
  const vesMesh = new THREE.InstancedMesh(vesGeo, vesMat, vesicles.length);
  const vesCol = new Float32Array(vesicles.length * 3), vesGlow = new Float32Array(vesicles.length);
  vesicles.forEach((v, i) => vesCol.set(INK.nt.map((c) => c * 0.8), i * 3));
  vesMesh.geometry.setAttribute('iColor', new THREE.InstancedBufferAttribute(vesCol, 3));
  vesMesh.geometry.setAttribute('iGlow', new THREE.InstancedBufferAttribute(vesGlow, 1));
  vesMesh.renderOrder = 2;
  root.add(vesMesh);

  // receptors on the next cell, opposite each bouton
  const recs = [];
  lay.boutons.forEach((bt, k) => {
    const c = bt.centre.clone().addScaledVector(bt.normal, 0.42 + 0.1);
    for (let i = 0; i < 9; i++) {
      const off = new THREE.Vector3((rndv() - 0.5), (rndv() - 0.5), (rndv() - 0.5)).multiplyScalar(0.42);
      off.addScaledVector(bt.normal, -off.dot(bt.normal));
      recs.push({ k, pos: c.clone().add(off), n: bt.normal.clone(), hit: 0 });
    }
  });
  const recGeo = new THREE.CylinderGeometry(0.02, 0.026, 0.06, 8);
  const recMat = new THREE.ShaderMaterial({ uniforms: { uFade: { value: 0 } }, vertexShader: SOLID_VS, fragmentShader: SOLID_FS, transparent: true });
  const recMesh = new THREE.InstancedMesh(recGeo, recMat, recs.length);
  const recCol = new Float32Array(recs.length * 3), recGlow = new Float32Array(recs.length);
  recs.forEach((r, i) => { qtmp.setFromUnitVectors(yUp, r.n); m4.compose(r.pos, qtmp, stmp.set(1, 1, 1)); recMesh.setMatrixAt(i, m4); recCol.set([0.55, 0.42, 0.45], i * 3); });
  recMesh.geometry.setAttribute('iColor', new THREE.InstancedBufferAttribute(recCol, 3));
  recMesh.geometry.setAttribute('iGlow', new THREE.InstancedBufferAttribute(recGlow, 1));
  root.add(recMesh);

  // ---- particles: Na+ in, K+ out, neurotransmitter across the cleft ----
  const MAXP = opts.particles || 2600;
  const pPos = new Float32Array(MAXP * 3), pTint = new Float32Array(MAXP * 3), pSize = new Float32Array(MAXP), pAlpha = new Float32Array(MAXP);
  const parts = Array.from({ length: MAXP }, () => ({ live: false }));
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('tint', new THREE.BufferAttribute(pTint, 3));
  pGeo.setAttribute('size', new THREE.BufferAttribute(pSize, 1));
  pGeo.setAttribute('alpha', new THREE.BufferAttribute(pAlpha, 1));
  const pUniforms = { uScale: { value: 1000 }, uWorld: { value: 0.2 } };
  const pMat = new THREE.ShaderMaterial({ uniforms: pUniforms, vertexShader: POINTS_VS, fragmentShader: POINTS_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  points.renderOrder = 8;
  root.add(points);
  let pNext = 0;
  function spawn(p) {
    for (let k = 0; k < MAXP; k++) {
      const i = (pNext + k) % MAXP;
      if (!parts[i].live) { pNext = i + 1; parts[i] = { live: true, age: 0, ...p }; return parts[i]; }
    }
    return null;
  }

  // ion sources: where the membrane has channels
  const sources = [];
  function addSource(comp, P, T, r, w) { sources.push({ comp, P, T, r, w, accNa: 0, accK: 0 }); }
  morph.ais.forEach((c) => { const ci = lay.compInfo[c], b = lay.branches[ci.branch], t = ci.s / b.L; addSource(c, b.curve.getPointAt(t), b.curve.getTangentAt(t), b.radius(t), 1); });
  morph.nodes.forEach((c) => { const ci = lay.compInfo[c], t = ci.s / ax.L; addSource(c, ax.curve.getPointAt(t), ax.curve.getTangentAt(t), 0.16, 1); });
  const interSources = [];
  morph.internodes.forEach((segs) => segs.forEach((c) => { const ci = lay.compInfo[c], t = ci.s / ax.L; interSources.push({ comp: c, P: ax.curve.getPointAt(t), T: ax.curve.getTangentAt(t), r: 0.2, w: 0.5, accNa: 0, accK: 0 }); }));
  addSource(morph.soma, lay.soma.clone(), new THREE.Vector3(1, 0, 0), lay.somaR, 2.5);
  morph.pre.forEach((c) => { const ci = lay.compInfo[c], b = lay.branches[ci.branch], t = ci.s / b.L; addSource(c, b.curve.getPointAt(t), b.curve.getTangentAt(t), 0.18, 0.6); });

  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
  function ringPoint(src, out, rnd = Math.random) {
    const T = src.T;
    const up = Math.abs(T.y) < 0.9 ? tmpA.set(0, 1, 0) : tmpA.set(1, 0, 0);
    const N = tmpB.copy(up).cross(T).normalize();
    const Bn = up.copy(T).cross(N).normalize();
    const th = rnd() * TAU;
    const dir = N.clone().multiplyScalar(Math.cos(th)).addScaledVector(Bn, Math.sin(th));
    if (src.comp === morph.soma) dir.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
    const along = (rnd() - 0.5) * (src.comp === morph.soma ? 0 : 0.12);
    out.base = src.P.clone().addScaledVector(T, along);
    out.dir = dir;
    return out;
  }

  // ---- anchors for callouts ----
  const anchorDefs = {
    soma: () => ({ en: 'Cell body', note: 'soma, adds up every input', world: lay.soma.clone().add(new THREE.Vector3(0.3, lay.somaR * 0.9, 0.4)) }),
    dendrite: () => { const b = lay.branches[3]; return { en: 'Dendrite', note: 'receives the inputs', world: b.curve.getPointAt(0.7) }; },
    input: () => ({ en: 'Synapse in', note: 'excitatory input arrives', world: synList[4].pos.clone() }),
    hillock: () => { const b = lay.branches.find((x) => x.kind === 'ais'); return { en: 'Axon initial segment', note: 'where the spike starts', world: b.curve.getPointAt(0.75) }; },
    myelin: (e) => ({ en: 'Myelin sheath', note: 'insulates the axon', world: sheaths[2].mid.clone().add(new THREE.Vector3(0, 0.55 + 1.55 * e, -1.2 * e)) }),
    node: () => { const c = lay.compInfo[morph.nodes[5]]; return { en: 'Node of Ranvier', note: 'a 1 micron gap packed with Na+ channels', world: ax.curve.getPointAt(c.s / ax.L) }; },
    terminal: () => ({ en: 'Axon terminal', note: 'releases neurotransmitter', world: lay.boutons[0].centre.clone() }),
    next: () => ({ en: 'Next cell', note: 'receives the message', world: lay.target.clone().addScaledVector(lay.targetAxis, 3.2) }),
    // channels close-up
    nachan: () => { const c = chans.find((x) => x.type === 0 && x.n.dot(new THREE.Vector3(0, 0.3, 1).normalize()) > 0.6) || chans[0]; return { en: 'Na+ channel', note: 'opens first, lets sodium in', world: c.base.clone() }; },
    kchan: () => { const c = chans.find((x) => x.type === 1 && x.n.dot(new THREE.Vector3(0.2, -0.4, 1).normalize()) > 0.6) || chans[40]; return { en: 'K+ channel', note: 'opens later, lets potassium out', world: c.base.clone() }; },
    paranode: () => { const c = lay.compInfo[morph.internodes[5][0]]; return { en: 'Myelin', note: 'wraps of membrane, cut open', world: ax.curve.getPointAt((c.s + 0.05) / ax.L).add(new THREE.Vector3(0, 0.45, 0)) }; },
    bareaxon: () => { const c = lay.compInfo[morph.internodes[3][2]]; return { en: 'Axon', note: '', world: ax.curve.getPointAt((c.s - 0.4) / ax.L) }; },
    // synapse close-up
    vesicle: () => ({ en: 'Synaptic vesicle', note: 'a packet of neurotransmitter', world: lay.boutons[1].centre.clone().addScaledVector(lay.boutons[1].normal, -0.2) }),
    cleft: () => ({ en: 'Synaptic cleft', note: 'about 20 nm wide', world: lay.boutons[1].centre.clone().addScaledVector(lay.boutons[1].normal, 0.5) }),
    receptor: () => ({ en: 'Receptors', note: 'on the next cell', world: recs[12].pos.clone() }),
    bouton: () => ({ en: 'Bouton', note: 'end of the axon', world: lay.boutons[1].centre.clone().add(new THREE.Vector3(0, 0.38, 0)) }),
    // unwrapped
    schwann: (e) => ({ en: 'Myelin wrap', note: 'one glial cell per stretch', world: sheaths[3].mid.clone().add(new THREE.Vector3(0, 0.55 + 2.25 * e, 1.2 * e)) }),
    nodebare: () => { const c = lay.compInfo[morph.nodes[6]]; return { en: 'Node of Ranvier', note: 'bare membrane between wraps', world: ax.curve.getPointAt(c.s / ax.L) }; },
  };

  // ---- per-frame update ----
  const events = [];
  const relQueue = [];
  function onEvent(e) {
    if (e.type === 'syn') { const s = synList.find((x) => x.comp === e.comp); if (s) s.flash = 1; }
    if (e.type === 'release') relQueue.push({ k: e.k, count: e.count, wait: 0.12 });
  }
  let synHit = 0;
  let myelinVis = 1;
  const vNorm = (v) => Math.max(0, Math.min(255, Math.round(((v + 100) / 160) * 255)));

  function update(sim, mix, wallDt) {
    // voltage texture
    const V = sim.V, iNa = sim.iNa, iK = sim.iK;
    for (let j = 0; j < TW; j++) {
      const [a, b, w] = texels[j];
      const v = V[a] + (V[b] - V[a]) * w;
      const na = -(iNa[a] + (iNa[b] - iNa[a]) * w);
      const k = iK[a] + (iK[b] - iK[a]) * w;
      texData[j * 4] = vNorm(v);
      texData[j * 4 + 1] = Math.max(0, Math.min(255, Math.round((Math.log10(1 + Math.max(0, na)) / 4.2) * 255)));
      texData[j * 4 + 2] = Math.max(0, Math.min(255, Math.round((Math.log10(1 + Math.max(0, k)) / 4.2) * 255)));
      texData[j * 4 + 3] = 255;
    }
    voltTex.needsUpdate = true;

    // view-driven looks
    common.uExplode.value = mix.explode;
    sheathUniforms.uCut.value = mix.cut;
    myelinVis += ((sim.state.myelin ? 1 : 0) - myelinVis) * (1 - Math.exp(-wallDt * 3));
    sheathUniforms.uFade.value = (1 - 0.15 * mix.explode) * myelinVis;
    sheathMesh.visible = myelinVis > 0.01;
    boutonUniforms.uCut.value = mix.syn;
    vesMat.uniforms.uFade.value = mix.syn;
    recMat.uniforms.uFade.value = Math.max(mix.syn, 0.0);
    recMesh.visible = mix.syn > 0.01;
    vesMesh.visible = mix.syn > 0.01;
    chanMat.uniforms.uFade.value = mix.close;
    chanMesh.visible = mix.close > 0.01;
    knobMat.uniforms.uFade.value = 1 - mix.close;
    // sprite size in world units: specks on the whole cell, ions to scale near a channel
    pUniforms.uWorld.value = (0.22 * (1 - mix.close) * (1 - mix.syn) + 0.022 * mix.close + 0.05 * mix.syn) * (opts.pointScale || 1);
    haloUniforms.uHalo.value = 0.16 * (1 - 0.8 * mix.close);
    common.uGlow.value = 1 - 0.55 * mix.close - 0.3 * mix.syn;

    // input knobs
    synList.forEach((s, i) => { s.flash *= Math.exp(-wallDt * 2.2); knobGlow[i] = s.flash * 1.4; knobCol.set([0.42 + 0.5 * s.flash, 0.62 + 0.3 * s.flash, 0.7 + 0.25 * s.flash], i * 3); });
    knobs.geometry.attributes.iGlow.needsUpdate = true;
    knobs.geometry.attributes.iColor.needsUpdate = true;

    // channels at the watched node: open and shut at random, as often as the gates say
    const ci = chanNode;
    const tox = sim.state.toxin;
    const pNa = tox === 'ttx' ? 0 : Math.min(1, 2.2 * sim.m[ci] ** 3 * sim.h[ci]);
    const pK = Math.min(1, 1.9 * sim.n[ci] ** 4) * (tox === 'tea' ? 0.2 : 1);
    blockedNa = tox === 'ttx';
    for (const c of chans) {
      c.dwell -= wallDt;
      if (c.dwell <= 0) {
        const p = c.type === 0 ? pNa : pK;
        c.target = Math.random() < p ? 1 : 0;
        c.dwell = 0.08 + Math.random() * 0.18;
      }
      c.open += (c.target - c.open) * (1 - Math.exp(-wallDt * 18));
    }
    if (mix.close > 0.01) placeChannels();

    // ions
    const close = mix.close;
    const list = sim.state.myelin ? sources : sources.concat(interSources);
    for (const src of list) {
      const na = Math.max(0, -iNa[src.comp]), k = Math.max(0, iK[src.comp]);
      const near = src.comp === chanNode ? 1 + 6 * close : 1 - 0.9 * close;
      src.accNa += wallDt * src.w * near * Math.min(60, Math.log10(1 + na) * 9 - 18);
      src.accK += wallDt * src.w * near * Math.min(50, Math.log10(1 + k) * 9 - 18);
      if (src.accNa < 0) src.accNa = 0;
      if (src.accK < 0) src.accK = 0;
      while (src.accNa >= 1) {
        src.accNa -= 1;
        let o;
        if (src.comp === chanNode && close > 0.2) {
          const open = chans.filter((c) => c.type === 0 && c.open > 0.5);
          if (!open.length) continue;
          const c = open[(Math.random() * open.length) | 0];
          o = { base: c.base.clone().addScaledVector(c.n, -0.02), dir: c.n.clone() };
        } else o = ringPoint(src, {});
        const r = src.comp === morph.soma ? lay.somaR : src.r;
        const from = src.comp === chanNode && close > 0.2 ? 0.16 : r * 1.4 + 0.15;
        spawn({ kind: 'na', base: o.base, dir: o.dir, r0: from, r1: -0.04, life: 0.55 + Math.random() * 0.25, size: 0.5 });
      }
      while (src.accK >= 1) {
        src.accK -= 1;
        let o;
        if (src.comp === chanNode && close > 0.2) {
          const open = chans.filter((c) => c.type === 1 && c.open > 0.5);
          if (!open.length) continue;
          const c = open[(Math.random() * open.length) | 0];
          o = { base: c.base.clone().addScaledVector(c.n, -0.02), dir: c.n.clone() };
        } else o = ringPoint(src, {});
        const r = src.comp === morph.soma ? lay.somaR : src.r;
        const to = src.comp === chanNode && close > 0.2 ? 0.2 : r * 1.5 + 0.2;
        spawn({ kind: 'k', base: o.base, dir: o.dir, r0: src.comp === chanNode && close > 0.2 ? -0.02 : r * 0.8, r1: to, life: 0.7 + Math.random() * 0.3, size: 0.55 });
      }
    }

    // vesicle release: dock, fuse, spill neurotransmitter
    for (let q = relQueue.length - 1; q >= 0; q--) {
      const r = relQueue[q];
      r.wait -= wallDt;
      if (r.wait > 0) continue;
      relQueue.splice(q, 1);
      const bt = lay.boutons[r.k];
      const ready = vesicles.filter((v) => v.k === r.k && v.state === 'rest').sort((a, b) => b.home.dot(bt.normal) - a.home.dot(bt.normal));
      for (let i = 0; i < Math.min(r.count, ready.length); i++) {
        const v = ready[i];
        v.state = 'dock'; v.t = 0; v.delay = i * 0.06;
        const off = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.36);
        off.addScaledVector(bt.normal, -off.dot(bt.normal));
        v.dock = bt.centre.clone().addScaledVector(bt.normal, 0.34).add(off);
      }
    }
    vesicles.forEach((v, i) => {
      if (v.state === 'dock') {
        v.t += wallDt;
        const k = Math.max(0, Math.min(1, (v.t - (v.delay || 0)) / 0.22));
        v.pos.copy(v.home).lerp(v.dock, k * k * (3 - 2 * k));
        if (k >= 1) { v.state = 'fuse'; v.t = 0; }
      } else if (v.state === 'fuse') {
        v.t += wallDt;
        v.scale = Math.max(0, 1 - v.t / 0.16);
        if (v.t > 0.02 && !v.spilled) {
          v.spilled = true;
          const bt = lay.boutons[v.k];
          for (let j = 0; j < 26; j++) {
            const spread = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.3);
            spread.addScaledVector(bt.normal, -spread.dot(bt.normal));
            spawn({ kind: 'nt', from: v.dock.clone(), to: v.dock.clone().addScaledVector(bt.normal, 0.16).add(spread), life: 0.5 + Math.random() * 0.35, size: 0.3, k: v.k });
          }
        }
        if (v.t > 0.16) { v.state = 'gone'; v.t = 0; }
      } else if (v.state === 'gone') {
        v.t += wallDt;
        if (v.t > 2.4) { v.state = 'rest'; v.scale = 0; v.pos.copy(v.home); v.spilled = false; v.grow = 0; }
      } else if (v.state === 'rest' && v.scale < 1) v.scale = Math.min(1, v.scale + wallDt * 2);
      const s = v.state === 'gone' ? 0 : v.scale;
      m4.compose(v.pos, qtmp.identity(), stmp.set(s, s, s));
      vesMesh.setMatrixAt(i, m4);
      vesGlow[i] = v.state === 'dock' || v.state === 'fuse' ? 0.8 : 0.05;
    });
    vesMesh.instanceMatrix.needsUpdate = true;
    vesMesh.geometry.attributes.iGlow.needsUpdate = true;

    // particles
    let hit = 0;
    const naC = INK.na, kC = INK.k, ntC = INK.nt;
    for (let i = 0; i < MAXP; i++) {
      const p = parts[i];
      if (!p.live) { pAlpha[i] = 0; pSize[i] = 0; continue; }
      p.age += wallDt;
      const u = p.age / p.life;
      if (u >= 1) {
        if (p.kind === 'nt') { hit++; const rs = recs.filter((r) => r.k === p.k); if (rs.length) rs[(Math.random() * rs.length) | 0].hit = 1; }
        p.live = false; pAlpha[i] = 0; continue;
      }
      let x, y, z, c;
      if (p.kind === 'nt') {
        const e = 1 - (1 - u) ** 2;
        x = p.from.x + (p.to.x - p.from.x) * e; y = p.from.y + (p.to.y - p.from.y) * e; z = p.from.z + (p.to.z - p.from.z) * e;
        c = ntC;
      } else {
        const e = p.kind === 'na' ? u * u * (3 - 2 * u) : 1 - (1 - u) ** 2;
        const r = p.r0 + (p.r1 - p.r0) * e;
        x = p.base.x + p.dir.x * r; y = p.base.y + p.dir.y * r; z = p.base.z + p.dir.z * r;
        c = p.kind === 'na' ? naC : kC;
      }
      pPos[i * 3] = x; pPos[i * 3 + 1] = y; pPos[i * 3 + 2] = z;
      pTint.set(c, i * 3);
      const fade = Math.min(1, u * 6) * Math.min(1, (1 - u) * 4);
      pAlpha[i] = fade * (p.kind === 'nt' ? 0.95 : 0.85);
      pSize[i] = p.size;
    }
    pGeo.attributes.position.needsUpdate = true;
    pGeo.attributes.tint.needsUpdate = true;
    pGeo.attributes.alpha.needsUpdate = true;
    pGeo.attributes.size.needsUpdate = true;
    pGeo.setDrawRange(0, MAXP);

    recs.forEach((r, i) => { r.hit *= Math.exp(-wallDt * 2.5); recGlow[i] = r.hit; recCol.set([0.55 + 0.45 * r.hit, 0.42 + 0.1 * r.hit, 0.45 + 0.2 * r.hit], i * 3); });
    recMesh.geometry.attributes.iGlow.needsUpdate = true;
    recMesh.geometry.attributes.iColor.needsUpdate = true;
    synHit = synHit * Math.exp(-wallDt * 1.5) + hit * 0.02;
    tgtUniforms.uHit.value = Math.min(1, synHit);
  }

  function anchors(keys, mix = {}) {
    return keys.filter((k) => anchorDefs[k] && (!(k === 'myelin' || k === 'schwann' || k === 'paranode') || myelinVis > 0.5))
      .map((k) => { const a = anchorDefs[k](mix.explode || 0); a.key = k; return a; });
  }

  function setProjection(heightPx, fovDeg) {
    pUniforms.uScale.value = heightPx / (2 * Math.tan((fovDeg * Math.PI) / 360));
  }
  return {
    root, lay, update, anchors, onEvent, chanNode, setProjection,
    focus: {
      cell: new THREE.Vector3(-1.0, 0.6, 0),
      node: (() => { const c = lay.compInfo[morph.nodes[4]]; return ax.curve.getPointAt(c.s / ax.L); })(),
      nodeTangent: cT.clone(),
      axonMid: (() => { const c = lay.compInfo[morph.nodes[4]]; return ax.curve.getPointAt(c.s / ax.L); })(),
      bouton: lay.boutons[1].centre.clone(),
      boutonNormal: lay.boutons[1].normal.clone(),
    },
    stats: { triangles: memGeo.index.count / 3 + sheathGeo.index.count / 3, texels: TW },
  };
}

function randomInBall(rnd, r) {
  for (;;) {
    const x = rnd() * 2 - 1, y = rnd() * 2 - 1, z = rnd() * 2 - 1;
    if (x * x + y * y + z * z <= 1) return { x: x * r, y: y * r, z: z * r, add(v) { return new (v.constructor)(this.x + v.x, this.y + v.y, this.z + v.z); } };
  }
}
