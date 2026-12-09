/*
 * Colours: every preset's own colours mapped into a palette, chosen by the mood (lyrics
 * first, then the music) or fixed by you in the panel ("colours").
 *
 * This is not a layer over the picture. The engine (visualizer.setPalette) changes the
 * colours inside the preset's last step: each pixel keeps its brightness, and its hue
 * picks a colour from the palette's three, so a preset keeps its shapes, light and
 * colour changes, only in the palette's colours. Changes fade over a few seconds.
 */
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

const palettes = {
  original: { name: "original", colors: null },
  ocean: { name: "ocean", colors: ["#0b3d91", "#1fb5c9", "#8ff0d8"] },
  moonlight: { name: "moonlight", colors: ["#2b3a67", "#8aa4d6", "#e6ecff"] },
  blossom: { name: "blossom", colors: ["#9b5d9e", "#f28fb1", "#ffe3d3"] },
  sunset: { name: "sunset", colors: ["#6a2c91", "#ff5e78", "#ffb347"] },
  forest: { name: "forest", colors: ["#1f6b3a", "#8fbf3f", "#f2c94c"] },
  ember: { name: "ember", colors: ["#9e1b1b", "#ff6a1f", "#ffc94a"] },
  aurora: { name: "aurora", colors: ["#22d39a", "#2fa8ff", "#c04dff"] },
};
for (const p of Object.values(palettes)) if (p.colors) p.rgb = p.colors.map(hex);

// How much of the palette: a little of the preset's own colour stays.
const STRENGTH = 0.9;
const FADE = 3; // seconds

// Mood words (from the word list or from Ollama) to a palette.
const moodPalettes = [
  [/sad|melanchol|lonel|longing|grief|cry|tears|lost|blue|heartbreak|empty|dark/, "moonlight"],
  [/tender|love|romant|warm|gentle|intimate|hope|nostalg/, "blossom"],
  [/calm|peace|serene|dream|quiet|still|soft/, "ocean"],
  [/joy|happy|euphor|playful|fun|bright|summer|free/, "sunset"],
  [/defian|anger|angry|rage|power|intense|fierce|wild|energ/, "ember"],
];

export function createColors(app) {
  const { $ } = app;
  const select = $("colors");
  for (const [k, v] of Object.entries(palettes)) {
    const o = document.createElement("option");
    o.value = k; o.textContent = v.name;
    select.appendChild(o);
  }
  select.value = localStorage.getItem("bc-colors") || "auto";
  if (!select.value) select.value = "auto"; // an old choice that no longer exists
  select.onchange = () => { localStorage.setItem("bc-colors", select.value); update(); };

  // What the mood asks for: the lyrics' mood first, otherwise the music itself.
  function fromMood() {
    const info = app.lyricInfo;
    const words = info && info.feel && info.feel.mood ? info.feel.mood.join(" ").toLowerCase() : "";
    for (const [re, key] of moodPalettes) if (re.test(words)) return key;
    if (!app.audioActive) return "original";
    const { drive, bright } = app.listening.listen;
    if (drive > 0.7) return "aurora";
    if (drive < 0.35) return bright < 0.3 ? "moonlight" : "ocean";
    return "original";
  }

  // What is shown now, fading towards the chosen palette.
  const now = { colors: [[1, 1, 1], [1, 1, 1], [1, 1, 1]], amount: 0 };
  let shown = null;
  let last = 0;
  let fading = false;

  function step(t) {
    const dt = last ? Math.min(0.1, (t - last) / 1000) : 0;
    last = t;
    const target = palettes[shown];
    const k = 1 - Math.exp((-3 * dt) / FADE);
    let done;
    if (!target.rgb) {
      now.amount += (0 - now.amount) * k;
      done = now.amount < 0.002;
      if (done) now.amount = 0;
    } else {
      // From the original, the palette fades in already in its own colours.
      if (now.amount < 0.002) now.colors = target.rgb.map((c) => c.slice());
      now.amount += (STRENGTH - now.amount) * k;
      let far = Math.abs(STRENGTH - now.amount);
      now.colors.forEach((c, i) => c.forEach((v, j) => {
        c[j] = v + (target.rgb[i][j] - v) * k;
        far = Math.max(far, Math.abs(target.rgb[i][j] - c[j]));
      }));
      done = far < 0.002;
    }
    apply();
    if (done) { fading = false; last = 0; } else requestAnimationFrame(step);
  }

  function apply() {
    if (app.visualizer) app.visualizer.setPalette(now.amount > 0 ? now : null);
  }

  function update() {
    const auto = select.value === "auto";
    const key = auto ? fromMood() : select.value;
    select.options[0].textContent = auto ? `by mood · ${palettes[key].name}` : "by mood";
    apply(); // also covers a visualizer made since the last change
    if (key === shown) return;
    shown = key;
    if (!fading) { fading = true; requestAnimationFrame(step); }
  }
  setInterval(update, 1000);
  update();

  return { update, palettes, current: () => shown, now: () => now };
}
