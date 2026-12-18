# Neuron

One nerve cell firing, built only from code. Send it inputs, watch them add up in the cell body, see the spike start at the axon and leap from gap to gap along the myelin, then open the terminal and watch it release transmitter onto the next cell.

No 3D models, no textures, no image files, no sound files. The shape, the motion, the drawings and the sound all come from code in this folder, with three.js vendored for WebGL.

**Live:** https://emmyb0yy.github.io/firing-neuron/

Demo videos: [landscape](media/neuron-x-landscape-1920x1080.mp4) and [portrait](media/neuron-ig-portrait-1080x1920.mp4).

## Run it

```
python3 serve.py
```

Then open http://localhost:8000. Any static server works; the page only needs http because it uses ES modules. Nothing to install.

## What you can do

- **Fire once** (F) sends one volley of inputs. **Inputs on / off** (Space) keeps a steady stream arriving.
- **Input strength** (arrow keys) and **input rate** levers. Weak inputs never reach threshold; strong, fast ones make the cell fire again and again.
- **Myelin on / off** (Y). Take the myelin away and the spike crawls down the bare axon about ten times slower.
- **Toxins** (T switches TTX on and off): **TTX** blocks the sodium channels, so no spike can start. **TEA** blocks the potassium channels, so the spike gets wide and the cell can fire twice.
- **Views** (keys 1 to 5):
  1. **Neuron**, the whole cell: dendrites, cell body, axon, terminal and the next cell.
  2. **Axon**, the myelin cut open so you see the spike jump node to node.
  3. **Ion channels**, one node of Ranvier up close, sodium and potassium channels opening and shutting.
  4. **Synapse**, the terminal cut open: vesicles, the cleft, receptors on the next cell.
  5. **Myelin lifted**, the sheath pulled off the axon so the bare nodes show.
- **Slow motion** (S), **Sound** (M), **Reset** (R). Drag to turn, wheel to zoom, double click to reset the camera.

Time is stretched on screen so a spike of about a millisecond can be seen; the panel shows how much ("1 ms in the cell = 1.6 s here").

## Instruments

- Membrane potential at four places (dendrite, cell body, node 5, terminal) on a 12 ms window, with rest, threshold and peak marked.
- Readings: cell body voltage, spike count and rate, conduction speed.
- Channels at node 5: the m, h and n gates and the share of sodium and potassium channels open.
- Ions across the membrane: inside and outside concentrations and the Nernst balance points.
- Where the spike is: rest, sum, rise, fall, dip, reset.
- Voltage along the whole axon, live, with the nodes marked.
- Inputs and spikes over the last eight seconds.

## Published facts and modelled values

The cell is a working model, not a recording. This is what is taken from published neuroscience and what is modelled.

**Published** (textbook values for a mammalian neuron, for example Kandel's *Principles of Neural Science* and Purves' *Neuroscience*):

| Quantity | Value |
| --- | --- |
| Resting potential | about −70 mV |
| Threshold | about −55 mV |
| Spike peak | about +30 to +40 mV |
| Spike length | about 1 ms |
| Na+ outside / inside | 145 / 12 mM |
| K+ outside / inside | 4 / 140 mM |
| Na+ balance point (Nernst, 37 °C) | about +67 mV |
| K+ balance point (Nernst, 37 °C) | about −95 mV |
| Membrane capacitance | about 1 µF/cm² |
| Node of Ranvier | a gap of about 1 µm |
| Synaptic cleft | about 20 nm wide |
| Spike starts | at the axon initial segment |
| Conduction | myelinated axons jump node to node (saltatory) and run many times faster than bare ones |
| TTX | blocks voltage-gated Na+ channels |
| TEA | blocks voltage-gated K+ channels |

**Modelled** (chosen and tuned to land on the published values above):

- The cell is a compartmental cable model: a passive dendritic tree with excitatory synapses, a cell body, an axon initial segment, ten myelinated stretches with nodes between them, and a terminal that splits into three boutons. Voltage is solved implicitly on the tree.
- Sodium and potassium channels use Hodgkin and Huxley's equations, shifted 5 mV so the cell rests at −70 mV and sped up threefold for body temperature. Every channel density is a modelled number.
- Myelin is modelled as very low capacitance and leak across many wraps; the 300 µm internode length and 3 µm axon width are modelled. The conduction speed this gives (about 9 m/s with myelin, about 0.9 m/s without) is a model output.
- Synapse strength, timing (0.4 ms rise, 3 ms decay), the input stream and the release of vesicles are modelled.
- The shape of the cell is drawn to look right on a teaching sheet, not traced from a microscope.
- The sound is synthesised from the model's own events: each input, each spike, each release.

The readings say "modelled" for this reason. This is an independent study, not medical advice.

## Check it

```
node test/sim-check.mjs
```

Runs the same `js/sim.js` the page uses, with no browser and no install. It checks the Nernst balance points, the resting potential, that one volley fires one spike that peaks near +40 mV, that a weak volley stays under threshold, that myelin makes conduction about ten times faster, that TTX stops the spike and that TEA widens it.

## Make the demo videos

The videos are rendered frame by frame from the same simulation, mesh, shaders and instruments as the page, with a scripted pointer, so every frame is exact. Sound is mixed from the same events.

```
npm install                      # gl and @napi-rs/canvas, only for the videos
npm run video -- landscape       # media/neuron-x-landscape-1920x1080.mp4
npm run video -- portrait        # media/neuron-ig-portrait-1080x1920.mp4
```

Needs Node 18+, ffmpeg and xvfb on Linux.

## Files

- `index.html`, `css/sheet.css`: the page.
- `js/sim.js`: the cable model, channels, synapses, conduction and the time stretch. Pure, no DOM, no three.js.
- `js/neuron-model.js`: the cell as three.js meshes and shaders, coloured by live voltage; myelin, channels, vesicles, particles, labels.
- `js/director.js`: views and camera.
- `js/instruments.js`: traces, readings, gates, ions, the axon strip and labels.
- `js/narration.js`: the line that follows the spike.
- `js/audio.js`: sound made with Web Audio.
- `js/app.js`: the page glue and controls.
- `tools/render-video.mjs`: the frame-exact video renderer.
- `test/sim-check.mjs`: the headless check.
- `PROMPT.md`: the prompt that describes this build.

## Credits

- [three.js](https://threejs.org) r162, MIT licence, in `vendor/`.
- Instrument Serif, IBM Plex Sans Condensed and IBM Plex Mono, SIL Open Font License 1.1, in `fonts/` with their licence files.
