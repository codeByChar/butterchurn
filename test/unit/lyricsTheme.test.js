import { describe, expect, test } from "@jest/globals";
import { analyseLyrics, entryAt, parseLrc } from "../../presets/lyricsTheme.js";

describe("timed lyrics (.lrc)", () => {
  test("reads the time stamps, sorted, with repeated lines", () => {
    const lines = parseLrc("[00:12.50]second\n[ar:someone]\n[00:03.00][01:00]first and again\nno stamp");
    expect(lines).toEqual([
      { time: 3, text: "first and again" },
      { time: 12.5, text: "second" },
      { time: 60, text: "first and again" },
    ]);
  });

  test("plain lyrics have no timing", () => {
    expect(parseLrc("just words\nmore words")).toEqual([]);
  });

  test("entryAt finds the part of the song now playing", () => {
    const timeline = [{ time: 0, scene: "a" }, { time: 30, scene: "b" }, { time: 60, scene: "c" }];
    expect(entryAt(timeline, 10).scene).toBe("a");
    expect(entryAt(timeline, 30).scene).toBe("b");
    expect(entryAt(timeline, 999).scene).toBe("c");
    expect(entryAt([], 5)).toBeNull();
  });

  test("the timeline changes scene when the song clearly moves on, not on every line", () => {
    const sea = "the ocean waves, the sea and the rain, deep water";
    const fire = "fire and flames, burning, the fire burns";
    const lrc = [
      ...[0, 5, 10, 15, 20, 25].map((s) => `[00:${String(s).padStart(2, "0")}.00]${sea}`),
      ...[40, 45, 50, 55].map((s) => `[00:${s}.00]${fire}`),
    ].join("\n");
    const { timeline } = analyseLyrics(lrc);
    expect(timeline.length).toBe(2);
    expect(timeline[0].time).toBe(0);
    expect(timeline[1].time).toBeGreaterThanOrEqual(25);
    expect(timeline[1].time).toBeLessThanOrEqual(40);
    expect(timeline[1].scene).not.toBe(timeline[0].scene);
  });
});
