/*
 * Picks classic MilkDrop presets that fit the lyrics.
 *
 * Every preset was rendered and tagged with what it shows (presetTags.json):
 * moons and orbs, fire, water, space, tunnels, spirals, smoke, flowers,
 * geometric lines… plus how bright it is and how much it moves.
 * The lyrics are read for the same things ("moon" → orb + space, "burning" → fire),
 * and for their feeling (a sad song wants slow, dark presets; a wild one fast, bright ones).
 */
import { scoreText } from "./lyricsTheme.js";

// Words in the lyrics → what a fitting preset shows. [tag, weight]
const lexicon = {
  orb: ["moon", "moons", "moonlight", "moonlit", "full moon", "eye", "eyes", "circle", "circles",
    "ball", "pearl", "pearls", "planet", "planets", "globe", "halo", "ring", "rings", "orb", "sun"],
  fire: ["fire", "fires", "flame", "flames", "burn", "burns", "burning", "burned", "burnt", "ash",
    "ashes", "heat", "hot", "blaze", "blazing", "hell", "inferno", "lava", "ignite", "red", "blood",
    "fever", "desire", "on fire"],
  water: ["sea", "seas", "ocean", "oceans", "water", "waters", "wave", "waves", "rain", "raining",
    "rainy", "river", "rivers", "tear", "tears", "cry", "crying", "drown", "drowning", "swim",
    "swimming", "tide", "tides", "shore", "lake", "flood", "wet", "underwater", "waterfall", "deep",
    "sink", "sinking"],
  space: ["star", "stars", "starlight", "sky", "skies", "space", "galaxy", "universe", "heaven",
    "heavens", "cosmic", "cosmos", "astronaut", "orbit", "night", "nights", "midnight", "infinity",
    "comet", "satellite", "float", "floating", "gravity", "moon", "moonlight", "dark", "darkness"],
  tunnel: ["road", "roads", "highway", "drive", "driving", "run", "running", "falling", "through",
    "deeper", "inside", "escape", "speed", "fast", "faster", "rush", "chase", "train", "journey",
    "travel", "forward", "endless", "tunnel", "way out", "fall", "into"],
  spiral: ["spin", "spinning", "spiral", "dizzy", "twisted", "twist", "hypnotized", "hypnotic",
    "crazy", "insane", "swirl", "swirling", "whirl", "tornado", "vertigo", "loop", "round and round",
    "head", "mind"],
  smoke: ["smoke", "smoking", "haze", "hazy", "mist", "fog", "cloud", "clouds", "ghost", "ghosts",
    "dream", "dreams", "dreaming", "fade", "fading", "memory", "memories", "breathe", "high",
    "sleep", "air", "wind", "spirit", "soul", "shadow", "shadows"],
  organic: ["body", "skin", "alive", "heart", "heartbeat", "grow", "nature", "wild", "flow",
    "flowing", "melt", "melting", "touch", "breathe", "veins", "life", "living"],
  flower: ["flower", "flowers", "bloom", "blooming", "rose", "roses", "garden", "petal", "petals",
    "spring", "blossom", "butterfly", "butterflies", "lily"],
  forest: ["forest", "forests", "tree", "trees", "woods", "leaves", "leaf", "jungle", "branches",
    "wilderness", "pine", "pines"],
  geometric: ["city", "cities", "machine", "machines", "robot", "electric", "neon", "digital",
    "glass", "mirror", "mirrors", "metal", "concrete", "building", "buildings", "walls", "wall",
    "cage", "grid", "system", "computer", "wire", "wires", "lines", "square", "control"],
  sparks: ["spark", "sparks", "sparkle", "sparkling", "glitter", "firework", "fireworks", "diamond",
    "diamonds", "dust", "stardust", "shine", "shining", "lights", "confetti", "crystal", "glow"],
  golden: ["sun", "sunny", "sunshine", "gold", "golden", "summer", "honey", "sunrise", "sunset",
    "morning", "dawn", "warm", "light", "daylight", "yellow"],
  creepy: ["monster", "monsters", "demon", "demons", "devil", "nightmare", "nightmares", "horror",
    "evil", "beast", "skull", "zombie", "creature"],
  metallic: ["steel", "chrome", "iron", "silver", "metal", "machine"],
  spiky: ["knife", "knives", "sharp", "thorn", "thorns", "blade", "blades", "shatter", "shattered",
    "teeth", "spikes"],
};

// Tags shown to people, with a small picture word.
export const tagLabels = {
  orb: "moon & orbs", fire: "fire", water: "water", space: "space & stars", tunnel: "tunnels",
  spiral: "spirals", smoke: "smoke & dreams", organic: "organic", flower: "flowers", forest: "forest",
  geometric: "geometric", sparks: "sparks", golden: "golden light", creepy: "creatures",
  metallic: "metallic", spiky: "spiky",
};

// Your taste: you found spiky, metallic shapes disturbing, so they need the lyrics
// to ask for them before they appear. "blank" presets stayed nearly empty when rendered.
const taste = { blank: -2.5, creepy: -3, spiky: -1.6, metallic: -1.2, symmetric: -0.4, geometric: -0.3 };

// How each feeling wants presets to look: motion and brightness from 0 to 1.
const feelTarget = {
  calm: { motion: 0.2, bright: 0.35 },
  sad: { motion: 0.25, bright: 0.2 },
  tender: { motion: 0.4, bright: 0.5 },
  joyful: { motion: 0.75, bright: 0.75 },
  defiant: { motion: 0.9, bright: 0.5 },
};

const phrases = [];
const words = new Map();
for (const [tag, list] of Object.entries(lexicon)) {
  for (const w of list) {
    if (w.includes(" ")) phrases.push([w, tag]);
    else {
      if (!words.has(w)) words.set(w, []);
      words.get(w).push(tag);
    }
  }
}

/** What the text pictures: { tags: {tag: weight}, matches: {tag: [words]} }. */
export function lyricTags(text) {
  const tags = {};
  const matches = {};
  const add = (tag, w, word) => {
    tags[tag] = (tags[tag] || 0) + w;
    (matches[tag] ||= []);
    if (!matches[tag].includes(word)) matches[tag].push(word);
  };
  let lower = text.toLowerCase().replace(/[’`]/g, "'");
  for (const [ph, tag] of phrases) {
    const parts = lower.split(ph);
    for (let i = 1; i < parts.length; i++) add(tag, 1.5, ph);
    lower = parts.join(" "); // so the words inside the phrase aren't counted again
  }
  for (const raw of lower.match(/[a-z']+/g) || []) {
    const w = raw.replace(/'s$/, "").replace(/'/g, "");
    for (const tag of words.get(w) || []) add(tag, 1, w);
  }
  // Repetition counts, but with diminishing returns (a chorus shouldn't swamp the rest).
  for (const k of Object.keys(tags)) tags[k] = Math.sqrt(tags[k]);
  return { tags, matches };
}

/** Feeling of the text → { motion, bright, mood: [labels] } or null if no feeling found. */
export function lyricFeel(text) {
  const { feel } = scoreText(text);
  const total = Object.values(feel).reduce((a, b) => a + b, 0);
  if (total <= 0) return null;
  let motion = 0, bright = 0;
  for (const [k, v] of Object.entries(feel)) {
    motion += feelTarget[k].motion * v;
    bright += feelTarget[k].bright * v;
  }
  const mood = Object.entries(feel).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])
    .slice(0, 2).map(([k]) => k);
  return { motion: motion / total, bright: bright / total, mood };
}

/** The tag with the most weight, or null. */
export function topTag(tags) {
  let best = null, bv = 0;
  // Never one you'd rather not see (also not the mildly disliked geometric/symmetric):
  // a cue jumps straight to it, so it has to be something you like.
  for (const [k, v] of Object.entries(tags)) if (v > bv && !(taste[k] < 0)) { best = k; bv = v; }
  return best;
}

/**
 * Score every preset for how well it fits, and pick one of the best.
 * meta: { name: { t: [tags], m: motion 0..1, b: brightness 0..1 } }
 * want: { tags, motion, bright, loved:Set, hidden:Set, recent:[names], available:Set|null }
 * Returns { name, score, why: [tags it matched] } or null.
 */
export function pickPreset(meta, want, rand = Math.random) {
  const scored = [];
  const tags = want.tags || {};
  for (const [name, p] of Object.entries(meta)) {
    if (want.hidden && want.hidden.has(name)) continue;
    if (want.available && !want.available.has(name)) continue;
    let s = 0;
    const why = [];
    for (const t of p.t) {
      if (tags[t]) { s += 2 * tags[t]; why.push(t); }
      else if (taste[t]) s += taste[t];
    }
    // How much it moves should roughly fit the music (the page also slows presets down
    // for calm music, so this only keeps the extremes apart).
    if (want.motion != null) s -= 1.6 * Math.abs(p.m - want.motion);
    if (want.bright != null) s -= 1.0 * Math.abs(p.b - want.bright);
    if (want.loved && want.loved.has(name)) s += 1.5;
    const ago = want.recent ? want.recent.lastIndexOf(name) : -1;
    // Recently shown: let others have a turn. `recent` is oldest first, so the newest
    // (highest index) gets the biggest penalty.
    if (ago >= 0) s -= 2 + 2 * (ago / want.recent.length);
    scored.push({ name, score: s, why });
  }
  if (!scored.length) return null;
  scored.sort((a, b) => b.score - a.score);
  // Not always the very best: a gentle lottery among the top few keeps it alive.
  const top = scored.slice(0, 8);
  const weights = top.map((x) => Math.exp((x.score - top[0].score) * 1.5));
  let r = rand() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < top.length; i++) { r -= weights[i]; if (r <= 0) return top[i]; }
  return top[0];
}
