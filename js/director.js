// Camera, view blending and callouts. Shared by the page and the video,
// so a view looks the same in both.

export const VIEWS = {
  cell: { cut: 0, close: 0, syn: 0, explode: 0, name: 'Neuron', sub: 'dendrites, cell body, axon, terminal' },
  axon: { cut: 1, close: 0, syn: 0, explode: 0, name: 'Axon', sub: 'the spike jumps node to node' },
  channels: { cut: 1, close: 1, syn: 0, explode: 0, name: 'Ion channels', sub: 'one node of Ranvier, up close' },
  synapse: { cut: 0, close: 0, syn: 1, explode: 0, name: 'Synapse', sub: 'the terminal, cut open' },
  myelin: { cut: 0, close: 0, syn: 0, explode: 1, name: 'Myelin lifted', sub: 'the sheath, pulled off the axon' },
};
export const VIEW_ORDER = ['cell', 'axon', 'channels', 'synapse', 'myelin'];

export const VIEW_LABELS = {
  cell: ['dendrite', 'input', 'soma', 'hillock', 'myelin', 'node', 'terminal', 'next'],
  axon: ['hillock', 'paranode', 'node', 'terminal'],
  channels: ['nachan', 'kchan', 'paranode'],
  synapse: ['bouton', 'vesicle', 'cleft', 'receptor'],
  myelin: ['schwann', 'nodebare', 'soma', 'terminal'],
};

export function createDirector(THREE, neuron, opts = {}) {
  const camera = new THREE.PerspectiveCamera(opts.fov || 30, 1, 0.05, 400);
  const scene = new THREE.Scene();
  scene.add(neuron.root);
  const F = neuron.focus;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  // camera = target + offset direction (yaw, pitch around +z) * dist
  const side = V(-F.nodeTangent.y, F.nodeTangent.x, 0).normalize();
  const bn = F.boutonNormal;
  const CAM = {
    cell: { t: V(-1.6, 1.4, 0), yaw: 0.0, pitch: 0.04, dist: 64 },
    axon: { t: V(1.2, -0.4, 0), yaw: 0.18, pitch: 0.16, dist: 34 },
    channels: { t: F.node.clone(), yaw: 0.15, pitch: 0.12, dist: 1.9 },
    synapse: { t: F.bouton.clone().addScaledVector(bn, 0.3), yaw: 0.16, pitch: 0.22, dist: 2.3 },
    myelin: { t: F.axonMid.clone().add(V(0, 1.2, 0)), yaw: 0.1, pitch: 0.3, dist: 34 },
  };
  void side;
  const mix = { cut: 0, close: 0, syn: 0, explode: 0 };
  const C0 = CAM.cell;
  const cam = { t: C0.t.clone(), yaw: C0.yaw, pitch: C0.pitch, ld: Math.log(C0.dist) };
  let view = 'cell';
  let labelAlpha = 0, sinceChange = 10;
  const drag = { yaw: 0, pitch: 0, zoom: 0 };
  let clock = 0;
  let aspectShift = opts.aspectShift || 0;
  let fit = 1;

  function setView(v) {
    if (!VIEWS[v] || v === view) return;
    view = v; sinceChange = 0;
  }
  function jump(v) {
    view = v; sinceChange = 10;
    const C = CAM[v];
    cam.t.copy(C.t); cam.yaw = C.yaw; cam.pitch = C.pitch; cam.ld = Math.log(C.dist);
    Object.assign(mix, { cut: VIEWS[v].cut, close: VIEWS[v].close, syn: VIEWS[v].syn, explode: VIEWS[v].explode });
  }
  function update(sim, wallDt) {
    clock += wallDt;
    sinceChange += wallDt;
    const T = VIEWS[view];
    const C = CAM[view];
    // the close-ups fade in only once the camera is near
    const ld = Math.log(C.dist * fit * Math.exp(drag.zoom));
    const near = Math.abs(cam.ld - ld) < 0.6 ? 1 : 0;
    const k = 1 - Math.exp(-wallDt * 3.0);
    for (const key of Object.keys(mix)) {
      let target = T[key];
      if ((key === 'close' || key === 'syn') && !near) target = 0;
      if (key === 'explode' && view !== 'myelin') target = 0;
      if (key === 'cut' && mix.explode > 0.1) target = 0;
      mix[key] += (target - mix[key]) * (key === 'close' || key === 'syn' ? k * 1.4 : k);
      if (Math.abs(mix[key] - target) < 1e-3) mix[key] = target;
    }
    const kc = 1 - Math.exp(-wallDt * 2.2);
    cam.t.lerp(C.t, kc);
    cam.yaw += (C.yaw - cam.yaw) * kc;
    cam.pitch += (C.pitch - cam.pitch) * kc;
    cam.ld += (ld - cam.ld) * kc;
    const dist = Math.exp(cam.ld);
    const sway = Math.sin(clock * 2 * Math.PI / 24) * 0.12 * (opts.sway ?? 1);
    const yaw = cam.yaw + sway + drag.yaw;
    const pitch = Math.max(-1.1, Math.min(1.1, cam.pitch + drag.pitch));
    camera.position.set(
      cam.t.x + Math.sin(yaw) * Math.cos(pitch) * dist,
      cam.t.y + Math.sin(pitch) * dist,
      cam.t.z + Math.cos(yaw) * Math.cos(pitch) * dist,
    );
    camera.near = Math.max(0.02, dist * 0.02);
    camera.far = dist * 6 + 60;
    camera.lookAt(cam.t);
    camera.updateProjectionMatrix();
    if (aspectShift) camera.setViewOffset(1000, 1000 / camera.aspect, -aspectShift * 1000, 0, 1000, 1000 / camera.aspect);
    neuron.update(sim, mix, wallDt);
    const settled = sinceChange > 1.1 ? 1 : 0;
    labelAlpha += (settled - labelAlpha) * (1 - Math.exp(-wallDt * (settled ? 4 : 14)));
  }
  function resize(w, h, hpx = h) {
    camera.aspect = w / h;
    const baseFov = opts.fov || 30;
    camera.fov = baseFov;
    neuron.setProjection(hpx, baseFov);
    // the cell is wide: on a tall frame, step back so it still fits
    fit = w / h < 1.4 ? (1.4 / (w / h)) ** 0.8 : 1;
    camera.updateProjectionMatrix();
  }
  const tmp = new THREE.Vector3();
  function labelItems(w, h, keys) {
    const list = neuron.anchors(keys || VIEW_LABELS[view], mix);
    camera.updateMatrixWorld();
    return list.map((it) => {
      tmp.copy(it.world).project(camera);
      return { en: it.en, note: it.note, x: (tmp.x * 0.5 + 0.5) * w, y: (-tmp.y * 0.5 + 0.5) * h, key: it.key, z: tmp.z };
    }).filter((it) => it.z < 1 && it.x > 10 && it.x < w - 10 && it.y > 10 && it.y < h - 10);
  }
  return {
    scene, camera, mix, cam, drag,
    get view() { return view; },
    get labelAlpha() { return labelAlpha; },
    setView, jump, update, resize, labelItems,
    setAspectShift(v) { aspectShift = v; },
    setFit(v) { fit = v; },
  };
}
