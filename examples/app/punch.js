/*
 * On the beat: the classic presets react to the sound they get, and captured sound
 * ("this computer", an input) reaches this page about a tenth of a second after you
 * hear it. So the presets always move a little after the beat, which feels detached.
 *
 * The beat tracker (presets/musicSense.js) predicts when you will hear the next beat.
 * Just before it, this sends the visualizer a short, silent bass thump (it is never
 * played on the speakers), timed so the presets start moving exactly on the beat:
 * harder in loud parts, a little more on the first beat of a bar, and most on a drop.
 * The real, late beat then only adds to a movement that has already started.
 */
export function createPunch(app) {
  const { audioContext: ac, $ } = app;
  const node = ac.createGain(); // goes only to the visualizer
  let attached = false;
  let planned = 0; // the beat (heard time) a thump is already planned for
  // butterchurn needs ~60 ms to turn sound into movement (measured), so thump that early.
  const REACT = 0.06;

  const box = $("punch");
  box.checked = localStorage.getItem("bc-punch") !== "off";
  box.onchange = () => localStorage.setItem("bc-punch", box.checked ? "on" : "off");

  function thump(strength, at = ac.currentTime) {
    // As loud as the music's own bass, scaled by how strong this beat is.
    const level = Math.min(0.9, 0.05 + 2.5 * app.listening.listen.fast) * strength;
    const t = Math.max(at, ac.currentTime);
    const osc = ac.createOscillator();
    const env = ac.createGain();
    osc.frequency.setValueAtTime(95, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.12);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(level, t + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    osc.connect(env).connect(node);
    osc.start(t);
    osc.stop(t + 0.25);
    osc.onended = () => env.disconnect();
  }

  // Called every frame, after the beat tracker's frame().
  function onFrame(M) {
    if (!app.visualizer || !app.audioActive || !box.checked) return;
    if (!attached) { app.visualizer.connectAudio(node); attached = true; }
    if (M.drop) thump(1.6);
    // Only predicted beats: a detected one is already as late as the sound itself.
    // And only in driving music: a calm song shouldn't be pushed around.
    const { drive } = app.listening.listen;
    if (!M.onGrid || !M.nextBeatAt || drive < 0.35) return;
    const at = M.nextBeatAt - REACT;
    // Plan each beat once, shortly before it is due (frames come every ~16–40 ms).
    if (at - ac.currentTime < 0.12 && Math.abs(M.nextBeatAt - planned) > 0.15) {
      planned = M.nextBeatAt;
      // The more driving the music and the louder this part, the harder the kick.
      thump((M.nextIsDown ? 1.15 : 1) * (0.2 + 1.1 * drive) * (0.5 + 0.6 * M.energy), at);
    }
  }

  return { node, onFrame, thump };
}
