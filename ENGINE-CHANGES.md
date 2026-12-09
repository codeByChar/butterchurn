# Changes to the butterchurn engine

This fork adds pages (Smudge, the visualizer page) on top of butterchurn. Almost all of
that lives in `examples/` and `presets/`. The engine itself (`src/`) has only six
additions, kept small and separate. Each one does nothing unless a page asks for it.

Compared with upstream `jberg/butterchurn` (merge base `fbac2f6`):

| File | What changed |
| --- | --- |
| `src/rendering/touch.js` | new: the touch liquid (all of the touch code) |
| `src/rendering/speed.js` | new: slow motion for any preset |
| `src/rendering/palette.js` | new: recolour any preset into a palette |
| `src/rendering/shaders/comp.js` | includes `palette.js` (3 lines) |
| `src/rendering/renderer.js` | small hooks that call into `touch.js`, `speed.js`, the palette and the video textures |
| `src/visualizer.js` | how the canvas is chosen, plus 5 public methods |
| `src/image/imageTextures.js` | video and image textures |

The upstream pixel-for-pixel tests (`pnpm test:visual`: 20 presets, JS and WASM,
40 snapshots) still pass unchanged. Normal rendering is exactly the same as upstream.

## 1. Touch: fingers stir the picture

`visualizer.setTouches([{ x, y, vx, vy, radius, hold, swirl, zoom, burst, color, paint }])`

A small liquid (a 44-cell velocity grid on the CPU) that carries itself along, spreads
and calms down. Each frame it moves the warp mesh, so the preset's own feedback
carries the smear on. A finger can also paint light into the frame. While the liquid
moves, the finished image is drawn once more, bent by the liquid. That way presets that
redraw everything from scratch also react.

All of this code is in `touch.js`. The renderer only calls it at these 4 points:

- **constructor**: `this.touch = new Touch(gl)` (compiles 2 small shaders).
- **`render()`, before the warp pass**: `touch.applyToWarp(warpUVs, …)` moves the
  mesh's texture coordinates.
- **`render()`, after the warp pass**: `touch.paint(…)` adds the painted light.
- **`renderToScreen()`**: while `touch.wantsBend()`, the comp pass draws into the
  existing `compFrameBuffer`, as it already does for FXAA. Then `touch.drawBent()`
  draws it to the screen, bent. If FXAA output is on, touches still smear but don't
  bend.

**Cost when unused:** `applyToWarp` returns straight away when there are no touches and
the liquid is still. `wantsBend()` is false, so `renderToScreen` takes the upstream
path.

**Things to know:**

- The frame texture is stored upside down compared to the screen. That's why the warp
  adds the vertical flow (`+=`) and the paint uses `1 - y`.
- The comp pass leaves WebGL2 sampler objects bound on texture units 0 and 1.
  `drawBent` unbinds them and restores them afterwards. Otherwise the field texture
  reads as zero.

Tested by `test/unit/touch.test.js` (direction, flow after release, holding still,
swirl, drops, the same feel at 30/60/120 fps) and in the browser by
`test/app/pages.test.js`.

## 2. Direct rendering and the canvas choice

`createVisualizer(audioContext, canvas, { direct: true })`

Upstream renders on a hidden canvas and copies every frame to the page with a 2D
`drawImage`. Safari does that copy slowly, so Smudge felt like a slide show on iPhone.
`direct: true` renders WebGL straight into the page's canvas; that canvas can then no
longer be moved, so `setCanvas` does nothing.

Without `direct`, the canvas is chosen like this:

1. **OffscreenCanvas**, as upstream does. Apple WebKit (Safari, and every iPhone
   browser) gets a normal canvas instead, because copying a WebGL OffscreenCanvas was
   unreliable there. `opts.offscreen` overrides this.
2. **A hidden normal canvas**, when OffscreenCanvas has no WebGL (iOS 16).
3. **A clear error**, when there is no WebGL 2 at all.

On desktop Chrome and Firefox nothing changes.

## 3. Video and image textures

`visualizer.setVideoTexture(name, element)` / `removeVideoTexture(name)`

A `<video>` is uploaded when its frame changes, an `<img>` once, and a canvas every
frame. Presets read it as `uniform sampler2D sampler_<name>;`, the same as built-in
textures. One call in `render()` (`this.image.updateVideos()`) does the uploading. With
no videos set, it returns straight away. A source that can't be uploaded (such as a
video from another site without CORS) is dropped with a warning instead of breaking
every frame.

## 4. Slow motion

`visualizer.setSpeed(speed)`: 1 as made (the default), 0.6 slower, up to ~1.1.

Each MilkDrop frame is built from the previous one, so slowing a preset slows the
whole chain. `speed.js` keeps only `speed` of each new frame and the rest of the
previous one. That pass runs after everything is drawn into the frame, so the
brightness stays about the same. The renderer also runs the preset's clock (`time`) at
`speed`. Preset blends use a separate real-time clock (`realTime`), so they last as
long as asked.

The renderer calls it in 3 places:

- **`calcTimeAndFPS`**: `time += speed / fps`, plus `realTime += 1 / fps` for the
  blends.
- **The end of `render()`, before `renderToScreen`**: `frameBlend.draw(prevTexture, speed)`.
- **`loadPreset`**: the blend starts on `realTime`.

**Cost when unused:** at speed 1 the blend pass returns straight away, and `time`
advances exactly as before.

**Limit:** presets are feedback systems. Below about 0.6, some of them settle into a
different look (darker, or washed out). The visualizer page therefore uses 0.6 for
calm music and about 1 for driving music (`examples/app/listening.js`). It was measured
on 10 presets: at 0.65, the change from frame to frame halves and the median brightness
stays the same.

## 5. Palette: recolour any preset

`visualizer.setPalette({ colors: [[r, g, b], [r, g, b], [r, g, b]], amount })`, or
`null` for the preset's own colours. Colours are 0-1, amount 0-1.

A preset's colours come from many places: wave, shape and border colours (often
changed every frame by its equations), the warp and comp shaders, and the feedback
of earlier frames. Changing each of those would only work for some presets. Instead
the comp pass, which every preset ends with, recolours the finished picture: each
pixel keeps its brightness, and its hue picks a colour from the palette (a ring
through the three colours). Colourless parts take it by brightness (dark, middle,
light). So a preset keeps its shapes, light and colour changes, only in the palette's
colours. The comp pass only shows the frame; it isn't fed back, so the preset's own
feedback is not changed.

All of the shader code and the uniforms are in `palette.js`. `comp.js` includes its
GLSL, adds one line after the preset's comp code, and sets the uniforms each frame.
`renderer.setPalette` passes the palette to both comp shaders (the current preset and
the one it blends from).

**Cost when unused:** with no palette, `bc_pal_amount` is 0 and the shader skips the
line, so the picture is exactly as before (checked by `pnpm test:visual`).

The visualizer page picks the palette by mood or lets you fix one
(`examples/app/colors.js`) and fades between them over a few seconds.

## Keeping it this way

- New features go in their own file under `src/`, and the renderer only calls them.
  Don't spread them through the renderer.
- Nothing changes for a page that doesn't use a feature. `pnpm test:visual` checks
  this pixel for pixel.
- Run `pnpm test` before pushing. GitHub runs the same tests (`.github/workflows/tests.yml`).

## Tests

| Command | What it checks | Time |
| --- | --- | --- |
| `pnpm test:unit` | preset choice, lyrics timing, beat tracker (made-up 120 BPM song), touch liquid | ~3 s |
| `pnpm test:app` | Smudge and the visualizer page in headless Chrome | ~40 s |
| `pnpm test:visual` | the upstream pixel-for-pixel rendering tests | ~8 min |

Run `pnpm dev-build` before the page and visual tests. To use an installed Chrome or
Chromium instead of Puppeteer's own, set `PUPPETEER_EXECUTABLE_PATH`.
