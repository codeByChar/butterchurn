/*
 * The visualizer page (nature.html): wires the parts together.
 *
 *   stage.js      the visualizer and what is on it (presets, scenes, ♥ and ✕)
 *   listening.js  how loud and bright the music is
 *   sources.js    where the sound comes from (this computer, files, an input)
 *   lyrics.js     what the lyrics picture and how they feel
 *   director.js   what to show and when to change it
 *   media.js      your own video or image
 *   punch.js      makes the presets kick exactly on the beat you hear
 *   colors.js     recolours the presets: a palette by the mood, or the one you pick
 *
 * They share one `app` object: each part adds its functions to it, and reads the
 * others' through it.
 */
import { createMusicSense } from "../../presets/musicSense.js";
import { createStage } from "./stage.js";
import { createListening } from "./listening.js";
import { createSources } from "./sources.js";
import { createLyrics } from "./lyrics.js";
import { createDirector } from "./director.js";
import { createMedia } from "./media.js";
import { createPunch } from "./punch.js";
import { createColors } from "./colors.js";

const $ = (id) => document.getElementById(id);
const audioContext = new AudioContext();
// Beat tracker: shared with the presets through window.__music (see presets/musicSense.js).
const sense = createMusicSense(audioContext);
window.__music = sense.state;

const app = { $, audioContext, sense };

// ---- Status line under the meter ----------------------------------------------------
let okStatus = "";
app.ui = {
  setStatus(text, warn = false) {
    if (!warn) okStatus = text;
    $("status").textContent = text;
    $("status").classList.toggle("warn", warn);
  },
};

app.stage = createStage(app);
app.listening = createListening(app);
app.director = createDirector(app);
app.lyrics = createLyrics(app);
app.media = createMedia(app);
app.sources = createSources(app);
app.punch = createPunch(app);
app.colors = createColors(app);

// The first sound starts everything.
app.start = function start() {
  $("startOverlay").classList.add("hidden");
  audioContext.resume();
  if (app.visualizer) return;
  app.stage.init();
  if (app.director.mode() === "video") app.stage.showScene(app.stage.natureKeys[0], 1, 0);
  else app.director.tick();
};

// Tell the person if nothing is coming through.
setInterval(() => {
  const quiet = app.listening.listen.quietFor;
  const warning = $("status").classList.contains("warn");
  if (app.audioActive && quiet > 6 && !warning) {
    app.ui.setStatus("Not hearing anything yet. Is music playing, and was “Share audio” turned on?", true);
  } else if (app.audioActive && quiet === 0 && warning && okStatus) {
    app.ui.setStatus(okStatus);
  }
}, 1000);

// ---- Buttons and keys -----------------------------------------------------------------
$("loveBtn").onclick = app.stage.toggleLove;
$("hideBtn").onclick = app.stage.hideCurrent;
$("nextBtn").onclick = app.director.next;
window.addEventListener("keydown", (e) => {
  if (e.target.tagName === "TEXTAREA") return;
  if (e.key === "ArrowRight") app.director.next();
  else if (e.key === "l" || e.key === "L") app.stage.toggleLove();
  else if (e.key === "h" || e.key === "H") app.stage.hideCurrent();
  else if (e.key === "f" || e.key === "F") {
    if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen();
  }
});

// ---- Fade the panel away when idle ---------------------------------------------------------
let idleTimer;
function wake() {
  document.body.classList.remove("idle");
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (app.visualizer && !document.activeElement.matches("textarea")) document.body.classList.add("idle");
  }, 3500);
}
["mousemove", "keydown", "pointerdown"].forEach((ev) => window.addEventListener(ev, wake));
wake();

// For automated checks.
window.__nature = {
  get video() { return app.media.element; },
  get lyricInfo() { return app.lyricInfo; },
  get meta() { return app.presetMeta; },
  get current() { return app.current; },
  classicWant: () => app.director.classicWant(),
  showScene: app.stage.showScene,
  showName: app.stage.showName,
  pack: app.stage.pack,
  listen: app.listening.listen,
  analyse: () => app.lyrics.analyse(),
  app,
};
