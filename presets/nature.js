/*
 * Nature presets for butterchurn: fluid, organic scenes that move with the music.
 *
 * Each scene is a feedback flow field. Every frame the previous image is
 * carried along a curling current (like ink in a stream) and fresh colour
 * from a drifting noise field is blended in. The music drives it:
 *   - overall loudness sets how fast the current runs and how much glows
 *   - bass hits surge light outward and kick the current
 *   - mids bloom accent colours and push the colours to drift
 *   - treble adds glints; the threads are drawn from the live waveform
 *
 * buildPreset(sceneKey, { intensity }) makes a variant; intensity (about
 * 0.6 calm .. 1.4 fierce) scales how strongly everything reacts.
 */

const header = `
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
             mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = m * p;
    a *= 0.5;
  }
  return v;
}
// Rotate hue (YIQ space); keeps brightness.
vec3 hueShift(vec3 c, float a) {
  const mat3 toYIQ = mat3(0.299, 0.596, 0.211, 0.587, -0.274, -0.523, 0.114, -0.322, 0.312);
  const mat3 toRGB = mat3(1.0, 1.0, 1.0, 0.956, -0.272, -1.106, 0.621, -0.647, 1.703);
  vec3 yiq = toYIQ * c;
  float cs = cos(a);
  float sn = sin(a);
  yiq.yz = mat2(cs, sn, -sn, cs) * yiq.yz;
  return toRGB * yiq;
}
`;

const vec3 = (c) => `vec3(${c.map((x) => x.toFixed(3)).join(", ")})`;
const f3 = (x) => x.toFixed(3);

function sceneHeader(s, intensity) {
  return `
const vec3 C0 = ${vec3(s.colors[0])};
const vec3 C1 = ${vec3(s.colors[1])};
const vec3 C2 = ${vec3(s.colors[2])};
const vec3 C3 = ${vec3(s.colors[3])};
const vec3 ACCENT = ${vec3(s.accent)};
const vec3 LIGHT = ${vec3(s.light)};
const float SCALE = ${f3(s.scale)};
const vec2 DRIFT = vec2(${f3(s.drift[0])}, ${f3(s.drift[1])});
const float AURORA = ${f3(s.aurora)};
const float BEAMS = ${f3(s.beams)};
const float STARS = ${f3(s.stars)};
const float HUE_RANGE = ${f3(s.hueRange)};
#define MOOD q7
${header}
vec3 pal(float x) {
  x = clamp(x, 0.0, 1.0);
  vec3 c = mix(C0, C1, smoothstep(0.0, 0.45, x));
  c = mix(c, C2, smoothstep(0.40, 0.72, x));
  c = mix(c, C3, smoothstep(0.70, 1.0, x));
  return c;
}
`;
}

// q1 energy, q2 flow clock, q3 treble sparkle, q4 bass pulse, q5 mid bloom, q6 colour drift
const warpBody = `
shader_body {
  float t = q2;
  float e = q1;
  float pulse = q4;
  float bloom = q5;
  vec2 p = (uv_orig - 0.5) * vec2(texsize.x / texsize.y, 1.0) * SCALE;

  // Domain-warped noise: soft, organic, never symmetric.
  vec2 w = vec2(fbm(p + vec2(0.0, 0.13 * t)),
                fbm(p + vec2(5.2, 1.3) - 0.11 * t));
  vec2 q = p + 1.8 * w + vec2(0.05 * t, -0.03 * t);
  float n = fbm(q);

  // Curl of the noise: a swirling current.
  float nx = fbm(q + vec2(0.03, 0.0)) - n;
  float ny = fbm(q + vec2(0.0, 0.03)) - n;
  vec2 flow = vec2(ny, -nx) / 0.03;

  // Louder music runs the current faster; bass hits kick it and breathe outward.
  vec2 d = uv_orig - 0.5;
  float speed = (1.0 + 2.2 * e + 5.0 * pulse) * MOOD;
  vec2 src = uv_orig - flow * texsize.zw * speed
                     - DRIFT * texsize.zw * (0.6 + e)
                     - d * 0.010 * pulse * MOOD;
  vec3 prev = texture(sampler_main, src).rgb;

  // More of the field glows when the music is full.
  float glow = smoothstep(0.44 - 0.08 * min(e, 1.5) * MOOD, 0.86, n);
  vec3 col = pal(glow);

  // Accent blossoms open with the mids.
  float n2 = fbm(q * 1.7 + vec2(3.1, 7.7) + 0.15 * t);
  float acc = smoothstep(0.64 - 0.14 * bloom * MOOD, 0.86, n2);
  col = mix(col, ACCENT, acc * 0.75);

  // Colours drift around the scene's palette, quicker when the mids are busy.
  col = max(hueShift(col, HUE_RANGE * sin(q6)), 0.0);

  // Optional aurora: a wandering ribbon of light across the sky.
  float ribbonY = 0.36 + 0.12 * sin(p.x * 0.7 + 0.09 * t) + 0.10 * (w.x - 0.5);
  float ribbon = exp(-pow((uv_orig.y - ribbonY) * (4.5 - 1.5 * pulse), 2.0));
  col = mix(col, mix(C0, col, ribbon), AURORA);

  col *= (0.25 + 0.75 * glow + 0.45 * acc) * (0.7 + 0.22 * min(e, 1.5) + 0.55 * pulse * MOOD);

  // Fresh colour flows in faster on beats; old colour is carried and smeared.
  float inject = 0.045 + 0.10 * pulse;
  ret = mix(prev * 0.988, col, inject);
}
`;

const compBody = `
shader_body {
  vec3 c = texture(sampler_main, uv).rgb;
  vec3 bl = texture(sampler_blur2, uv).rgb * scale2 + bias2;

  // Bloom that surges with each beat.
  c = mix(c, bl, 0.2) + bl * (0.2 + 0.2 * min(q1, 1.5) + 0.7 * q4 * MOOD);

  // Light filtering through leaves or water.
  float b = pow(max(0.0, sin((uv.x * 0.8 - uv.y * 0.5) * 7.0 + 0.12 * q2)), 8.0);
  c += LIGHT * b * BEAMS * (0.5 + 0.6 * q1 + 0.8 * q4) * smoothstep(1.0, 0.0, uv.y);

  // Treble: soft, round sparks drifting upward over the bright areas.
  float lum = dot(c, vec3(0.3, 0.5, 0.2));
  vec2 sp = uv * vec2(texsize.x / texsize.y, 1.0) * 26.0 + vec2(0.0, q2 * 0.35);
  vec2 sid = floor(sp);
  vec2 so = fract(sp) - 0.5 - (vec2(hash12(sid), hash12(sid + 4.7)) - 0.5) * 0.6;
  float spark = smoothstep(0.09, 0.0, length(so)) * step(0.88, hash12(sid + 9.1));
  float sparkle = 0.5 + 0.5 * sin(q2 * 2.0 + hash12(sid + 2.2) * 40.0);
  c += LIGHT * spark * sparkle * smoothstep(0.3, 0.65, lum) * (0.1 + 0.9 * q3);
  c += LIGHT * smoothstep(0.5, 0.85, lum) * 0.15 * q3;

  // Slowly twinkling stars in the dark (night scene).
  vec2 cell = floor(uv * texsize.xy / 2.5);
  float s = hash12(cell);
  float twinkle = 0.55 + 0.45 * sin(q2 * 0.8 + s * 400.0);
  c += vec3(0.85, 0.9, 1.0) * STARS * step(0.9985, s) * twinkle * (1.0 + q3)
       * (1.0 - smoothstep(0.02, 0.2, lum));

  // Richer colour when the music is full.
  float l = dot(c, vec3(0.3, 0.5, 0.2));
  c = mix(vec3(l), c, 1.05 + 0.25 * min(q1, 1.5));

  // Gentle vignette.
  c *= 1.0 - 0.5 * pow(rad * 1.25, 2.5);
  ret = c;
}
`;

function frameEqs(scene, intensity) {
  return [
    "var f = Math.max(15, a.fps || 30);",
    "var k = 30 / f;",
    "var lvl = Math.min(3, (a.bass + a.mid + a.treb) / 3);",
    // The page's beat tracker (presets/musicSense.js) when it runs: beats predicted on the
    // tempo and fired early by the capture delay, and the real size of this part of the song.
    "var M = typeof window !== 'undefined' ? window.__music : null;",
    "if (M && M.live !== undefined) {",
    "  a.pulse = M.pulse;",
    "  var target = (0.3 + 1.1 * M.energy) * (0.85 + 0.15 * Math.min(2, lvl));",
    "  a.e = a.e + (target - a.e) * Math.min(1, 0.1 * k);",
    "  a.moodS = a.moodS + ((M.mood || 1) - a.moodS) * Math.min(1, 0.03 * k);",
    "} else {",
    // On its own: energy relative to the last few seconds, and bass jumps as beats.
    "  a.e = a.e + (lvl - a.e) * Math.min(1, 0.18 * k);",
    "  a.bavg = a.bavg + (a.bass - a.bavg) * Math.min(1, 0.07 * k);",
    "  var hit = Math.max(0, a.bass - a.bavg * 1.12);",
    "  a.pulse = Math.max(a.pulse * Math.pow(0.8, k), Math.min(1.3, hit * 1.2));",
    `  a.moodS = ${f3(intensity)};`,
    "}",
    "a.mavg = a.mavg + (a.mid - a.mavg) * Math.min(1, 0.07 * k);",
    "a.mp = Math.max(a.mp * Math.pow(0.93, k), Math.min(1.4, Math.max(0, a.mid - a.mavg * 1.05) * 1.6 + Math.max(0, a.mid_att - 1) * 0.6));",
    "a.tp = Math.max(a.tp * Math.pow(0.85, k), Math.min(1.4, Math.max(0, a.treb - 1.05) * 1.5));",
    "a.ft = a.ft + (0.25 + 1.1 * a.e + 1.6 * a.pulse) * a.moodS / f;",
    `a.hue = a.hue + (0.06 + 0.5 * a.mp + 0.12 * a.e) * ${f3(scene.hueSpeed)} / f;`,
    "a.q1 = a.e; a.q2 = a.ft; a.q3 = a.tp; a.q4 = a.pulse; a.q5 = a.mp; a.q6 = a.hue; a.q7 = a.moodS;",
    "a.zoom = 1; a.warp = 0; a.decay = 1;",
  ].join("\n");
}

// Strands drawn from the live waveform: they dance with the sound, and the
// current carries what they leave behind into smoke.
function makeThread(scene, k, intensity) {
  const [r, g, b] = scene.thread;
  const ph = (k * 2.1).toFixed(2);
  const dir = k % 2 === 0 ? 1 : -1;
  const amp = (0.28 * intensity).toFixed(3);
  return {
    baseVals: {
      enabled: 1, samples: 200, sep: 0, scaling: 1, smoothing: 0.8,
      spectrum: 0, usedots: 0, thick: 0, additive: 1,
      r, g, b, a: scene.threadAlpha,
    },
    init_eqs_str: "",
    frame_eqs_str: "",
    point_eqs_str: [
      "var t = a.q2;",
      "var s = a.sample;",
      `a.x = 0.5 + ${dir} * (s - 0.5) * (0.8 + 0.1 * Math.sin(t * 0.07 + ${ph}))`,
      `  + 0.08 * Math.sin(s * 4.0 + t * 0.21 + ${ph});`,
      `a.y = 0.5 + 0.2 * Math.sin(s * 3.1 + t * 0.13 + ${ph})`,
      `  + 0.05 * Math.sin(s * 9.0 - t * 0.33 + ${ph})`,
      `  + ${amp} * a.value${(k % 2) + 1} * (0.6 + 0.8 * a.q4);`,
      "var fade = Math.sin(s * Math.PI);",
      `a.a = ${scene.threadAlpha} * fade * Math.min(1, 0.3 + 0.3 * a.q1 + 0.6 * a.q4);`,
    ].join("\n"),
  };
}

export const scenes = {
  forest: {
    name: "Forest Stream",
    colors: [[0.0, 0.02, 0.01], [0.05, 0.22, 0.10], [0.22, 0.55, 0.28], [0.75, 0.88, 0.50]],
    accent: [0.95, 0.55, 0.75], // blossoms
    light: [1.0, 0.9, 0.6],
    scale: 2.6, drift: [0.6, 0.25], aurora: 0, beams: 0.1, stars: 0,
    hueRange: 0.18, hueSpeed: 1,
    thread: [0.8, 1.0, 0.6], threadAlpha: 0.5, threads: 2,
  },
  water: {
    name: "Deep Water",
    colors: [[0.0, 0.03, 0.08], [0.03, 0.22, 0.38], [0.12, 0.55, 0.65], [0.80, 0.95, 0.95]],
    accent: [1.0, 0.55, 0.45], // coral
    light: [0.75, 0.95, 1.0],
    scale: 2.2, drift: [0.9, 0.0], aurora: 0, beams: 0.08, stars: 0,
    hueRange: 0.22, hueSpeed: 1,
    thread: [0.6, 0.95, 1.0], threadAlpha: 0.5, threads: 2,
  },
  night: {
    name: "Northern Lights",
    colors: [[0.0, 0.01, 0.05], [0.04, 0.32, 0.26], [0.25, 0.85, 0.55], [0.70, 0.50, 0.95]],
    accent: [1.0, 0.40, 0.70], // pink aurora fringe
    light: [0.7, 1.0, 0.85],
    scale: 1.8, drift: [0.3, -0.5], aurora: 1, beams: 0, stars: 1,
    hueRange: 0.3, hueSpeed: 1,
    thread: [0.75, 0.6, 1.0], threadAlpha: 0.4, threads: 1,
  },
  golden: {
    name: "Golden Meadow",
    colors: [[0.06, 0.02, 0.02], [0.50, 0.22, 0.06], [0.95, 0.62, 0.20], [1.0, 0.93, 0.72]],
    accent: [0.85, 0.35, 0.75], // wildflowers
    light: [1.0, 0.85, 0.55],
    scale: 2.4, drift: [0.5, 0.4], aurora: 0, beams: 0.12, stars: 0,
    hueRange: 0.2, hueSpeed: 1,
    thread: [1.0, 0.8, 0.5], threadAlpha: 0.5, threads: 2,
  },
  smoke: {
    name: "Midnight Smoke",
    colors: [[0.0, 0.0, 0.02], [0.03, 0.04, 0.35], [0.10, 0.18, 0.95], [0.50, 0.65, 1.0]],
    accent: [0.90, 0.20, 0.95], // violet
    light: [0.6, 0.5, 1.0],
    scale: 2.0, drift: [0.0, 0.0], aurora: 0, beams: 0, stars: 0,
    hueRange: 0.4, hueSpeed: 1.2,
    thread: [0.9, 0.3, 1.0], threadAlpha: 0.45, threads: 2,
  },
  video: {
    name: "Your Video",
    kind: "video",
    hueSpeed: 1,
  },
  ember: {
    name: "Ember Bloom",
    colors: [[0.03, 0.0, 0.01], [0.45, 0.04, 0.05], [1.0, 0.38, 0.08], [1.0, 0.88, 0.45]],
    accent: [1.0, 0.25, 0.65], // hot pink
    light: [1.0, 0.75, 0.45],
    scale: 2.3, drift: [0.0, 1.2], aurora: 0, beams: 0, stars: 0,
    hueRange: 0.25, hueSpeed: 1.4,
    thread: [1.0, 0.6, 0.3], threadAlpha: 0.45, threads: 2,
  },
};


// ---------------------------------------------------------------------------
// Your Video: real footage, moved by the music. The page plays a video file
// and hands it to butterchurn as a texture (sampler_video). The picture stays
// natural; the music makes it breathe, ripple, glow and leave soft trails.
// ---------------------------------------------------------------------------

function videoHeader(intensity, videoAspect) {
  return `
uniform sampler2D sampler_video;
#define MOOD q7
const float VIDEO_ASPECT = ${f3(videoAspect)};
${header}
// Fill the screen with the video without stretching it (crop the overflow).
vec2 cover(vec2 uv) {
  float a = texsize.x / texsize.y;
  vec2 c = uv - 0.5;
  if (a > VIDEO_ASPECT) c.y *= VIDEO_ASPECT / a; else c.x *= a / VIDEO_ASPECT;
  return c + 0.5;
}
float lumOf(vec3 c) { return dot(c, vec3(0.3, 0.5, 0.2)); }
// How much a pixel stands out from its surroundings: finds the subjects
// (jellies, flowers, faces...) in any video, so the background can stay calm.
float standout(vec2 uv, vec3 v) {
  vec3 bg = (texture(sampler_video, cover(uv + vec2(0.09, 0.0))).rgb +
             texture(sampler_video, cover(uv - vec2(0.09, 0.0))).rgb +
             texture(sampler_video, cover(uv + vec2(0.0, 0.12))).rgb +
             texture(sampler_video, cover(uv - vec2(0.0, 0.12))).rgb) * 0.25;
  return max(lumOf(v) - lumOf(bg), 0.0) * 1.5 + length(v - bg) * 0.5;
}
`;
}

// Each style is a warp shader (builds the new frame from the last one plus the
// video) and how much glow the comp adds. q1 energy, q2 clock, q3 treble,
// q4 beat pulse, q5 mids, q6 colour drift.
const videoKey = `
  vec3 v = texture(sampler_video, cover(uv_orig)).rgb;
  float lum = dot(v, vec3(0.3, 0.5, 0.2));
`;

export const videoStyles = {
  natural: {
    name: "Natural",
    glow: 0.35,
    warp: `
  float e = min(q1, 1.6);
  vec2 c = uv_orig - 0.5;
  float zoom = 1.0 - 0.03 * q4 * MOOD - 0.012 * e;
  vec2 p = uv_orig * 3.0;
  vec2 rip = vec2(fbm(p + vec2(0.0, 0.15 * q2)), fbm(p + vec2(4.3, -0.12 * q2))) - 0.5;
  vec2 vuv = 0.5 + c * zoom + rip * (0.004 + 0.008 * e + 0.012 * q4) * MOOD;
  vec3 v = texture(sampler_video, cover(vuv)).rgb;
  v *= 0.97 + 0.05 * e + 0.12 * q4 * MOOD;
  v = mix(v, v * vec3(1.06, 0.98, 1.01), clamp(q5, 0.0, 1.0) * 0.5);
  vec3 prev = texture(sampler_main, 0.5 + c * 0.996).rgb;
  ret = mix(prev, v, 0.7);`,
  },

  echo: {
    name: "Dream Echo",
    glow: 0.9,
    warp: `${videoKey}
  // The last frame, drifting outward and turning slowly: a tunnel of echoes.
  vec2 c = uv_orig - 0.5;
  float spin = (0.002 + 0.006 * q5) * sin(q2 * 0.05);
  float z = 0.994 - 0.012 * q4 * MOOD - 0.003 * min(q1, 1.5);
  vec2 pc = mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * c * z;
  vec3 prev = texture(sampler_main, 0.5 + pc).rgb;
  // Echoes change colour as they fly outward, and fade.
  prev = max(hueShift(prev, 0.02 + 0.05 * q5), 0.0) * (0.94 + 0.03 * q4);
  // Lighten blend: the live video, with brighter echoes of the creatures over it.
  ret = max(v * (1.0 + 0.25 * q4 * MOOD), prev);`,
  },

  smoke: {
    name: "Liquid Smoke",
    glow: 0.8,
    warp: `${videoKey}
  // A swirling current carries the last frame along: the creatures melt into smoke.
  vec2 p = (uv_orig - 0.5) * vec2(texsize.x / texsize.y, 1.0) * 2.2;
  vec2 w = vec2(fbm(p + vec2(0.0, 0.13 * q2)), fbm(p + vec2(5.2, 1.3) - 0.11 * q2));
  vec2 q = p + 1.8 * w;
  float n = fbm(q);
  vec2 flow = vec2(fbm(q + vec2(0.0, 0.03)) - n, -(fbm(q + vec2(0.03, 0.0)) - n)) / 0.03;
  float speed = (2.0 + 4.0 * min(q1, 1.5) + 9.0 * q4) * MOOD;
  vec3 prev = texture(sampler_main, uv_orig - flow * texsize.zw * speed + vec2(0.0, 0.6) * texsize.zw).rgb;
  prev = max(hueShift(prev, 0.01 + 0.03 * q5), 0.0) * 0.985;
  float key = smoothstep(0.1, 0.5, standout(uv_orig, v));
  ret = mix(prev, v, 0.05 + 0.3 * key + 0.1 * q4);`,
  },

  neon: {
    name: "Neon Outline",
    glow: 1.2,
    warp: `
  // Edges of the video, drawn as glowing lines that leave echoes behind.
  vec2 d = texsize.zw * 1.5;
  float l  = dot(texture(sampler_video, cover(uv_orig)).rgb, vec3(0.3, 0.5, 0.2));
  float lx = dot(texture(sampler_video, cover(uv_orig + vec2(d.x, 0.0))).rgb, vec3(0.3, 0.5, 0.2));
  float ly = dot(texture(sampler_video, cover(uv_orig + vec2(0.0, d.y))).rgb, vec3(0.3, 0.5, 0.2));
  float edge = smoothstep(0.02, 0.12, length(vec2(lx - l, ly - l)));
  // Line colour drifts around the colour wheel, faster with the mids.
  float h = q6 * 0.6 + uv_orig.y * 1.5;
  vec3 neon = 0.6 + 0.4 * cos(6.2831 * (vec3(0.0, 0.33, 0.67) + h));
  vec2 c = uv_orig - 0.5;
  vec3 prev = texture(sampler_main, 0.5 + c * (0.99 - 0.015 * q4 * MOOD)).rgb * 0.9;
  ret = prev + neon * edge * (0.5 + 0.5 * min(q1, 1.5) + 1.2 * q4 * MOOD) + vec3(0.0, 0.01, 0.03) * l;`,
  },

  biolum: {
    name: "Bioluminescence",
    glow: 1.0,
    warp: `${videoKey}
  // What stands out becomes deep-sea light: dark → indigo → cyan → magenta → white.
  float x = clamp(standout(uv_orig, v) * (0.9 + 0.4 * min(q1, 1.5) + 0.7 * q4 * MOOD), 0.0, 1.2);
  vec3 col = mix(vec3(0.0, 0.0, 0.03), vec3(0.08, 0.05, 0.45), smoothstep(0.05, 0.3, x));
  col = mix(col, vec3(0.0, 0.85, 0.9), smoothstep(0.3, 0.55, x));
  col = mix(col, vec3(0.95, 0.25, 0.85), smoothstep(0.55, 0.8, x));
  col = mix(col, vec3(1.0, 0.95, 1.0), smoothstep(0.8, 1.1, x));
  col = max(hueShift(col, 0.6 * sin(q6 * 0.7)), 0.0);
  // Glowing trails drift slowly upward.
  vec3 prev = texture(sampler_main, uv_orig + vec2(0.0, 0.0012)).rgb * 0.93;
  ret = max(prev, col);`,
  },

  ripple: {
    name: "Ripple Pool",
    glow: 0.6,
    warp: `
  // Rings travel outward from the centre; beats make them strong.
  vec2 c = (uv_orig - 0.5) * vec2(texsize.x / texsize.y, 1.0);
  float r = length(c);
  vec2 dir = c / max(r, 0.001);
  float wave = sin(r * 38.0 - q2 * 9.0) * exp(-r * 1.5);
  float amp = (0.002 + 0.004 * min(q1, 1.5) + 0.02 * q4 * MOOD);
  vec2 off = dir * wave * amp / vec2(texsize.x / texsize.y, 1.0);
  // Colours split apart on hits, like light through water.
  vec2 ca = off * (1.0 + 6.0 * q4);
  vec3 v;
  v.r = texture(sampler_video, cover(uv_orig + off + ca)).r;
  v.g = texture(sampler_video, cover(uv_orig + off)).g;
  v.b = texture(sampler_video, cover(uv_orig + off - ca)).b;
  v *= 1.0 + 0.3 * wave * q4;
  vec3 prev = texture(sampler_main, uv_orig).rgb;
  ret = mix(prev, v, 0.85);`,
  },

  kaleido: {
    name: "Kaleidoscope",
    glow: 0.7,
    warp: `
  // Fold the picture into six mirrored slices that turn slowly and breathe on beats.
  float a = texsize.x / texsize.y;
  vec2 P = (uv_orig - 0.5) * vec2(a, 1.0);
  float r = length(P) * (0.9 - 0.12 * q4 * MOOD);
  float theta = atan(P.y, P.x) + q2 * 0.04;
  float seg = 6.2831 / 6.0;
  theta = abs(mod(theta, seg) - seg * 0.5);
  vec2 K = r * vec2(cos(theta), sin(theta));
  vec2 pan = 0.12 * vec2(sin(q2 * 0.031), cos(q2 * 0.023));
  vec2 kuv = clamp(vec2(0.35, 0.4) + K * 0.6 / vec2(a, 1.0) + pan, 0.02, 0.98);
  vec3 v = texture(sampler_video, cover(kuv)).rgb;
  v = max(hueShift(v, 0.3 * sin(q6 * 0.5)), 0.0) * (0.92 + 0.1 * min(q1, 1.5) + 0.2 * q4 * MOOD);
  vec3 prev = texture(sampler_main, 0.5 + (uv_orig - 0.5) * 0.99).rgb;
  ret = mix(prev, v, 0.45);`,
  },
};

function videoWarpFor(style) {
  return `
shader_body {
${videoStyles[style].warp}
}
`;
}

function videoCompFor(style) {
  return `
shader_body {
  vec3 c = texture(sampler_main, uv).rgb;
  vec3 bl = texture(sampler_blur2, uv).rgb * scale2 + bias2;
  // Glow from the bright parts, swelling on beats.
  c += max(bl - 0.5, 0.0) * ${f3(videoStyles[style].glow)} * (0.3 + 0.2 * min(q1, 1.5) + 0.8 * q4 * MOOD);
  c *= 1.0 - 0.25 * pow(rad * 1.2, 3.0);
  ret = c;
}
`;
}

export function buildPreset(sceneKey, { intensity = 1, videoAspect = 16 / 9, style = "echo" } = {}) {
  const scene = scenes[sceneKey];
  const isVideo = scene.kind === "video";
  let h;
  if (isVideo) h = videoHeader(intensity, videoAspect);
  else h = sceneHeader(scene, intensity);
  return {
    baseVals: {
      decay: 1.0, gammaadj: 1.0, zoom: 1.0, warp: 0.0,
      wave_a: 0.0, wave_mode: 0.0, echo_alpha: 0.0, darken_center: 0.0,
      wrap: 1.0, ob_size: 0.0, ib_size: 0.0, mv_a: 0.0,
    },
    shapes: [],
    waves: isVideo ? [] : Array.from({ length: scene.threads }, (_, k) => makeThread(scene, k, intensity)),
    init_eqs_str: "a.e = 1; a.bavg = 1; a.mavg = 1; a.pulse = 0; a.mp = 0; a.tp = 0; a.ft = 0; a.hue = 0; a.moodS = 1;",
    frame_eqs_str: frameEqs(scene, intensity),
    pixel_eqs_str: "",
    warp: h + (isVideo ? videoWarpFor(style) : warpBody),
    comp: h + (isVideo ? videoCompFor(style) : compBody),
  };
}

const presets = {};
for (const key of Object.keys(scenes)) {
  if (scenes[key].kind !== "video") presets[key] = buildPreset(key);
}

export default presets;
