// The line under the controls. Shared by the page and the video.
export const NARRATION = {
  idle: 'Press Fire, or switch the inputs on.',
  resting: 'At rest the inside sits about 70 mV below the outside. Pumps keep Na+ outside and K+ inside.',
  summing: 'Inputs land on the dendrites. Each one nudges the cell body up a few millivolts.',
  rising: 'Past −55 mV at the start of the axon, Na+ channels open and the inside swings to about +40 mV.',
  falling: 'Na+ channels shut and K+ channels open. Potassium leaves and the voltage drops back.',
  undershoot: 'K+ channels close slowly, so the voltage dips below rest for a moment.',
  refractory: 'For a few milliseconds the channels reset and the cell is hard to fire again.',
  ttx: 'TTX blocks the Na+ channels. Inputs still add up, but no spike can start.',
  tea: 'TEA blocks most K+ channels. Each spike lasts longer and the terminal releases more.',
  bare: 'Without myelin the spike has to crawl along every patch of membrane. It arrives about ten times later.',
};

export function narrationKey(sim, state, ph) {
  if (state.toxin === 'ttx') return 'ttx';
  if (state.toxin === 'tea' && ph !== 'resting') return 'tea';
  if (!state.myelin && (ph === 'rising' || ph === 'falling')) return 'bare';
  if (ph === 'resting' && !state.inputs && sim.state.spikes === 0) return 'idle';
  return ph;
}
