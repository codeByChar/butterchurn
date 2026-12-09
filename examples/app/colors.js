/*
 * Colours: a soft grade over the whole picture, chosen by the mood (lyrics first, then
 * the music) or fixed by you in the panel ("colours").
 *
 * Saturation, brightness and contrast are a CSS filter on the canvas; warm or cool is a
 * tinted layer above it, blended with soft light. Both run on the graphics card and
 * change smoothly over a few seconds.
 */
const looks = {
  natural: { name: "natural", sat: 1, bright: 1, contrast: 1, tint: null, amount: 0 },
  warm: { name: "warm", sat: 1.05, bright: 1, contrast: 1, tint: "#ff9440", amount: 0.38 },
  cool: { name: "cool", sat: 0.95, bright: 0.97, contrast: 1, tint: "#3f7dff", amount: 0.38 },
  soft: { name: "soft & warm", sat: 0.82, bright: 1.03, contrast: 0.95, tint: "#ffb070", amount: 0.22 },
  pastel: { name: "pastel", sat: 0.62, bright: 1.08, contrast: 0.88, tint: "#ffd0e0", amount: 0.2 },
  muted: { name: "muted", sat: 0.55, bright: 0.92, contrast: 0.95, tint: "#7f9cc0", amount: 0.15 },
  vivid: { name: "vivid", sat: 1.35, bright: 1, contrast: 1.06, tint: null, amount: 0 },
};

// Mood words (from the word list or from Ollama) to a look.
const moodLooks = [
  [/sad|melanchol|lonel|longing|grief|cry|tears|lost|blue|heartbreak|empty|dark/, "cool"],
  [/tender|love|romant|warm|gentle|intimate|hope|nostalg/, "soft"],
  [/calm|peace|serene|dream|quiet|still|soft/, "pastel"],
  [/joy|happy|euphor|playful|fun|bright|summer|free/, "warm"],
  [/defian|anger|angry|rage|power|intense|fierce|wild|energ/, "vivid"],
];

export function createColors(app) {
  const { $ } = app;
  const canvas = $("canvas");
  const tint = $("tint");
  const select = $("colors");
  for (const [k, v] of Object.entries(looks)) {
    const o = document.createElement("option");
    o.value = k; o.textContent = v.name;
    select.appendChild(o);
  }
  select.value = localStorage.getItem("bc-colors") || "auto";
  if (!select.value) select.value = "auto";
  select.onchange = () => { localStorage.setItem("bc-colors", select.value); update(); };

  // What the mood asks for: the lyrics' mood first, otherwise the music itself.
  function fromMood() {
    const info = app.lyricInfo;
    const words = info && info.feel && info.feel.mood ? info.feel.mood.join(" ").toLowerCase() : "";
    for (const [re, look] of moodLooks) if (re.test(words)) return look;
    if (!app.audioActive) return "natural";
    const { drive, bright } = app.listening.listen;
    if (drive > 0.7) return "vivid";
    if (drive < 0.35) return bright < 0.3 ? "soft" : "pastel";
    return "natural";
  }

  let shown = null;
  function update() {
    const auto = select.value === "auto";
    const key = auto ? fromMood() : select.value;
    select.options[0].textContent = auto ? `by mood · ${looks[key].name}` : "by mood";
    if (key === shown) return;
    shown = key;
    const l = looks[key];
    canvas.style.filter = key === "natural" ? "" : `saturate(${l.sat}) brightness(${l.bright}) contrast(${l.contrast})`;
    tint.style.backgroundColor = l.tint || "transparent";
    tint.style.opacity = l.tint ? l.amount : 0;
  }
  setInterval(update, 1000);
  update();

  return { update, looks, current: () => shown };
}
