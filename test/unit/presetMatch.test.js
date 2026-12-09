import { describe, expect, test } from "@jest/globals";
import { lyricTags, lyricFeel, pickPreset, topTag } from "../../presets/presetMatch.js";

const always = (x) => () => x;

describe("lyricTags", () => {
  test("finds what the words picture", () => {
    const { tags } = lyricTags("Waves crash on the shore under the stars");
    expect(tags.water).toBeGreaterThan(0);
    expect(tags.space).toBeGreaterThan(0);
    expect(tags.fire).toBeUndefined();
  });

  test("a phrase is counted once, not again as its single words", () => {
    // "full moon" is an orb phrase; "moon" on its own would also count for space.
    const { tags, matches } = lyricTags("under a full moon");
    expect(tags.orb).toBeCloseTo(Math.sqrt(1.5));
    expect(tags.space).toBeUndefined();
    expect(matches.orb).toEqual(["full moon"]);
  });

  test("repetition has diminishing returns", () => {
    const once = lyricTags("fire").tags.fire;
    const many = lyricTags("fire fire fire fire").tags.fire;
    expect(many).toBeCloseTo(2 * once);
  });

  test("curly apostrophes are read like straight ones", () => {
    expect(lyricTags("the ocean’s deep").tags.water).toBeGreaterThan(0);
  });
});

describe("topTag", () => {
  test("picks the strongest tag", () => {
    expect(topTag({ water: 1, fire: 2 })).toBe("fire");
  });
  test("never a tag you'd rather not see, even a mildly disliked one", () => {
    expect(topTag({ spiky: 5, water: 1 })).toBe("water");
    expect(topTag({ creepy: 5, metallic: 4 })).toBeNull();
    expect(topTag({ geometric: 3, symmetric: 2, water: 1 })).toBe("water");
  });
  test("a line about the city doesn't jump to geometric presets", () => {
    expect(topTag(lyricTags("behind these walls in the city of lines").tags)).not.toBe("geometric");
  });
  test("nothing to pick", () => {
    expect(topTag({})).toBeNull();
  });
});

describe("lyricFeel", () => {
  test("returns motion and brightness between 0 and 1, or nothing", () => {
    const f = lyricFeel("I am dancing in the sun, so happy and free");
    if (f) {
      expect(f.motion).toBeGreaterThanOrEqual(0);
      expect(f.motion).toBeLessThanOrEqual(1);
      expect(f.bright).toBeGreaterThanOrEqual(0);
      expect(f.bright).toBeLessThanOrEqual(1);
    }
  });
});

describe("pickPreset", () => {
  const meta = {
    sea: { t: ["water"], m: 0.5, b: 0.5 },
    flame: { t: ["fire"], m: 0.5, b: 0.5 },
    knives: { t: ["spiky", "water"], m: 0.5, b: 0.5 },
  };

  test("follows the lyrics", () => {
    const pick = pickPreset(meta, { tags: { fire: 1 } }, always(0));
    expect(pick.name).toBe("flame");
    expect(pick.why).toEqual(["fire"]);
  });

  test("your taste holds spiky presets back unless the lyrics ask for them", () => {
    const pick = pickPreset(meta, { tags: { water: 1 } }, always(0));
    expect(pick.name).toBe("sea");
    const asked = pickPreset(meta, { tags: { water: 1, spiky: 2 } }, always(0));
    expect(asked.name).toBe("knives");
  });

  test("hidden and unavailable presets never come", () => {
    for (let i = 0; i < 20; i++) {
      const r = i / 20;
      expect(pickPreset(meta, { hidden: new Set(["sea"]), tags: { water: 1 } }, always(r)).name).not.toBe("sea");
      expect(pickPreset(meta, { available: new Set(["flame"]) }, always(r)).name).toBe("flame");
    }
    expect(pickPreset(meta, { available: new Set() })).toBeNull();
  });

  test("motion and brightness steer the choice", () => {
    const m = { calm: { t: [], m: 0.1, b: 0.5 }, wild: { t: [], m: 0.9, b: 0.5 } };
    expect(pickPreset(m, { motion: 0.95 }, always(0)).name).toBe("wild");
    expect(pickPreset(m, { motion: 0.05 }, always(0)).name).toBe("calm");
  });

  test("loved presets come more often", () => {
    const m = { a: { t: [], m: 0.5, b: 0.5 }, b: { t: [], m: 0.5, b: 0.5 } };
    const pick = pickPreset(m, { loved: new Set(["b"]) }, always(0));
    expect(pick.name).toBe("b");
  });

  test("the most recently shown preset gets the biggest penalty", () => {
    const m = { a: { t: [], m: 0.5, b: 0.5 }, b: { t: [], m: 0.5, b: 0.5 }, c: { t: [], m: 0.5, b: 0.5 } };
    // recent is oldest first: "c" was shown last, "a" long ago, "b" never.
    const want = { recent: ["a", "x", "x", "x", "c"] };
    const scores = {};
    // Ask for each preset alone, so its score is returned whatever the lottery does.
    for (const name of Object.keys(m)) {
      scores[name] = pickPreset(m, { ...want, available: new Set([name]) }).score;
    }
    expect(scores.b).toBeGreaterThan(scores.a);
    expect(scores.a).toBeGreaterThan(scores.c);
    expect(pickPreset(m, want, always(0)).name).toBe("b");
  });
});
