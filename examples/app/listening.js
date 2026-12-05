/*
 * Listening: how loud and how bright the music is, measured ten times a second.
 * (The beat itself is tracked separately, in presets/musicSense.js.)
 */
export function createListening(app) {
  const { audioContext, $ } = app;

  const meter = audioContext.createAnalyser();
  meter.fftSize = 2048;
  meter.smoothingTimeConstant = 0.6;
  const timeBuf = new Float32Array(meter.fftSize);
  const freqBuf = new Uint8Array(meter.frequencyBinCount);
  // Keep the meter processing even though nothing it carries reaches the speakers.
  const silent = audioContext.createGain();
  silent.gain.value = 0;
  meter.connect(silent).connect(audioContext.destination);

  // fast/slow: loudness; peak: the loudest so far; bright: 0 dull .. 1 bright;
  // energy: this passage compared with the loudest; quietFor: seconds of silence.
  const listen = { fast: 0, slow: 0, peak: 0.05, bright: 0.5, quietFor: 0, energy: 0.5, win: [] };
  app.audioActive = false;

  // A ~6 second window of loudness.
  function slowWin() {
    listen.win.push(listen.fast);
    if (listen.win.length > 60) listen.win.shift();
    return listen.win.reduce((a, b) => a + b, 0) / listen.win.length;
  }

  function sample() {
    meter.getFloatTimeDomainData(timeBuf);
    let sum = 0;
    for (let i = 0; i < timeBuf.length; i++) sum += timeBuf[i] * timeBuf[i];
    const rms = Math.sqrt(sum / timeBuf.length);
    meter.getByteFrequencyData(freqBuf);
    let wsum = 0, msum = 0;
    const binHz = audioContext.sampleRate / meter.fftSize;
    for (let i = 2; i < freqBuf.length; i++) { wsum += freqBuf[i] * i * binHz; msum += freqBuf[i]; }
    const centroid = msum > 0 ? wsum / msum : 0;

    listen.fast += (rms - listen.fast) * 0.25;
    listen.slow += (rms - listen.slow) * 0.01;
    listen.peak = Math.max(listen.peak * 0.9995, listen.fast, 0.02);
    const bright = Math.min(1, Math.max(0, (centroid - 1200) / 3000));
    listen.bright += (bright - listen.bright) * 0.02;
    const e = Math.min(1, slowWin() / listen.peak);
    listen.energy += (e - listen.energy) * 0.05;

    $("meterFill").style.width = `${Math.min(100, (listen.fast / listen.peak) * 100)}%`;
    listen.quietFor = rms < 0.003 ? listen.quietFor + 0.1 : 0;
  }
  setInterval(() => { if (app.audioActive) sample(); }, 100);

  // A new sound source: measure it from scratch.
  function reset() { listen.peak = 0.05; listen.win = []; }

  // Pick a nature scene from the music itself (used when there are no lyrics).
  function sceneFromAudio() {
    const e = listen.energy;
    const b = listen.bright;
    let scene;
    if (e > 0.62) scene = b > 0.45 ? "golden" : "ember";
    else if (e > 0.38) scene = b > 0.55 ? "water" : b > 0.35 ? "forest" : "smoke";
    else scene = b > 0.5 ? "forest" : "night";
    return { scene, intensity: 0.75 + 0.6 * e };
  }

  return { node: meter, listen, reset, sceneFromAudio };
}
