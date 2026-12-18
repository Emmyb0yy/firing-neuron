# Build prompt: a firing neuron

Build an interactive 3D web page: a live teaching sheet of **one nerve cell firing**. Visitors should be able to send it inputs, watch those inputs add up in the cell body, see the spike start at the axon, follow it as it leaps from gap to gap along the myelin, and open the terminal to watch it release transmitter onto the next cell. The page should feel like a lab instrument that happens to be alive.

## Hard rules

- **Everything procedural.** No 3D models, no Blender, no textures, no image files, no audio files. Geometry, materials, drawings and sound are all generated in code.
- **three.js (WebGL)**, vendored locally, ES modules with an importmap, no build step. It must run from a plain static server.
- **60 fps** on a recent laptop at 1440x900 and on a retina display.
- **Desktop:** the whole sheet fits a 1440x900 viewport with no scrolling.
- **Phone width:** the sheet becomes a vertical scroll with nothing cut off. On touch, horizontal drags turn the cell and vertical swipes scroll the page.
- **No em dashes** anywhere in the copy.

## The neuron: facts

Only these figures are published (textbook values for a mammalian neuron, Kandel's *Principles of Neural Science*, Purves' *Neuroscience*). Use them exactly:

- resting potential about −70 mV, threshold about −55 mV, spike peak about +30 to +40 mV, spike about 1 ms long
- Na+ 145 mM outside, 12 mM inside; K+ 4 mM outside, 140 mM inside; compute the balance points with the Nernst equation at 37 °C (about +67 mV and −95 mV) and show them
- membrane capacitance about 1 µF/cm²
- the spike starts at the axon initial segment
- nodes of Ranvier are gaps of about 1 µm between myelin wraps; the spike jumps from node to node (saltatory conduction), many times faster than along a bare axon
- the synaptic cleft is about 20 nm wide; vesicles fuse and release neurotransmitter onto receptors on the next cell
- TTX blocks voltage-gated Na+ channels; TEA blocks voltage-gated K+ channels

The parts to build:

- a branching dendritic tree with excitatory synapses on it
- the cell body (soma) and the axon hillock / initial segment
- a myelinated axon: ten wrapped stretches with bare nodes between them
- a terminal that splits into boutons, each holding vesicles, facing a stretch of the next cell across a cleft, with receptors on that side

Everything else is an assumption and must be labelled **modelled** on the page:

- the cable model itself, every channel density, the myelin's capacitance and leak, axon width and internode length
- the Hodgkin and Huxley kinetics, shifted so the cell rests at −70 mV and sped up for body temperature
- synapse strength and timing, the input stream, vesicle release
- the conduction speed (a model output)
- the shape of the cell

## The simulation (pure module, no DOM)

- A compartmental cable model of the whole cell, solved implicitly on the tree (Hines) so it is stable at any step.
- Hodgkin and Huxley Na+ (m³h) and K+ (n⁴) channels in the cell body, axon initial segment, nodes and terminal; passive dendrites; myelin as very low capacitance and leak.
- Excitatory synapses with a two-exponential conductance. A "volley" fires a handful of them; an optional steady input stream at a set rate and strength.
- Switches for myelin on or off and for TTX or TEA.
- Events raised by the model: each volley, each synaptic hit, each spike at the cell body, each node reached, the conduction speed measured from first to last node, each vesicle release at the terminal. Events raised between frames must not be lost.
- **Time stretch.** A spike is about a millisecond, so the page plays the cell slower than real time, adaptively: very slow during a spike, faster while inputs sum, fastest at rest. Show the current stretch on screen ("1 ms in the cell = 1.6 s here").

## Art direction: a dark lab bench

It must not look like a glossy medical render or a cartoon. Think of an oscilloscope bench in a dark lab: near-black ground, thin grey rules, warm ivory type, and colour used only for meaning.

- Palette: ground #0B0E13, panels #10151D, ink #E8E4DA, secondary ink #A9ABB0 and #6A707A, rules #232A35.
- Meaning colours: voltage cyan #7CF7E4, dendrites and inputs blue #6FA8FF, sodium amber #FFB547, potassium violet #B48CFF, transmitter and the next cell pink #FF6B9A, myelin warm grey #CFC4AE.
- The cell's membrane is coloured by its live voltage: blue-grey at rest, flaring cyan-white where the spike is. The myelin is a ribbed, wrapped sheath.
- Type: Instrument Serif (display and italics), IBM Plex Sans Condensed (labels and controls), IBM Plex Mono (numbers). All three vendored, with their licences.

## Layout

- **Left column:** kicker "Cellular neuroscience · recording 02", the title "Neuron", the line "One spike. Ten jumps.", a short lede, then the controls, then one narration line that follows the spike, and the published-vs-modelled note at the foot.
- **Centre:** the 3D cell, with the view name and its subtitle in the corner, and a strip under it showing the voltage along the whole axon and a raster of inputs and spikes over the last eight seconds.
- **Right column:** live instruments.

## Interaction

- **Fire once** (F) and an **Inputs** switch (Space).
- **Input strength** and **input rate** levers. Weak inputs stay below threshold.
- **Myelin** switch (Y) and **toxin** buttons: No toxin, TTX, TEA (T).
- **Five views** (keys 1 to 5), each with a smooth camera move:
  - **Neuron:** the whole cell, dendrites to the next cell.
  - **Axon:** the myelin cut open so the spike can be seen jumping node to node.
  - **Ion channels:** one node of Ranvier up close, Na+ and K+ channels opening and shutting with the live gates, ions streaming through.
  - **Synapse:** the terminal cut open: vesicles drifting, fusing and releasing transmitter across the cleft onto receptors.
  - **Myelin lifted:** the sheath lifted off the axon so the bare nodes show.
- Each view gets callouts: name in small caps, a short note in italic, a leader line to a dot, on a dark card so it reads over the cell. Labels never overlap.
- Slow motion (S), Sound (M), Reset (R). Drag to turn, wheel to zoom, double click to reset.
- **Narration line** that follows the spike, for example:
  - "Inputs land on the dendrites. Each one nudges the cell body up a few millivolts."
  - "Past −55 mV at the start of the axon, Na+ channels open and the inside swings to about +40 mV."
  - "Na+ channels shut and K+ channels open. Potassium leaves and the voltage drops back."
  - "TTX blocks the Na+ channels. Inputs still add up, but no spike can start."
  - "Without myelin the spike has to crawl along every patch of membrane. It arrives about ten times later."

## Live instruments (Canvas 2D)

1. **Membrane potential** at four places (dendrite, cell body, node 5, terminal), 12 ms window, rest, threshold and peak marked.
2. **Readings:** cell body voltage (modelled), spike count and rate, conduction speed (modelled, myelinated or bare), time stretch.
3. **Channels at node 5:** m, h and n gate bars and the share of Na+ and K+ channels open.
4. **Ions across the membrane:** outside, inside and Nernst balance point for Na+ and K+.
5. **Where the spike is:** rest, sum, rise, fall, dip, reset.
6. **Voltage along the axon** as a glowing line from the axon start to the terminal, nodes marked.
7. **Inputs and spikes** raster over the last eight seconds.

## Sound (Web Audio, synthesised)

- A soft tick for each input volley, louder with strength.
- A clean click for each spike, like an electrophysiology rig's audio monitor.
- A small glassy chime for vesicle release, throttled.
- Run everything through a limiter so it never clips. Audio starts only after the user turns sound on.

## Deliverables

- the page: `index.html`, `css/`, `js/`, with three.js vendored in `vendor/` and the fonts in `fonts/`
- a tiny static server (`serve.py`)
- a README that separates published facts from modelled ones
- a headless Node check of the simulation that asserts the Nernst balance points, rest at −70 mV, one spike per volley peaking near +40 mV, a weak volley staying under threshold, myelinated conduction about ten times faster than bare, TTX stopping the spike and TEA widening it
- a frame-exact video renderer: virtual time, the same simulation, mesh and instruments, a drawn cursor with click rings, sound mixed offline from the event log, one landscape cut (1920x1080) and one portrait cut (1080x1920)

## Done means

1. The sheet loads with no console errors and holds 60 fps.
2. Fire once makes one spike that peaks near +40 mV and travels the axon node to node.
3. Turning the myelin off slows conduction about tenfold, and the narration says so.
4. TTX stops every spike while inputs still sum; TEA makes the spike wide.
5. Every view works, and the synapse view releases vesicles after each spike.
6. Labels are readable and never overlap.
7. Every figure that is not published is labelled as modelled.
8. At 1440x900 nothing overflows, and at phone width nothing is cut off.
