/*
 * Optional: let a local AI (Ollama, https://ollama.com) read the lyrics.
 * It understands metaphors that word matching misses ("you're my sunshine" → golden light,
 * "I'm falling apart" → spirals) and marks the lines with a strong picture.
 * Everything stays on your computer. If Ollama isn't running, the page uses word matching.
 */
const HOST = "http://localhost:11434";
const PREFERRED = ["llama3.1:8b", "qwen2.5:7b", "qwen3:8b", "gemma3:4b", "mistral:7b", "llama3.2:3b"];

const TAG_HELP = `orb (moon, sun, eyes, circles), fire, water, space (stars, sky, night),
tunnel (moving through, falling, roads, speed), spiral (dizziness, madness, hypnosis),
smoke (dreams, haze, ghosts, memories), organic (bodies, living flowing shapes), flower,
forest, geometric (cities, machines, neon, glass), sparks (glitter, fireworks, shine),
golden (sunlight, warmth)`;

async function withTimeout(promise, ms) {
  let timer;
  const t = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error("timeout")), ms); });
  try { return await Promise.race([promise, t]); } finally { clearTimeout(timer); }
}

/** The model to use, or null if Ollama isn't reachable or has no models. */
export async function findModel() {
  try {
    const res = await withTimeout(fetch(`${HOST}/api/tags`), 1500);
    if (!res.ok) return null;
    const names = ((await res.json()).models || []).map((m) => m.name);
    if (!names.length) return null;
    for (const want of PREFERRED) {
      const hit = names.find((n) => n === want || n === `${want}:latest` || n.startsWith(want));
      if (hit) return hit;
    }
    return names[0];
  } catch {
    return null;
  }
}

/**
 * Ask the model about the lyrics. lines: [string] (numbered from 0).
 * Returns { tags: {tag: 0..3}, motion, bright, mood: [string], cues: {lineIndex: tag} } or null.
 */
export async function readWithOllama(model, lines, validTags) {
  const shown = lines.slice(0, 160).map((l, i) => `${i + 1}: ${l}`).join("\n");
  const prompt = `You choose visuals for a music visualizer from song lyrics.
Picture tags you may use: ${TAG_HELP}.
Read the lyrics, including metaphors and the feeling between the lines.
Answer with JSON only, in this shape:
{"mood": ["one or two words"], "motion": 0.0-1.0 (0 calm and slow, 1 wild and fast),
 "bright": 0.0-1.0 (0 dark, 1 bright), "tags": {"tag": weight 0-3},
 "lines": {"line number": "tag"}}
In "lines", list only the lines with a strong picture (at most one in four lines).

Lyrics:
${shown}`;
  try {
    const res = await withTimeout(fetch(`${HOST}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model, stream: false, format: "json",
        options: { temperature: 0.3 },
        messages: [{ role: "user", content: prompt }],
      }),
    }), 120000);
    if (!res.ok) return null;
    const raw = (await res.json()).message?.content || "";
    const j = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
    const clamp = (v, d) => (typeof v === "number" && isFinite(v) ? Math.min(1, Math.max(0, v)) : d);
    const tags = {};
    for (const [k, v] of Object.entries(j.tags || {})) {
      const key = k.toLowerCase().trim();
      if (validTags.includes(key) && Number(v) > 0) tags[key] = Math.min(3, Number(v));
    }
    const cues = {};
    for (const [k, v] of Object.entries(j.lines || {})) {
      const i = parseInt(k, 10) - 1;
      const tag = String(v).toLowerCase().trim();
      if (i >= 0 && i < lines.length && validTags.includes(tag)) cues[i] = tag;
    }
    const mood = (Array.isArray(j.mood) ? j.mood : [j.mood]).filter(Boolean).map(String).slice(0, 2);
    return { tags, motion: clamp(j.motion, 0.5), bright: clamp(j.bright, 0.5), mood, cues };
  } catch {
    return null;
  }
}
