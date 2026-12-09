# Butterchurn

Butterchurn is a WebGL implementation of the Milkdrop Visualizer


## [Try it out](https://butterchurnviz.com)

[![Butterchurn Screenshot](preview.png)](https://butterchurnviz.com)

## Usage

### Installation

With [pnpm](https://pnpm.io/), [yarn](https://yarnpkg.com/) or [npm](https://npmjs.org/) installed, run

    $ pnpm add butterchurn butterchurn-presets
    or
    $ yarn add butterchurn butterchurn-presets
    or
    $ npm install butterchurn butterchurn-presets

### Create a visualizer

```JavaScript
import butterchurn from 'butterchurn';
import butterchurnPresets from 'butterchurn-presets';

// initialize audioContext and get canvas

const visualizer = butterchurn.createVisualizer(audioContext, canvas, {
  width: 800,
  height: 600
});

// get audioNode from audio source or microphone

visualizer.connectAudio(audioNode);

// load a preset

const presets = butterchurnPresets.getPresets();
const preset = presets['Flexi, martin + geiss - dedicated to the sherwin maxawow'];

visualizer.loadPreset(preset, 0.0); // 2nd argument is the number of seconds to blend presets

// resize visualizer

visualizer.setRendererSize(1600, 1200);

// render a frame

visualizer.render();
```

### Browser Support

Butterchurn requires the [browser support WebGL 2](https://caniuse.com/#feat=webgl2).

You can test for support using our minimal isSupported script:

```Javacript
import isButterchurnSupported from "butterchurn/lib/isSupported.min";

if (isButterchurnSupported()) {
  // Load and use butterchurn
}
```

## Nature scenes (local example)

`examples/nature.html` is a calm, fluid visualizer built on butterchurn: soft flowing
scenes (Forest Stream, Deep Water, Northern Lights, Golden Meadow, Midnight Smoke, Ember Bloom) that
react gently to the music. Click "Listen to what's playing" to visualize any music on the
computer (Chrome/Edge: share the entire screen with "Share system audio"), or play a file.
You can also pick a video file (e.g. real jellyfish or waves): the footage stays natural and
breathes, ripples and glows with the music. Presets can use any video through
`visualizer.setVideoTexture(name, videoElement)` and `uniform sampler2D sampler_<name>;`. Paste a song's lyrics, or timed `.lrc` lyrics, and it picks
scenes that match their imagery, changing with the song's sections. You can also explore
the classic presets, love the ones you like and hide the ones you don't.

    $ pnpm install
    $ pnpm dev-build
    $ npx http-server -p 8080 -c-1

Then open http://localhost:8080/examples/nature.html

**Classic presets that follow the lyrics.** All 395 classic presets were rendered and tagged
with what they show (`presets/presetTags.json`: moon & orbs, fire, water, space, tunnels,
spirals, smoke, flowers, forest, geometric…, plus how bright they are and how much they move).
`presets/presetMatch.js` reads the lyrics for the same pictures and for their feeling, and
picks presets to match, with the ones you loved first. With timed `.lrc` lyrics, press
"▶ Song starts now" and a strong picture in the line being sung ("the moon") switches to it.

**On the beat.** `presets/musicSense.js` follows the music like a dancer: it learns the
tempo, predicts the next beat and fires it early by the capture delay, so the scenes and video
effects punch exactly when you hear the beat ("timing" nudges it). It also measures how big each
part of the song is compared with its loudest parts, and notices drops; preset and effect
changes wait for the first beat of a bar, or happen at once on a drop. Presets can read it from
`window.__music` (`pulse`, `energy`, `beat`, `downbeat`, `drop`, `bpm`).

**Optional local AI.** If [Ollama](https://ollama.com) runs on the same computer
(e.g. `ollama pull llama3.1:8b`), the page also asks it to read the lyrics
(`presets/ollamaLyrics.js`): it understands metaphors and marks the lines with a strong picture.
Nothing leaves your computer; without Ollama it falls back to word matching.

Want to make your own? See [presets/MAKING-PRESETS.md](presets/MAKING-PRESETS.md).

### How the page is built

`examples/nature.html` is only the panel's markup. Its code lives in `examples/app/`:

| File | What it does |
|---|---|
| `main.js` | wires the parts together |
| `stage.js` | the visualizer and what is on it (presets, scenes, ♥ and ✕) |
| `listening.js` | how loud and bright the music is |
| `sources.js` | where the sound comes from: this computer, files, an input device |
| `lyrics.js` | what the lyrics picture and how they feel (and Ollama, if it runs) |
| `director.js` | what to show and when to change it, on the beat |
| `media.js` | your own video or image |
| `punch.js` | makes the presets kick exactly on the beat you hear ("on the beat") |
| `colors.js` | recolours the presets themselves into a palette: by the mood of the lyrics and music, or one you pick ("colours") |
| `nature.css` | the look of the panel |

The parts share one `app` object; each adds its functions to it and reaches the others
through it. The beat tracker, lyric reading and preset matching are in `presets/`.

## Smudge: touch the visuals (phone)

Made by [codeByChar](https://github.com/codeByChar). Try it: https://codebychar.github.io/butterchurn/examples/touch.html

`examples/touch.html` is made for phones: fullscreen, no panel. Your fingers stir a small
liquid that the picture floats on: drag to push it (it keeps flowing after you let go and
curls into eddies), hold a finger still to stop it, land a finger for a ripple, twist and
pinch with two fingers, and double-tap for the next preset. ✎ paints soft light with your fingertips, ♥ keeps a
favourite (it comes up more often), and ♪ lets it react to music around you as well.
Without music, your touches are the sound: where you touch sets the pitch and how fast
you move sets how loud (only the visualizer hears it).

It works on any preset: `visualizer.setTouches([{ x, y, vx, vy, radius, hold, swirl, zoom, burst, color, paint }])`
stirs a small velocity field (it carries itself along, spreads and calms down) that moves
the warp mesh every frame, and adds light into the frame
(`src/rendering/touch.js`). Coordinates go from 0 to 1, with y pointing up.

On an iPhone, open the page in Safari, tap Share, then "Add to Home Screen" to get it as an app.

## Engine changes and tests

What this fork changes inside butterchurn itself (touch, direct rendering, video
textures), and why, is in [ENGINE-CHANGES.md](ENGINE-CHANGES.md). Tests:

```
pnpm dev-build
pnpm test:unit     # preset choice, lyrics, beat tracker, touch liquid (seconds)
pnpm test:app      # both pages in headless Chrome
pnpm test:visual   # upstream's pixel-for-pixel rendering tests
```

## Integrations
* [Webamp](https://github.com/captbaritone/webamp), the fantastic reimplementation of Winamp 2.9 in HTML5 and Javascript, built by [captbaritone](https://github.com/captbaritone)
* [Butterchurn Extension](https://chrome.google.com/webstore/detail/butterchurn-music-visuali/jfdmelgfepjcmlljpdeajbiiibkehnih), use Butterchurn to visualize the audio from any page
* [Rekt Networks](https://nightride.fm/#Mathdrop), Live DJs, Archives & Exclusive Releases, built by [Zei](https://twitter.com/TheRektNetwork)
* [mStream](http://mstream.io/), your personal music streaming server, built by [IrosTheBeggar](https://github.com/IrosTheBeggar)
* [pasteur](https://www.pasteur.cc/), trippy videos generated from your music, built by [markneub](https://github.com/markneub)
* [ChromeAudioVisualizerExtension](https://chrome.google.com/webstore/detail/audiovisualizer/bojhikphaecldnbdekplmadjkflgbkfh), put on some music and turn your browsing session into a party! built by [afreakk](https://github.com/afreakk)
* [Karaoke Forever](https://www.karaoke-forever.com), an open karaoke party system, built by [bhj](https://github.com/bhj)
* [Syqel](https://syqel.com/), the World's Best AI Powered Music Visualizer


## Thanks

* [Ryan Geiss](http://www.geisswerks.com/) for creating [MilkDrop](http://www.geisswerks.com/about_milkdrop.html)
* Nullsoft for creating [Winamp](http://www.winamp.com/)
* All the amazing preset creators, special thanks to [Flexi](https://twitter.com/Flexi23)


## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details
