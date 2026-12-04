/*
 * Reads lyrics (or a few words describing a song) and picks the nature scene
 * that fits its imagery and mood. Works with plain text and with timed
 * .lrc lyrics ("[01:23.45] a line"), in which case it can follow the song
 * section by section.
 */

const lexicon = {
  forest: [
    "forest", "tree", "trees", "leaf", "leaves", "green", "wood", "woods",
    "grow", "growing", "garden", "earth", "moss", "wild", "spring", "flower",
    "flowers", "bloom", "blooming", "root", "roots", "branch", "branches",
    "seed", "seeds", "grass", "valley", "mountain", "mountains", "breathe",
    "alive", "home", "path", "trail", "birds", "bird",
  ],
  water: [
    "sea", "ocean", "water", "wave", "waves", "rain", "raining", "river",
    "tear", "tears", "cry", "crying", "drown", "drowning", "blue", "swim",
    "tide", "tides", "shore", "flow", "flowing", "storm", "deep", "lake",
    "stream", "wash", "washed", "float", "floating", "sink", "sinking",
    "wet", "pour", "falling", "drift", "drifting", "mist",
  ],
  night: [
    "night", "nights", "star", "stars", "moon", "moonlight", "dark",
    "darkness", "dream", "dreams", "dreaming", "sleep", "sky", "midnight",
    "lonely", "alone", "space", "heaven", "ghost", "cold", "winter", "snow",
    "silence", "silent", "quiet", "shadow", "shadows", "galaxy", "universe",
    "north", "aurora", "frozen", "ice", "wish",
  ],
  golden: [
    "sun", "sunny", "sunshine", "gold", "golden", "fire", "warm", "warmth",
    "summer", "light", "love", "loving", "heart", "burn", "burning",
    "sunset", "sunrise", "glow", "glowing", "morning", "dawn", "autumn",
    "fall", "honey", "smile", "shine", "shining", "bright", "hope", "joy",
    "free", "dance", "dancing", "kiss", "field", "fields", "harvest",
  ],
  smoke: [
    "smoke", "haze", "hazy", "fade", "fading", "lost", "memory", "memories",
    "night", "neon", "city", "electric", "blue", "velvet", "violet",
    "purple", "slow", "breath", "whisper", "whispers", "haunt", "haunted",
    "spirit", "soul", "mystery", "trance", "echo", "echoes", "high",
  ],
};

const wordToScenes = new Map();
for (const [scene, words] of Object.entries(lexicon)) {
  for (const w of words) {
    if (!wordToScenes.has(w)) wordToScenes.set(w, []);
    wordToScenes.get(w).push(scene);
  }
}

export const sceneKeys = Object.keys(lexicon);

function emptyScores() {
  return Object.fromEntries(sceneKeys.map((k) => [k, 0]));
}

/** Score a piece of text. Returns { scores, matches } */
export function scoreText(text) {
  const scores = emptyScores();
  const matches = emptyScores();
  for (const k of sceneKeys) matches[k] = [];
  const words = text.toLowerCase().match(/[a-z']+/g) || [];
  for (const raw of words) {
    const w = raw.replace(/'s$/, "").replace(/'/g, "");
    const hits = wordToScenes.get(w);
    if (!hits) continue;
    for (const scene of hits) {
      scores[scene] += 1 / hits.length;
      if (!matches[scene].includes(w)) matches[scene].push(w);
    }
  }
  return { scores, matches };
}

export function bestScene(scores, fallback = "smoke") {
  let best = fallback;
  let bestScore = 0;
  for (const k of sceneKeys) {
    if (scores[k] > bestScore) {
      best = k;
      bestScore = scores[k];
    }
  }
  return best;
}

/** Parse .lrc lyrics. Returns [{ time, text }] sorted, or [] if untimed. */
export function parseLrc(text) {
  const lines = [];
  for (const line of text.split(/\r?\n/)) {
    const stamps = [...line.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    if (stamps.length === 0) continue;
    const lyric = line.replace(/\[[^\]]*\]/g, "").trim();
    for (const m of stamps) {
      lines.push({ time: Number(m[1]) * 60 + Number(m[2]), text: lyric });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

/**
 * Analyse lyrics. For timed lyrics, also returns a timeline of scenes that
 * changes only when a section clearly moves to a different theme.
 */
export function analyseLyrics(text) {
  const overall = scoreText(text);
  const theme = bestScene(overall.scores);
  const timed = parseLrc(text);
  const timeline = [];

  if (timed.length > 0) {
    const windowBefore = 8;
    const windowAfter = 16;
    const minGap = 20;
    let current = theme;
    let lastChange = -Infinity;
    timeline.push({ time: 0, scene: current });
    for (const line of timed) {
      const nearby = timed
        .filter((l) => l.time >= line.time - windowBefore && l.time <= line.time + windowAfter)
        .map((l) => l.text)
        .join(" ");
      const { scores } = scoreText(nearby);
      // A gentle pull towards the song's overall theme keeps changes rare.
      scores[theme] += 0.5;
      const candidate = bestScene(scores, current);
      if (
        candidate !== current &&
        scores[candidate] >= scores[current] + 1 &&
        line.time - lastChange >= minGap
      ) {
        current = candidate;
        if (timeline.length === 1 && line.time < minGap) {
          // The opening lines set the first scene; start the song on it.
          timeline[0].scene = current;
          lastChange = 0;
        } else {
          lastChange = line.time;
          timeline.push({ time: line.time, scene: current });
        }
      }
    }
  }

  return { theme, scores: overall.scores, matches: overall.matches, timeline };
}

export function sceneAt(timeline, t) {
  let scene = timeline.length ? timeline[0].scene : null;
  for (const entry of timeline) {
    if (entry.time <= t) scene = entry.scene;
  }
  return scene;
}
