/*
 * Listens to the music the way a dancer does: finds the beat, learns the tempo,
 * and predicts the next beat so the picture can move exactly when you hear it.
 *
 * Why predict? The sound reaches this page a little after you hear it (screen-share
 * or Stereo Mix capture adds roughly 50–150 ms), and drawing adds another frame.
 * Reacting to a beat after detecting it always looks late. Knowing the tempo, the
 * next beat can be fired early by that delay, so it lands on time.
 *
 * Also measures how loud the current part of the song is compared with its loudest
 * parts (so a quiet verse and a big chorus really look different), and notices drops.
 *
 * Results are published on window.__music for the presets to read every frame:
 *   pulse    0..~1.3  a punch on each beat that fades in ~0.1 s (bigger on strong beats)
 *   beat     true on the frame a beat fires;  downbeat: the first beat of a bar
 *            (call frame() once per drawn frame; listening runs on its own 100 Hz clock)
 *   energy   0..1     how big this part of the song is (0 = quietest, 1 = loudest so far)
 *   drop     true on the frame a big change arrives (quiet → loud)
 *   bpm, conf (0..1 how sure the tempo is), mood (set by the page)
 *   onGrid   true while beats are predicted (they fire when you hear them); then
 *            nextBeatAt is when the next one will be heard (audio clock), nextIsDown
 *            whether it starts a bar
 */

const RATE = 100; // onset envelope samples per second
const HIST = 8 * RATE; // seconds of history used for the tempo

export function createMusicSense(audioContext) {
  const an = audioContext.createAnalyser();
  an.fftSize = 1024; // ~23 ms window: sharp in time, enough for kick vs the rest
  an.smoothingTimeConstant = 0;
  const bins = an.frequencyBinCount;
  const spec = new Float32Array(bins);
  const prevSpec = new Float32Array(bins); // compressed loudness per frequency, last frame
  const wave = new Float32Array(an.fftSize);
  const hz = audioContext.sampleRate / an.fftSize;
  const lowA = Math.max(1, Math.round(35 / hz));
  const lowB = Math.round(170 / hz);
  const topB = Math.min(bins - 1, Math.round(9000 / hz));

  const env = new Float32Array(HIST); // onset strength on a 10 ms grid (ring buffer)
  let envN = 0; // samples written
  let gridT = null; // time of the next grid slot

  const out = {
    live: false, pulse: 0, beat: false, downbeat: false, energy: 0.5, drop: false,
    bpm: 0, conf: 0, mood: 1, lead: 0.09,
    onGrid: false, // beats are predicted (on time), not just detected (late by the capture delay)
    nextBeatAt: 0, nextIsDown: false, // when you will hear the next beat (audio clock), and if it starts a bar
    flux: 0, lowFlux: 0, // how strong the onsets are overall, and in the bass (kick drums)
  };
  let beats = 0, downs = 0, drops = 0; // counted between drawn frames
  let seenBeats = 0, seenDowns = 0, seenDrops = 0;

  let last = null; // last update time (s)
  let fluxAvg = 0.01; // running level of the onset strength (adaptive threshold)
  let lowAvg = 0.01, prevLow = 0, lastLowOnset = -1;
  let fluxPeak = 0.2, lowPeak = 0.1; // how strong this song's real hits are (slowly forgotten)
  let lastConfirmed = -99; // last time a real onset landed on the predicted grid
  let lastOnset = -1;
  let prevFlux = 0;
  let period = 0; // seconds per beat (0 = unknown)
  let candidate = 0, candidateHits = 0;
  let nextBeat = 0; // predicted analysis time of the next beat
  let beatIndex = 0;
  const barSlots = new Float32Array(4); // which beat of four tends to be strongest
  let downSlot = 0; // the beat of four taken as the start of a bar (kept unless clearly wrong)
  let recentStrength = 0.8;
  let lastTempoAt = 0;
  // Loudness: fast, section-long, and a slowly sinking "loudest so far".
  let dbFast = -60, dbSection = -60, dbRef = -60, lowSince = null, lowUntil = -99, lastDrop = -99, startT = null;

  function envAt(ago) { // ago in samples (0 = newest)
    if (ago >= envN || ago >= HIST) return 0;
    return env[(envN - 1 - ago) % HIST];
  }

  function estimateTempo(now) {
    const n = Math.min(envN, HIST);
    if (n < 4 * RATE) return;
    let mean = 0;
    for (let i = 0; i < n; i++) mean += envAt(i);
    mean /= n;
    const minLag = Math.round(RATE * 60 / 180), maxLag = Math.round(RATE * 60 / 60);
    const ac = new Float32Array(maxLag * 2 + 2);
    for (let L = minLag; L <= Math.min(maxLag * 2, n - 1); L++) {
      let s = 0;
      for (let i = 0; i < n - L; i++) s += (envAt(i) - mean) * (envAt(i + L) - mean);
      ac[L] = s / (n - L);
    }
    let best = 0, bestS = -Infinity, sum = 0, sum2 = 0, cnt = 0;
    for (let L = minLag; L <= maxLag; L++) {
      const bpm = 60 * RATE / L;
      const prefer = Math.exp(-0.5 * (Math.log2(bpm / 115) / 0.7) ** 2); // most songs: 80–160
      const s = (ac[L] + 0.5 * (ac[2 * L] || 0)) * (0.6 + 0.4 * prefer);
      sum += ac[L]; sum2 += ac[L] * ac[L]; cnt++;
      if (s > bestS) { bestS = s; best = L; }
    }
    const m = sum / cnt, sd = Math.sqrt(Math.max(1e-12, sum2 / cnt - m * m));
    // Half-speed trap: if the beat at twice this speed is almost as strong, it is the real beat.
    const half = Math.round(best / 2);
    if (half >= minLag && ac[half] > 0.55 * ac[best]) best = half;
    // parabolic refinement of the peak
    const y0 = ac[best - 1], y1 = ac[best], y2 = ac[best + 1];
    const shift = Math.abs(y0 - 2 * y1 + y2) > 1e-12 ? 0.5 * (y0 - y2) / (y0 - 2 * y1 + y2) : 0;
    const P = (best + Math.max(-0.5, Math.min(0.5, shift))) / RATE;
    const z = (ac[best] - m) / sd;
    const conf = Math.max(0, Math.min(1, (z - 1.5) / 2.5));
    out.conf += (conf - out.conf) * 0.35;

    // Keep the tempo steady: switch only when a new one keeps coming back.
    if (!period) { period = P; }
    else if (Math.abs(P - period) / period < 0.04) { period = period * 0.85 + P * 0.15; candidateHits = 0; }
    else if (candidate && Math.abs(P - candidate) / candidate < 0.04) {
      if (++candidateHits >= 3) { period = P; candidateHits = 0; }
    } else { candidate = P; candidateHits = 1; }
    out.bpm = Math.round(600 / period) / 10;

    // Phase: fold the last 4 seconds of onsets onto one beat and find where they pile up.
    const slots = Math.max(8, Math.round(period * RATE));
    const fold = new Float32Array(slots);
    const span = Math.min(n, 4 * RATE);
    for (let i = 0; i < span; i++) {
      const t = now - i / RATE;
      const k = ((Math.round(t * RATE) % slots) + slots) % slots;
      fold[k] += envAt(i) * (1 - 0.5 * i / span);
    }
    let pk = 0;
    for (let k = 1; k < slots; k++) if (fold[k] > fold[pk]) pk = k;
    // The beat grid wants beats at times t with round(t*RATE) % slots == pk.
    const base = Math.floor(now * RATE / slots) * slots + pk;
    let measured = base / RATE;
    while (measured < nextBeat - period / 2) measured += period;
    while (measured > nextBeat + period / 2) measured -= period;
    if (!nextBeat || nextBeat < now - period) {
      nextBeat = measured;
      while (nextBeat < now) nextBeat += period;
    } else {
      nextBeat += 0.3 * (measured - nextBeat); // gently pull the grid onto the music
    }
  }

  function update() {
    const now = audioContext.currentTime;
    if (last === null) { last = now; gridT = now; return out; }
    const dt = Math.min(0.1, Math.max(0, now - last));
    last = now;
    if (dt === 0) return out;

    an.getFloatFrequencyData(spec);
    an.getFloatTimeDomainData(wave);

    // How much new sound started since last frame (spectral flux), kick weighted most.
    // Loudness per frequency, gently compressed: real hits count, faint flicker doesn't.
    let low = 0, all = 0;
    for (let i = 1; i <= topB; i++) {
      const v = Math.log1p(1000 * Math.pow(10, Math.max(spec[i], -140) / 20));
      const d = v - prevSpec[i];
      prevSpec[i] = v;
      if (d > 0) {
        if (i >= lowA && i <= lowB) low += d;
        all += d;
      }
    }
    const frameScale = Math.min(1, 0.0167 / dt + 0.0001);
    const lowF = low / (lowB - lowA + 1) * frameScale;
    const flux = (2.5 * low / (lowB - lowA + 1) + all / topB) * frameScale;

    // Onset envelope on a steady 10 ms grid, for the tempo.
    while (gridT <= now) {
      env[envN % HIST] = flux;
      envN++;
      gridT += 1 / RATE;
    }

    // Raw onsets: a clear rise above the recent level.
    fluxAvg += (flux - fluxAvg) * Math.min(1, dt / 0.6);
    fluxPeak = Math.max(flux, fluxPeak * Math.exp(-dt / 12));
    lowPeak = Math.max(lowF, lowPeak * Math.exp(-dt / 12));
    // A hit must stand out from the moment AND be a real fraction of the song's hits.
    const isOnset = flux > Math.max(fluxAvg * 1.6 + 0.02, 0.15 * fluxPeak) && prevFlux <= flux && now - lastOnset > 0.12;
    prevFlux = flux;
    const strength = Math.min(1.6, flux / (fluxAvg * 2.2 + 0.03));
    if (isOnset) lastOnset = now;
    // Bass hits on their own: what to react to while the tempo is still unknown.
    lowAvg += (lowF - lowAvg) * Math.min(1, dt / 0.6);
    const isLowOnset = lowF > Math.max(lowAvg * 1.8 + 0.03, 0.2 * lowPeak) && prevLow <= lowF && now - lastLowOnset > 0.15;
    prevLow = lowF;
    if (isLowOnset) lastLowOnset = now;
    out.flux = fluxAvg; out.lowFlux = lowAvg;

    // Loudness of this part of the song compared with the loudest so far.
    let ss = 0;
    for (let i = 0; i < wave.length; i++) ss += wave[i] * wave[i];
    const db = 10 * Math.log10(ss / wave.length + 1e-10);
    dbFast += (db - dbFast) * Math.min(1, dt / 0.4);
    dbSection += (db - dbSection) * Math.min(1, dt / 1.5);
    if (startT === null) startT = now;
    dbRef = Math.max(dbSection, dbRef - dt * 0.08); // sinks ~5 dB a minute when quieter
    const energy = Math.max(0, Math.min(1, 1 + (dbSection - dbRef) / 14));
    out.energy += (energy - out.energy) * Math.min(1, dt / 0.4);
    // A drop: a quieter stretch of at least 3 s, then suddenly loud again.
    const settled = now - startT > 6;
    if (settled && dbFast < dbRef - 4.5) { if (lowSince === null) lowSince = now; lowUntil = now; }
    else if (now - lowUntil > 1.5) lowSince = null;
    if (lowSince !== null && lowUntil - lowSince > 3 && dbFast > dbRef - 3 && now - lastDrop > 10) {
      drops++; lastDrop = now; lowSince = null;
    }
    out.live = db > -70;

    if (now - lastTempoAt > 0.5) { lastTempoAt = now; estimateTempo(now); }

    // Fire beats: predicted ones when the tempo is clear (early by the capture delay),
    // otherwise straight from the onsets.
    const decay = Math.exp(-dt / 0.11);
    out.pulse *= decay;
    // Did a real onset land on the grid? (the beat just predicted, or the one coming)
    if (isOnset && period && (Math.abs(now - nextBeat) < 0.09 || Math.abs(now - (nextBeat - period)) < 0.09)) {
      lastConfirmed = now;
      recentStrength += (strength - recentStrength) * 0.35;
      // Remember how strong each beat of the bar is, to find the first beat (usually the strongest).
      const idx = Math.abs(now - (nextBeat - period)) < Math.abs(now - nextBeat) ? beatIndex - 1 : beatIndex;
      const slot = ((idx % 4) + 4) % 4;
      for (let k = 0; k < 4; k++) barSlots[k] *= 0.97;
      barSlots[slot] += strength;
    }
    // Keep predicting only while the music keeps confirming the grid (one missed beat is fine).
    const predicted = period && out.conf > 0.3 && now - lastConfirmed < 2.3 * period + 0.1;
    out.onGrid = !!predicted;
    if (predicted) {
      while (now >= nextBeat - out.lead) {
        const slot = beatIndex % 4;
        for (let k = 0; k < 4; k++) if (barSlots[k] > barSlots[downSlot] * 1.3) downSlot = k;
        beats++;
        if (slot === downSlot) downs++;
        const accent = slot === downSlot ? 1.15 : 1;
        const unsure = now - lastConfirmed > 1.3 * period ? 0.45 : 1; // the music skipped a beat
        out.pulse = Math.max(out.pulse, Math.min(1.3, (0.45 + 0.55 * recentStrength) * accent * unsure));
        beatIndex++;
        nextBeat += period;
      }
      out.nextBeatAt = nextBeat - out.lead;
      out.nextIsDown = beatIndex % 4 === downSlot;
    } else {
      if (isLowOnset) {
        beats++;
        out.pulse = Math.max(out.pulse, Math.min(1.3, 0.35 + 0.6 * strength));
      }
      // Re-anchor the grid on real beats so prediction can resume right away.
      if (isOnset && period) { lastConfirmed = now; nextBeat = now + period; }
    }
    return out;
  }

  // Once per drawn frame: did a beat / first beat of a bar / drop happen since the last frame?
  function frame() {
    out.beat = beats !== seenBeats; seenBeats = beats;
    out.downbeat = downs !== seenDowns; seenDowns = downs;
    out.drop = drops !== seenDrops; seenDrops = drops;
    return out;
  }
  // Listen on a steady clock, independent of how fast the picture is drawn.
  setInterval(update, 10);

  return { node: an, update, frame, state: out };
}
