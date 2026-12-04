/*
 * Reads lyrics (or a few words describing a song) for imagery AND emotion,
 * then picks a scene and how intensely it should react.
 *
 * Plain text and timed .lrc lyrics ("[01:23.45] a line") both work; timed
 * lyrics let the scene follow the song section by section.
 */

// Imagery: what the words picture.
const imagery = {
  forest: ["forest", "tree", "trees", "leaf", "leaves", "green", "wood", "woods", "grow",
    "growing", "garden", "earth", "moss", "spring", "flower", "flowers", "bloom", "blooming",
    "root", "roots", "branch", "branches", "seed", "seeds", "grass", "valley", "mountain",
    "mountains", "path", "trail", "bird", "birds"],
  water: ["sea", "ocean", "water", "wave", "waves", "rain", "raining", "river", "tear", "tears",
    "drown", "drowning", "swim", "tide", "tides", "shore", "flow", "flowing", "storm", "deep",
    "lake", "stream", "wash", "washed", "float", "floating", "sink", "sinking", "wet", "pour",
    "drift", "drifting", "mist"],
  night: ["night", "nights", "star", "stars", "moon", "moonlight", "dream", "dreams",
    "dreaming", "sleep", "sky", "midnight", "space", "heaven", "winter", "snow", "galaxy",
    "universe", "aurora", "frozen", "ice", "wish"],
  golden: ["sun", "sunny", "sunshine", "gold", "golden", "summer", "light", "sunset", "sunrise",
    "glow", "glowing", "morning", "dawn", "autumn", "honey", "shine", "shining", "bright",
    "field", "fields", "harvest"],
  smoke: ["smoke", "haze", "hazy", "fade", "fading", "memory", "memories", "neon", "city",
    "electric", "velvet", "violet", "purple", "whisper", "whispers", "haunt", "haunted",
    "spirit", "ghost", "shadow", "shadows", "echo", "echoes", "trance"],
  jellyfish: ["jellyfish", "jelly", "underwater", "weightless", "float", "floating", "drift",
    "drifting", "ocean", "deep", "glow", "glowing", "pulse", "heartbeat", "breathe", "translucent",
    "dream", "dreaming", "fragile", "soft"],
  ember: ["fire", "fires", "flame", "flames", "burn", "burning", "burned", "ash", "ashes",
    "spark", "sparks", "heat", "hot", "blaze", "smoke", "red", "blood"],
};

// Emotion: how the song feels. Each emotion leans towards scenes and sets intensity.
const emotions = {
  defiant: {
    label: "defiant",
    words: ["hate", "fight", "scream", "break", "rage", "mad", "crazy", "war", "never",
      "liar", "lie", "lies", "fake", "enemy", "loud", "power", "strong", "stronger", "fuck",
      "fucking", "damn", "bitch", "kill", "done", "over", "nothing", "whatever", "savage",
      "boss", "queen", "king", "bad", "wild", "run", "rebel", "riot"],
    phrases: ["don't mean a thing", "doesn't mean a thing", "mean nothing", "don't care",
      "don't need you", "over you", "walk away", "without you", "not your", "i'm done",
      "had enough", "let me go", "leave me alone", "better off", "move on", "watch me"],
    scenes: { ember: 2, smoke: 1 },
    intensity: 1.35,
  },
  joyful: {
    label: "joyful",
    words: ["dance", "dancing", "party", "happy", "alive", "fly", "flying", "free", "celebrate",
      "tonight", "good", "fun", "smile", "laugh", "jump", "sing", "singing", "shine", "yeah",
      "hey", "joy", "bright", "summer", "young"],
    phrases: ["feel good", "feel alive", "all night", "let's go", "hands up"],
    scenes: { golden: 2, forest: 1 },
    intensity: 1.25,
  },
  tender: {
    label: "tender",
    words: ["love", "loving", "heart", "kiss", "hold", "baby", "beautiful", "darling", "sweet",
      "touch", "close", "honey", "forever", "together", "yours", "mine", "eyes", "lips"],
    phrases: ["hold me", "hold you", "in your arms", "my love"],
    scenes: { golden: 1, water: 1, night: 1, jellyfish: 1 },
    intensity: 0.95,
  },
  sad: {
    label: "sad",
    words: ["cry", "crying", "tears", "alone", "lonely", "miss", "missing", "sorry", "goodbye",
      "gone", "lost", "hurt", "hurts", "pain", "empty", "broken", "cold", "fall", "falling",
      "regret", "remember", "dying", "die", "sad", "blue", "grey", "gray"],
    phrases: ["let you go", "without me", "wish you were", "used to", "never again"],
    scenes: { water: 2, night: 1, smoke: 1 },
    intensity: 0.85,
  },
  calm: {
    label: "calm",
    words: ["quiet", "slow", "slowly", "sleep", "soft", "softly", "gentle", "breathe", "still",
      "peace", "peaceful", "calm", "rest", "lullaby", "home", "safe", "easy"],
    phrases: ["take it slow", "close your eyes"],
    scenes: { forest: 2, night: 1, water: 1, jellyfish: 2 },
    intensity: 0.7,
  },
};

export const sceneKeys = Object.keys(imagery);

const wordIndex = new Map();
function index(word, entry) {
  if (!wordIndex.has(word)) wordIndex.set(word, []);
  wordIndex.get(word).push(entry);
}
for (const [scene, words] of Object.entries(imagery)) {
  for (const w of words) index(w, { kind: "scene", key: scene });
}
for (const [emo, def] of Object.entries(emotions)) {
  for (const w of def.words) index(w, { kind: "emotion", key: emo });
}

const zero = (keys) => Object.fromEntries(keys.map((k) => [k, 0]));

/** Score text for imagery and emotion. */
export function scoreText(text) {
  const scenes = zero(sceneKeys);
  const feel = zero(Object.keys(emotions));
  const matches = Object.fromEntries([...sceneKeys, ...Object.keys(emotions)].map((k) => [k, []]));
  const lower = text.toLowerCase().replace(/[’`]/g, "'");

  for (const [emo, def] of Object.entries(emotions)) {
    for (const ph of def.phrases) {
      const count = lower.split(ph).length - 1;
      if (count > 0) {
        feel[emo] += 2.5 * count;
        if (!matches[emo].includes(`“${ph}”`)) matches[emo].push(`“${ph}”`);
      }
    }
  }

  const words = lower.match(/[a-z']+/g) || [];
  for (const raw of words) {
    const w = raw.replace(/'s$/, "").replace(/'/g, "");
    for (const hit of wordIndex.get(w) || []) {
      if (hit.kind === "scene") scenes[hit.key] += 1;
      else feel[hit.key] += 1;
      if (!matches[hit.key].includes(w)) matches[hit.key].push(w);
    }
  }
  return { scenes, feel, matches };
}

function topKey(obj) {
  let best = null;
  let bestV = 0;
  for (const [k, v] of Object.entries(obj)) {
    if (v > bestV) { best = k; bestV = v; }
  }
  return best;
}

/** Combine imagery and emotion into a scene choice and an intensity. */
export function interpret(scored) {
  const total = { ...scored.scenes };
  const feelSum = Object.values(scored.feel).reduce((a, b) => a + b, 0);
  // Emotion counts at least as much as imagery: it's how the song feels.
  for (const [emo, v] of Object.entries(scored.feel)) {
    if (v <= 0) continue;
    for (const [scene, weight] of Object.entries(emotions[emo].scenes)) {
      total[scene] += v * weight * 0.8;
    }
  }
  const scene = topKey(total) || "smoke";
  let intensity = 1;
  if (feelSum > 0) {
    intensity = 0;
    for (const [emo, v] of Object.entries(scored.feel)) intensity += emotions[emo].intensity * v;
    intensity /= feelSum;
  }
  const mood = Object.entries(scored.feel)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([k]) => emotions[k].label);
  return { scene, intensity, mood, totals: total };
}

/** Parse .lrc lyrics. Returns [{ time, text }] sorted, or [] if untimed. */
export function parseLrc(text) {
  const lines = [];
  for (const line of text.split(/\r?\n/)) {
    const stamps = [...line.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    if (stamps.length === 0) continue;
    const lyric = line.replace(/\[[^\]]*\]/g, "").trim();
    for (const m of stamps) lines.push({ time: Number(m[1]) * 60 + Number(m[2]), text: lyric });
  }
  return lines.sort((a, b) => a.time - b.time);
}

/**
 * Analyse lyrics. Returns the overall scene/intensity/mood and, for timed
 * lyrics, a timeline that changes only when a section clearly shifts.
 */
export function analyseLyrics(text) {
  const scored = scoreText(text);
  const overall = interpret(scored);
  const timed = parseLrc(text);
  const timeline = [];

  if (timed.length > 0) {
    const minGap = 20;
    let current = overall.scene;
    let lastChange = -Infinity;
    timeline.push({ time: 0, scene: current, intensity: overall.intensity });
    for (const line of timed) {
      const nearby = timed
        .filter((l) => l.time >= line.time - 8 && l.time <= line.time + 16)
        .map((l) => l.text)
        .join(" ");
      const local = interpret(scoreText(nearby));
      local.totals[overall.scene] += 0.5; // gentle pull to the song's overall theme
      const candidate = topKey(local.totals) || current;
      if (candidate !== current && local.totals[candidate] >= (local.totals[current] || 0) + 1 &&
          line.time - lastChange >= minGap) {
        current = candidate;
        const entry = { time: line.time, scene: current, intensity: local.intensity };
        if (timeline.length === 1 && line.time < minGap) {
          timeline[0] = { ...entry, time: 0 };
          lastChange = 0;
        } else {
          lastChange = line.time;
          timeline.push(entry);
        }
      }
    }
  }

  return { ...overall, matches: scored.matches, feel: scored.feel, timeline };
}

export function entryAt(timeline, t) {
  let entry = timeline.length ? timeline[0] : null;
  for (const e of timeline) if (e.time <= t) entry = e;
  return entry;
}
