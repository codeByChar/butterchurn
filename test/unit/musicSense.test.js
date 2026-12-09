import { afterEach, beforeEach, describe, expect, jest, test } from "@jest/globals";
import { createMusicSense } from "../../presets/musicSense.js";

/*
 * A pretend sound card: a song is a function of time that says how loud the kick
 * (bass) and the rest are. The analyser reports a spectrum and a waveform for "now".
 */
function fakeAudio(song) {
  const ctx = {
    sampleRate: 48000,
    currentTime: 0,
    createAnalyser() {
      return {
        fftSize: 2048,
        smoothingTimeConstant: 0.8,
        get frequencyBinCount() { return this.fftSize / 2; },
        getFloatFrequencyData(spec) {
          const { kick, rest } = song(ctx.currentTime);
          const hz = ctx.sampleRate / this.fftSize;
          for (let i = 0; i < spec.length; i++) {
            const f = i * hz;
            const level = f >= 35 && f <= 170 ? kick : rest;
            spec[i] = level > 0 ? 20 * Math.log10(level) : -140;
          }
        },
        getFloatTimeDomainData(wave) {
          const { kick, rest } = song(ctx.currentTime);
          const a = Math.min(1, kick + rest);
          for (let i = 0; i < wave.length; i++) wave[i] = a * Math.sin(i * 0.3);
        },
      };
    },
  };
  return ctx;
}

// Kick drums: a short hit that fades in ~60 ms. The first beat of each bar is the strongest.
function kicks(bpm, start, from = 0, until = Infinity, accent = 1.6) {
  const period = 60 / bpm;
  return (t) => {
    if (t < start + from || t > until) return 0;
    const k = Math.floor((t - start) / period);
    const ago = t - (start + k * period);
    return (k % 4 === 0 ? accent : 1) * 0.3 * Math.exp(-ago / 0.06);
  };
}

// Run the song for some seconds: listen every 10 ms, draw at 100 frames a second.
function play(ctx, sense, seconds, onFrame = () => {}) {
  const steps = Math.round(seconds * 100);
  for (let i = 0; i < steps; i++) {
    ctx.currentTime = Math.round(ctx.currentTime * 100 + 1) / 100;
    sense.update();
    onFrame(ctx.currentTime, sense.frame());
  }
}

beforeEach(() => jest.useFakeTimers()); // the tracker's own 10 ms clock is driven by hand here
afterEach(() => jest.useRealTimers());

describe("the beat tracker", () => {
  test("learns the tempo and fires beats early by the capture delay", () => {
    const start = 0.37;
    const kick = kicks(120, start);
    const ctx = fakeAudio((t) => ({ kick: kick(t), rest: 0.01 }));
    const sense = createMusicSense(ctx);
    const fired = [];
    const downs = [];
    play(ctx, sense, 16, (t, s) => {
      if (s.beat) fired.push(t);
      if (s.downbeat) downs.push(t);
    });

    expect(sense.state.bpm).toBeGreaterThan(118);
    expect(sense.state.bpm).toBeLessThan(122);
    expect(sense.state.conf).toBeGreaterThan(0.3);

    // Once it knows the tempo, every beat fires `lead` seconds before the kick.
    const late = fired.filter((t) => t > 10);
    expect(late.length).toBeGreaterThanOrEqual(10);
    for (const t of late) {
      const kickAt = start + Math.round((t + sense.state.lead - start) / 0.5) * 0.5;
      expect(Math.abs(t - (kickAt - sense.state.lead))).toBeLessThan(0.035);
    }
    // It also says when the next beat will be heard: on a kick, `lead` early.
    expect(sense.state.onGrid).toBe(true);
    const k = (sense.state.nextBeatAt + sense.state.lead - start) / 0.5;
    expect(Math.abs(k - Math.round(k)) * 0.5).toBeLessThan(0.035);
    expect(sense.state.nextBeatAt).toBeGreaterThan(ctx.currentTime - 0.05);
    expect(sense.state.nextIsDown).toBe(Math.round(k) % 4 === 0);
    // One beat per kick: none doubled, none missing.
    for (let i = 1; i < late.length; i++) expect(late[i] - late[i - 1]).toBeCloseTo(0.5, 1);

    // The strong first beat of each bar is found.
    const lateDowns = downs.filter((t) => t > 10);
    expect(lateDowns.length).toBeGreaterThanOrEqual(2);
    for (const t of lateDowns) {
      const k = Math.round((t + sense.state.lead - start) / 0.5);
      expect(k % 4).toBe(0);
    }
  });

  test("a quiet stretch and then loud again is a drop", () => {
    const kick = kicks(120, 0.2);
    // Loud, then a quiet breakdown from 10 s to 15 s, then loud again.
    const ctx = fakeAudio((t) => {
      const quiet = t > 10 && t < 15;
      return { kick: quiet ? 0 : kick(t), rest: quiet ? 0.005 : 0.08 };
    });
    const sense = createMusicSense(ctx);
    const drops = [];
    let quietEnergy = 1;
    const loud = [];
    play(ctx, sense, 21, (t, s) => {
      if (s.drop) drops.push(t);
      if (t > 14 && t < 14.1) quietEnergy = s.energy;
      if (t > 20) loud.push(s.energy); // "energy" is the section: it comes back over a few seconds
    });
    expect(quietEnergy).toBeLessThan(0.5);
    expect(loud.reduce((a, b) => a + b) / loud.length).toBeGreaterThan(0.9);
    expect(drops.length).toBe(1);
    expect(drops[0]).toBeGreaterThan(15);
    expect(drops[0]).toBeLessThan(16); // within a second of the music coming back
  });

  test("silence is not live and fires no beats", () => {
    const ctx = fakeAudio(() => ({ kick: 0, rest: 0 }));
    const sense = createMusicSense(ctx);
    let beats = 0;
    play(ctx, sense, 5, (t, s) => { if (s.beat) beats++; });
    expect(sense.state.live).toBe(false);
    expect(beats).toBe(0);
  });
});
