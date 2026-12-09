/*
 * The director: decides what to show, and when to change it.
 *
 *   presets  classic MilkDrop presets chosen by the lyrics and the music
 *   nature   the nature scenes, chosen by the lyrics or by the music's energy
 *   my media your own video or image, with effects that follow the music
 *
 * Planned changes wait for the first beat of a bar (at most 4 s); a lyric cue
 * changes right away, and a drop (a quiet stretch, then loud) with a quick cut.
 */
import { videoStyles } from "../../presets/nature.js";
import { entryAt } from "../../presets/lyricsTheme.js";
import { lyricTags, lyricFeel, pickPreset, tagLabels, topTag } from "../../presets/presetMatch.js";
import { BLEND } from "./stage.js";

export function createDirector(app) {
  const { $ } = app;
  const mode = () => document.querySelector("input[name=mode]:checked").value;
  const cycleMs = () => (Number($("cycleLen").value) || 0) * 1000 || Infinity;
  const since = () => performance.now() - app.lastSwitch;

  // ---- Nature scenes ------------------------------------------------------------
  let lastAuto = null; // "scene@intensity" now showing
  let pendingAuto = null; // a music-led change waiting to be sure
  let pendingSince = 0;

  function autoChoice() {
    const fromAudio = app.listening.sceneFromAudio();
    const { analysis } = app;
    if (!analysis) return fromAudio;
    let entry = { scene: analysis.scene, intensity: analysis.intensity };
    if (app.songStart !== null && analysis.timeline.length > 1) {
      entry = entryAt(analysis.timeline, app.audioContext.currentTime - app.songStart) || entry;
    }
    // Lyrics choose the scene; the music's energy still shapes the intensity.
    return { scene: entry.scene, intensity: 0.5 * entry.intensity + 0.5 * fromAudio.intensity, lyrics: true };
  }

  function natureTick() {
    const c = autoChoice();
    $("autoOut").textContent = c.lyrics ? "chosen by the lyrics" : "";
    const key = `${c.scene}@${Math.round(c.intensity * 5) / 5}`;
    if (key === lastAuto) { pendingAuto = null; return; }
    if (lastAuto === null || (c.lyrics && lastAuto.split("@")[0] !== c.scene)) {
      lastAuto = key; app.stage.showScene(c.scene, c.intensity); return;
    }
    // Music-led changes wait until the new feel has lasted a while.
    if (pendingAuto !== key) { pendingAuto = key; pendingSince = performance.now(); return; }
    if (performance.now() - pendingSince > 6000 && since() > 20000) {
      lastAuto = key; pendingAuto = null; app.stage.showScene(c.scene, c.intensity);
    }
  }

  // ---- Classic presets ------------------------------------------------------------
  const recent = []; // oldest first
  let lastCue = null;
  let classicWhy = "";
  let misfitSince = 0;

  // What a fitting preset looks like right now: { want, cue, line }.
  function classicWant() {
    const { listen } = app.listening;
    const { lyricInfo, songStart } = app;
    const loved = app.stage.loved;
    const energy = app.audioActive ? listen.motion : 0.5;
    const want = { loved, hidden: app.stage.hidden, recent, tags: {}, motion: energy, bright: 0.25 + 0.5 * listen.bright };
    const favs = [...loved].filter((n) => app.presetMeta[n]);
    if ($("favOnly").checked && favs.length) want.available = new Set(favs);
    let cue = null, line = null;
    if (!lyricInfo) return { want, cue, line };
    for (const [k, v] of Object.entries(lyricInfo.tags)) want.tags[k] = 0.6 * v;
    if (lyricInfo.feel) {
      want.motion = 0.5 * lyricInfo.feel.motion + 0.5 * energy;
      want.bright = 0.6 * lyricInfo.feel.bright + 0.4 * want.bright;
    }
    const timed = lyricInfo.timed;
    if (songStart !== null && timed.length) {
      const t = app.audioContext.currentTime - songStart;
      // The part of the song around now counts most.
      const near = timed.filter((l) => l.time >= t - 6 && l.time <= t + 10).map((l) => l.text).join(" ");
      for (const [k, v] of Object.entries(lyricTags(near).tags)) want.tags[k] = (want.tags[k] || 0) + 1.2 * v;
      const lf = lyricFeel(near);
      if (lf) want.motion = 0.5 * lf.motion + 0.5 * energy;
      // The line being sung right now: a strong picture in it ("the moon") switches straight to it.
      let idx = -1;
      for (let i = 0; i < timed.length; i++) if (timed[i].time <= t + 0.5) idx = i;
      if (idx >= 0 && t - timed[idx].time < 7) {
        line = { ...timed[idx], idx };
        cue = lyricInfo.cues[idx] || topTag(lyricTags(timed[idx].text).tags);
        if (cue) want.tags[cue] = (want.tags[cue] || 0) + 2.5;
      }
    }
    return { want, cue, line };
  }

  function classicTick() {
    if (!app.presetMeta) return;
    const { want, cue, line } = classicWant();
    const now = performance.now();
    const meta = app.current && app.presetMeta[app.current.name];
    const cueKey = cue && line ? `${line.idx}:${cue}` : null;
    const cueHit = cueKey && cueKey !== lastCue && meta && !meta.t.includes(cue) && since() > 8000;
    // When the music changes character (quiet verse → loud chorus), follow it.
    const misfit = meta && Math.abs(meta.m - want.motion) > 0.4;
    if (!misfit) misfitSince = 0; else if (!misfitSince) misfitSince = now;
    const musicTurn = misfit && now - misfitSince > 5000 && since() > 12000;

    if (!meta || cueHit) {
      if (cueKey) lastCue = cueKey;
      classicSwitch(cueHit ? line : null, blendTime(5)); // a lyric cue switches right away
    } else if (since() > cycleMs() || musicTurn) {
      misfitSince = 0;
      atNextBar(() => classicSwitch(null, blendTime(2.5))); // otherwise on the first beat of a bar
    }
    $("autoOut").textContent = classicWhy;
  }

  // Calm music fades slowly from one picture to the next; driving music cuts quicker.
  function blendTime(driving) {
    const d = app.audioActive ? app.listening.listen.drive : 0.5;
    return driving + (1 - d) * 6;
  }

  function classicSwitch(line, blend = BLEND) {
    const pick = pickPreset(app.presetMeta, classicWant().want);
    if (!pick) return;
    app.stage.showName(pick.name, blend);
    recent.push(pick.name);
    if (recent.length > 40) recent.shift();
    classicWhy = pick.why.length ? pick.why.map((t) => tagLabels[t] || t).join(", ") : "";
    if (line) classicWhy += ` — “${line.text}”`;
    $("autoOut").textContent = classicWhy;
  }

  // ---- Your media -------------------------------------------------------------------
  function mediaTick() {
    const { media } = app;
    if (!media.element) return;
    // The music's energy (and the lyrics' mood) set how strongly the effects move.
    const chosen = $("videoStyle").value;
    const { current } = app;
    if (chosen === "auto") {
      if (!current || current.scene !== "video") { media.nextStyle(3); return; }
      if (since() > cycleMs()) atNextBar(() => media.nextStyle(2));
      app.stage.showScene("video", autoChoice().intensity, 3, current.style);
    } else {
      app.stage.showScene("video", autoChoice().intensity, 3, chosen);
    }
  }

  // ---- On the beat --------------------------------------------------------------------
  let queued = null;
  function atNextBar(fn) { if (!queued) queued = { fn, since: performance.now() }; }
  // Called every frame (from the stage's render loop).
  function onBeatFrame() {
    const M = app.sense.state;
    if (M.drop) onDrop();
    if (queued && (M.downbeat || M.conf < 0.35 || !app.audioActive || performance.now() - queued.since > 4000)) {
      const f = queued.fn; queued = null; f();
    }
  }
  function onDrop() {
    // A quick cut only suits driving music; in a calm song a louder passage isn't a drop.
    if (!app.visualizer || since() < 6000 || app.listening.listen.drive < 0.5) return;
    queued = null;
    if (mode() === "classic" && app.presetMeta) classicSwitch(null, 0.7);
    else if (mode() === "video" && app.media.element && $("videoStyle").value === "auto") app.media.nextStyle(0.7);
  }

  // ---- Every half second --------------------------------------------------------------
  function tick() {
    if (!app.visualizer) return;
    const m = mode();
    if (m === "classic") classicTick();
    else if (m === "video") mediaTick();
    else if (m === "auto") natureTick();
  }
  setInterval(tick, 500);

  // Something changed (new lyrics, the song started…): in classic mode, pick again now.
  function changeNow() {
    if (mode() === "classic" && app.current) app.lastSwitch = -Infinity;
    tick();
  }
  // Forget the nature scene shown, so the next tick chooses afresh.
  function resetAuto() { lastAuto = null; }

  // → / the next button.
  function next() {
    const m = mode();
    if (m === "video") {
      if ($("videoStyle").value === "auto") {
        app.media.nextStyle(3, app.current ? app.current.intensity : 1);
      } else {
        const keys = Object.keys(videoStyles);
        $("videoStyle").value = keys[(keys.indexOf($("videoStyle").value) + 1) % keys.length];
        tick();
      }
    } else if (m === "classic") {
      app.lastSwitch = -Infinity;
      classicTick();
    } else {
      const keys = app.stage.natureKeys;
      const i = keys.indexOf(app.current && app.current.scene);
      app.stage.showScene(keys[(i + 1) % keys.length], app.current ? app.current.intensity || 1 : 1);
    }
  }

  $("favOnly").onchange = () => { if (mode() === "classic") { app.lastSwitch = -Infinity; tick(); } };
  const markMode = () => { document.body.className = document.body.className.replace(/\bm-\w+/g, "").trim() + ` m-${mode()}`; };
  document.querySelectorAll("input[name=mode]").forEach((r) => r.onchange = () => {
    markMode();
    queued = null;
    $("autoOut").textContent = "";
    lastAuto = null;
    app.lyrics.show();
    if (!app.visualizer) return;
    if (mode() === "video") { if (app.media.element) { app.current = null; tick(); } return; }
    tick();
  });

  return { mode, markMode, tick, next, changeNow, resetAuto, autoChoice, classicWant, onBeatFrame };
}
