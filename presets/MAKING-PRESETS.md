# Making your own preset

A butterchurn preset is a recipe that runs every frame (about 60 times a second).
The classic MilkDrop presets and the nature scenes in this folder are built from the same parts.

## The idea: a picture that feeds back into itself

Every frame, butterchurn starts from **the previous frame**, moves it a little
(zooms, swirls, drifts), fades it slightly, and draws something new on top.
Because each frame is built from the last one, anything you draw leaves trails,
smoke and echoes. That feedback is where almost all of the MilkDrop look comes from.

```
previous frame ──► warp (move & fade it) ──► draw waves/shapes ──► comp (final colour) ──► screen
      ▲                                                     │
      └─────────────────────────────────────────────────────┘
```

## The parts of a preset

| Part | What it does | Language |
|---|---|---|
| `baseVals` | Starting settings: zoom, rotation, decay (how fast trails fade), wave colour… | numbers |
| `init_eqs_str` | Runs once when the preset starts. Set up your own variables here. | JavaScript |
| `frame_eqs_str` | Runs every frame. Read the music, change zoom/rotation/colours, pass values to the shaders through `q1`…`q32`. | JavaScript |
| `pixel_eqs_str` | Runs for each point of a grid. Lets the motion differ across the screen (e.g. spin faster at the edges). | JavaScript |
| `warp` | A shader that builds the new frame from the old one: this is the motion and the trails. | GLSL |
| `comp` | A shader that makes the final picture you see: glow, colour grading, vignette. | GLSL |
| `waves` | Up to 4 lines drawn from the sound (the waveform or spectrum). | JavaScript |
| `shapes` | Up to 4 polygons/circles that can move and pulse. | JavaScript |

## Listening to the music

In the equations (`a.` in front of each name):

| Variable | Meaning |
|---|---|
| `a.bass`, `a.mid`, `a.treb` | Loudness of lows / mids / highs **right now**, relative to the recent average (1 = average, 2 = twice as loud). Jumpy. |
| `a.bass_att`, `a.mid_att`, `a.treb_att` | The same, smoothed. Good for gentle movement. |
| `a.time`, `a.fps`, `a.frame` | Seconds since start, frames per second, frame count. |
| `a.q1` … `a.q32` | Your own values, passed on to the shaders (in the shader they are just `q1` … `q32`). |

In the shaders you also get `bass`, `mid`, `treb`, `time`, the previous frame
`sampler_main`, blurred copies `sampler_blur1/2/3` and noise textures.

A beat is simply the bass jumping above its own recent level:

```js
a.bavg = a.bavg * 0.93 + a.bass * 0.07;          // recent bass level
var hit = Math.max(0, a.bass - a.bavg * 1.12);   // how far above it we are now
a.pulse = Math.max(a.pulse * 0.88, hit);         // jump up on a hit, fade out smoothly
a.q1 = a.pulse;                                  // hand it to the shaders
```

On the nature page there is a better beat: `window.__music.pulse` comes from a beat tracker
that knows the tempo and fires each beat early enough to make up for the delay in capturing
the sound, and `window.__music.energy` (0–1) says how big this part of the song is.
In `frame_eqs_str`: `var M = window.__music; if (M) a.q4 = M.pulse;`

## A tiny complete preset

Spinning, colour-cycling trails that zoom in on every beat:

```js
const myPreset = {
  baseVals: {
    decay: 0.97, zoom: 1.0,
    wave_mode: 0, wave_a: 1, wave_r: 1, wave_g: 0.5, wave_b: 0.8,
    mv_a: 0, // hide the "motion vector" dots MilkDrop draws by default
  },
  shapes: [],
  waves: [],
  init_eqs_str: "a.bavg = 1; a.pulse = 0;",
  frame_eqs_str: `
    a.bavg = a.bavg * 0.93 + a.bass * 0.07;
    a.pulse = Math.max(a.pulse * 0.88, Math.max(0, a.bass - a.bavg * 1.12));
    a.zoom = 1.01 + 0.08 * a.pulse;            // push forward on beats
    a.rot = 0.01 * Math.sin(a.time * 0.3);     // slow sway
    a.wave_r = 0.5 + 0.5 * Math.sin(a.time * 0.7);
    a.wave_b = 0.5 + 0.5 * Math.sin(a.time * 0.4 + 2);
  `,
  pixel_eqs_str: "",
  warp: "", // empty = the built-in warp (just moves and fades the old frame)
  comp: "", // empty = the built-in comp
};
visualizer.loadPreset(myPreset, 2); // 2 = seconds to blend from the previous preset
```

## The easiest start: a new nature scene

In `presets/nature.js`, every scene is just a list of settings. Copy one of the blocks
inside `scenes`, give it a new key and name, and change the colours (red, green, blue from 0 to 1):

```js
  lavender: {
    name: "Lavender Field",
    colors: [[0.02, 0.0, 0.04], [0.25, 0.12, 0.45], [0.60, 0.45, 0.90], [0.95, 0.90, 1.0]], // dark → light
    accent: [1.0, 0.85, 0.40],  // colour of the blossoms that open with the mids
    light: [1.0, 0.95, 0.8],    // glints and light beams
    scale: 2.4,                 // size of the swirls (bigger number = smaller swirls)
    drift: [0.4, 0.3],          // which way everything flows
    aurora: 0, beams: 0.1, stars: 0,   // switch extras on (1) or off (0)
    hueRange: 0.2, hueSpeed: 1,        // how far and how fast colours wander
    thread: [1.0, 0.9, 0.6], threadAlpha: 0.45, threads: 2, // the waveform strands
  },
```

Save, reload the page, and the new scene appears with the others (you can reach it with **→**).
To let lyrics pick it, add words for it in `presets/lyricsTheme.js` under `imagery`.

## Going further

- Read the nature scenes in `presets/nature.js`: the `warpBody` and `compBody` shaders have
  comments explaining each step (the current, the beat surge, the blossoms, the glow).
- The 395 classic presets on the page are great to learn from. They are written for MilkDrop
  and converted for butterchurn; the originals (`.milk` files) are plain text and easier to
  read than the converted versions.
- Shaders are GLSL. [The Book of Shaders](https://thebookofshaders.com/) is a friendly
  introduction to how they draw colour from coordinates and noise.
