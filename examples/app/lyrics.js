/*
 * The lyrics: what they picture and how they feel, for the nature scenes
 * (presets/lyricsTheme.js) and for choosing classic presets (presets/presetMatch.js).
 * If Ollama runs on this computer, it reads them too. Timed lyrics (.lrc) follow the
 * song line by line once you press "song starts now", or by themselves for files.
 */
import { scenes } from "../../presets/nature.js";
import { analyseLyrics, parseLrc } from "../../presets/lyricsTheme.js";
import { lyricTags, lyricFeel, tagLabels } from "../../presets/presetMatch.js";
import { findModel, readWithOllama } from "../../presets/ollamaLyrics.js";

export function createLyrics(app) {
  const { $ } = app;
  // For the nature scenes: { scene, intensity, mood, timeline }.
  app.analysis = null;
  // For the classic presets: { tags, matches, feel, timed, cues: {lineIndex: tag}, by }.
  app.lyricInfo = null;
  // When the song began (audio clock), for timed lyrics.
  app.songStart = null;

  function describeNature(a) {
    let html = `<b>${scenes[a.scene].name}</b>`;
    if (a.mood.length) html += ` · ${a.mood.join(" & ")}`;
    return html;
  }
  function describeClassic(info) {
    const top = Object.entries(info.tags).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => tagLabels[k] || k);
    const mood = info.feel && info.feel.mood && info.feel.mood.length ? info.feel.mood.join(" & ") : "";
    if (!top.length && !mood) return "nothing clear in the words · following the music";
    let html = [top.length ? `<b>${top.join(", ")}</b>` : "", mood].filter(Boolean).join(" · ");
    if (info.by) html += ` · ${info.by}`;
    return html;
  }
  function show() {
    const { analysis, lyricInfo } = app;
    if (app.director.mode() === "auto") $("themeOut").innerHTML = analysis ? describeNature(analysis) : "";
    else $("themeOut").innerHTML = lyricInfo ? describeClassic(lyricInfo) : "";
    $("syncBtn").hidden = !(lyricInfo && lyricInfo.timed.length);
    $("syncBtn").classList.toggle("on", app.songStart !== null);
  }

  function analyse() {
    const text = $("lyrics").value.trim();
    app.analysis = text ? analyseLyrics(text) : null;
    app.lyricInfo = text ? { ...lyricTags(text), feel: lyricFeel(text), timed: parseLrc(text), cues: {} } : null;
    show();
    if (app.lyricInfo) askOllama(app.lyricInfo, text);
    app.director.resetAuto();
    app.director.changeNow();
  }

  // If Ollama runs on this computer, let it read the lyrics too (metaphors, feeling, strong lines).
  async function askOllama(info, text) {
    const model = await findModel();
    if (!model || app.lyricInfo !== info) return;
    info.by = `${model} is reading…`;
    show();
    const lines = info.timed.length ? info.timed.map((l) => l.text) : text.split(/\r?\n/).filter((l) => l.trim());
    const ai = await readWithOllama(model, lines, Object.keys(tagLabels));
    if (app.lyricInfo !== info) return; // the lyrics changed meanwhile
    if (!ai) { info.by = `${model} couldn't read them`; show(); return; }
    const tags = {};
    for (const [k, v] of Object.entries(info.tags)) tags[k] = 0.4 * v;
    for (const [k, v] of Object.entries(ai.tags)) tags[k] = (tags[k] || 0) + v;
    info.tags = tags;
    info.feel = { motion: ai.motion, bright: ai.bright, mood: ai.mood.length ? ai.mood : (info.feel ? info.feel.mood : []) };
    if (info.timed.length) info.cues = ai.cues;
    info.by = `read by ${model}`;
    show();
    app.director.changeNow();
  }

  function setSongStart(t) {
    app.songStart = t;
    show();
  }

  $("syncBtn").onclick = () => {
    setSongStart(app.audioContext.currentTime);
    app.director.changeNow();
  };
  $("analyseBtn").onclick = analyse;
  $("clearBtn").onclick = () => { $("lyrics").value = ""; analyse(); };
  $("lyricsFile").onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    $("lyrics").value = await f.text();
    analyse();
  };

  return { analyse, show, setSongStart };
}
