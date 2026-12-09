/*
 * The stage: the visualizer itself and what is on it right now.
 * Loads presets and nature scenes, keeps track of the current one, and of the
 * presets you loved or hid.
 */
import butterchurn from "../../dist/butterchurn.js";
import { scenes, buildPreset, videoStyles } from "../../presets/nature.js";

export const BLEND = 5; // seconds of cross-fade between scenes

const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } },
  set(k, v) { localStorage.setItem(k, JSON.stringify(v)); },
};

export function createStage(app) {
  const { $ } = app;
  const canvas = $("canvas");

  // The classic MilkDrop presets, from the packs loaded by <script> tags.
  const pack = {};
  for (const g of ["butterchurnPresets", "butterchurnPresetsExtra", "butterchurnPresetsExtra2", "butterchurnPresetsMD1"]) {
    const lib = window[g];
    if (lib && lib.getPresets) Object.assign(pack, lib.getPresets());
  }
  const packNames = Object.keys(pack);

  // What each preset shows (rendered and tagged once: moon & orbs, fire, water, space…).
  app.presetMeta = null;
  fetch("../presets/presetTags.json").then((r) => r.json()).then((j) => {
    app.presetMeta = Object.fromEntries(Object.entries(j).filter(([n]) => pack[n]));
  }).catch(() => { app.presetMeta = Object.fromEntries(packNames.map((n) => [n, { t: [], m: 0.5, b: 0.5 }])); });

  const loved = new Set(store.get("bc-nature-loved"));
  const hidden = new Set(store.get("bc-nature-hidden"));

  const sceneLabel = (key) => scenes[key].kind === "video"
    ? (app.media && app.media.isImage ? "🖼 Your image" : "🎞 Your video")
    : `🌿 ${scenes[key].name}`;
  const natureKeys = Object.keys(scenes).filter((k) => scenes[k].kind !== "video");

  app.visualizer = null;
  app.current = null; // { name, scene?, intensity?, style? }
  app.lastSwitch = performance.now();

  function size() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(window.innerWidth * dpr);
    const h = Math.round(window.innerHeight * dpr);
    canvas.width = w; canvas.height = h;
    return { w, h };
  }
  function init() {
    const { w, h } = size();
    app.visualizer = butterchurn.createVisualizer(app.audioContext, canvas, { width: w, height: h, pixelRatio: 1 });
    const { sense } = app;
    (function loop() {
      sense.update();
      const M = sense.frame();
      app.punch.onFrame(M);
      app.visualizer.setSpeed(app.listening.speed());
      app.director.onBeatFrame();
      app.visualizer.render();
      requestAnimationFrame(loop);
    })();
  }
  window.addEventListener("resize", () => {
    if (!app.visualizer) return;
    const { w, h } = size();
    app.visualizer.setRendererSize(w, h);
  });

  function updateNow() {
    const { current } = app;
    $("presetName").textContent = current ? current.name : "—";
    $("loveBtn").classList.toggle("on", !!current && loved.has(current.name));
    $("hideBtn").disabled = !current || !!current.scene;
  }

  function showScene(key, intensity = 1, blend = BLEND, style = null) {
    intensity = Math.round(intensity * 10) / 10;
    app.sense.state.mood = intensity; // the scene follows this live, no reload needed
    const { current } = app;
    if (current && current.scene === key && current.style === style) { current.intensity = intensity; return; }
    const name = style ? `${sceneLabel(key)} · ${videoStyles[style].name}` : sceneLabel(key);
    app.current = { name, scene: key, intensity, style };
    // Natural: show the original video/image directly, at full quality, untouched.
    const natural = key === "video" && style === "natural";
    document.body.classList.toggle("natural", natural);
    if (!natural) {
      const videoAspect = app.media ? app.media.aspect : 16 / 9;
      app.visualizer.loadPreset(buildPreset(key, { intensity, videoAspect, style: style || undefined }), blend);
    }
    app.lastSwitch = performance.now();
    updateNow();
  }

  function showName(name, blend = BLEND) {
    const key = natureKeys.find((k) => sceneLabel(k) === name);
    if (key) { showScene(key, 1, blend); return; }
    if (!pack[name] || (app.current && app.current.name === name)) return;
    app.current = { name };
    document.body.classList.remove("natural");
    app.visualizer.loadPreset(pack[name], blend);
    app.lastSwitch = performance.now();
    updateNow();
  }

  function toggleLove() {
    const { current } = app;
    if (!current) return;
    if (loved.has(current.name)) loved.delete(current.name); else loved.add(current.name);
    store.set("bc-nature-loved", [...loved]);
    updateNow();
  }
  // Never show this preset again (nature scenes can't be hidden).
  function hideCurrent() {
    const { current } = app;
    if (!current || current.scene) return;
    hidden.add(current.name); loved.delete(current.name);
    store.set("bc-nature-hidden", [...hidden]);
    store.set("bc-nature-loved", [...loved]);
    app.director.next();
  }

  return { pack, loved, hidden, natureKeys, sceneLabel, init, showScene, showName, updateNow, toggleLove, hideCurrent };
}
