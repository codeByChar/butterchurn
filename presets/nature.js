/*
 * Nature presets: slow, fluid scenes for butterchurn.
 *
 * Each scene is a feedback flow field: every frame, the previous image is
 * gently carried along a curling current (like ink in a stream) and a little
 * fresh colour from a slowly drifting noise field is blended in. Music only
 * nudges things: louder passages make the current flow a bit faster and the
 * light a bit warmer; nothing jumps or flashes.
 */

// Shared GLSL helpers (placed before main() in both shaders).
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
`;

const vec3 = (c) => `vec3(${c.map((x) => x.toFixed(3)).join(", ")})`;

function sceneHeader(s) {
  return `
const vec3 C0 = ${vec3(s.colors[0])};
const vec3 C1 = ${vec3(s.colors[1])};
const vec3 C2 = ${vec3(s.colors[2])};
const vec3 C3 = ${vec3(s.colors[3])};
const vec3 LIGHT = ${vec3(s.light)};
const float SCALE = ${s.scale.toFixed(3)};
const vec2 DRIFT = vec2(${s.drift[0].toFixed(3)}, ${s.drift[1].toFixed(3)});
const float AURORA = ${s.aurora.toFixed(3)};
const float BEAMS = ${s.beams.toFixed(3)};
const float STARS = ${s.stars.toFixed(3)};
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

// q1 = smoothed energy, q2 = flow clock, q3 = smoothed treble ("sparkle")
const warpBody = `
shader_body {
  float t = q2;
  float e = q1;
  vec2 p = (uv_orig - 0.5) * vec2(texsize.x / texsize.y, 1.0) * SCALE;

  // Domain-warped noise: soft, organic, never symmetric.
  vec2 w = vec2(fbm(p + vec2(0.0, 0.13 * t)),
                fbm(p + vec2(5.2, 1.3) - 0.11 * t));
  vec2 q = p + 1.8 * w + vec2(0.05 * t, -0.03 * t);
  float n = fbm(q);

  // Curl of the noise gives a swirling, incompressible current.
  float nx = fbm(q + vec2(0.03, 0.0)) - n;
  float ny = fbm(q + vec2(0.0, 0.03)) - n;
  vec2 flow = vec2(ny, -nx) / 0.03;

  vec2 src = uv_orig - flow * texsize.zw * (1.2 + 1.6 * e) - DRIFT * texsize.zw;
  vec3 prev = texture(sampler_main, src).rgb;

  // Most of the field stays dark; only the crests of the noise glow,
  // which leaves lots of quiet, empty space between soft wisps.
  float glow = smoothstep(0.38, 0.86, n + 0.05 * sin(0.07 * t));
  vec3 col = pal(glow) * (0.25 + 0.75 * glow);

  // Optional aurora: a soft, wandering ribbon of light across the sky.
  float ribbonY = 0.36 + 0.12 * sin(p.x * 0.7 + 0.09 * t) + 0.10 * (w.x - 0.5);
  float ribbon = exp(-pow((uv_orig.y - ribbonY) * 4.5, 2.0));
  col = mix(col, mix(C0, col, ribbon), AURORA);

  col *= 0.85 + 0.2 * e;
  // prev keeps the threads drawn last frame, so the current smears them into smoke.
  ret = mix(prev * 0.995, col, 0.05);
}
`;

const compBody = `
shader_body {
  vec3 c = texture(sampler_main, uv).rgb;
  vec3 bl = texture(sampler_blur2, uv).rgb * scale2 + bias2;

  // Soft bloom, a little stronger when the music swells.
  c = mix(c, bl, 0.2) + bl * 0.3 * (0.7 + 0.5 * q1);

  // Light filtering through leaves or water.
  float b = pow(max(0.0, sin((uv.x * 0.8 - uv.y * 0.5) * 7.0 + 0.12 * q2)), 8.0);
  c += LIGHT * b * BEAMS * (0.6 + 0.4 * q1) * smoothstep(1.0, 0.0, uv.y);

  // Treble gently lifts the brightest areas, like sun on a surface.
  float lum = dot(c, vec3(0.3, 0.5, 0.2));
  c += LIGHT * smoothstep(0.45, 0.8, lum) * 0.12 * q3;

  // Slowly twinkling stars in the dark areas (night scene).
  vec2 cell = floor(uv * texsize.xy / 2.5);
  float s = hash12(cell);
  float twinkle = 0.55 + 0.45 * sin(q2 * 0.8 + s * 400.0);
  c += vec3(0.85, 0.9, 1.0) * STARS * step(0.9985, s) * twinkle
       * (1.0 - smoothstep(0.02, 0.2, lum));

  // Gentle vignette.
  c *= 1.0 - 0.55 * pow(rad * 1.25, 2.5);
  ret = c;
}
`;

const frameEqs = [
  // Heavily smoothed audio, so the picture breathes instead of twitching.
  "a.e = a.e * 0.96 + 0.04 * Math.min(2, 0.5 * (a.bass_att + a.mid_att));",
  "a.sp = a.sp * 0.95 + 0.05 * Math.min(2, a.treb_att);",
  "a.ft = a.ft + (0.35 + 0.35 * a.e) / Math.max(15, a.fps || 30);",
  "a.q1 = a.e; a.q2 = a.ft; a.q3 = a.sp;",
  "a.zoom = 1; a.warp = 0; a.decay = 1;",
].join("\n");

// Thin, slowly drifting strands (like seaweed or smoke threads). They are
// drawn faintly each frame; the warp current then carries them into wisps.
function makeThread(scene, k) {
  const [r, g, b] = scene.thread;
  const ph = (k * 2.1).toFixed(2);
  const dir = k % 2 === 0 ? 1 : -1;
  return {
    baseVals: {
      enabled: 1, samples: 160, sep: 0, scaling: 1, smoothing: 0.5,
      spectrum: 0, usedots: 0, thick: 0, additive: 1,
      r, g, b, a: scene.threadAlpha,
    },
    init_eqs_str: "",
    frame_eqs_str: "",
    point_eqs_str: [
      "var t = a.q2;",
      "var s = a.sample;",
      // A long, gently curving strand that sways and wanders.
      `a.x = 0.5 + ${dir} * (s - 0.5) * (0.75 + 0.1 * Math.sin(t * 0.07 + ${ph}))`,
      `  + 0.08 * Math.sin(s * 4.0 + t * 0.21 + ${ph});`,
      `a.y = 0.5 + 0.22 * Math.sin(s * 3.1 + t * 0.13 + ${ph})`,
      `  + 0.07 * Math.sin(s * 9.0 - t * 0.33 + ${ph}) * (0.6 + 0.4 * a.q1)`,
      "  + 0.012 * a.value1;",
      // Fade at both ends so strands never look cut off.
      "var fade = Math.sin(s * Math.PI);",
      `a.a = ${scene.threadAlpha} * fade * fade * (0.6 + 0.4 * a.q3);`,
    ].join("\n"),
  };
}

function makePreset(scene) {
  const h = sceneHeader(scene);
  return {
    baseVals: {
      decay: 1.0,
      gammaadj: 1.0,
      zoom: 1.0,
      warp: 0.0,
      wave_a: 0.0,
      wave_mode: 0.0,
      echo_alpha: 0.0,
      darken_center: 0.0,
      wrap: 1.0,
      ob_size: 0.0,
      ib_size: 0.0,
      mv_a: 0.0,
    },
    shapes: [],
    waves: Array.from({ length: scene.threads }, (_, k) => makeThread(scene, k)),
    init_eqs_str: "a.e = 1; a.sp = 1; a.ft = 0;",
    frame_eqs_str: frameEqs,
    pixel_eqs_str: "",
    warp: h + warpBody,
    comp: h + compBody,
  };
}

export const scenes = {
  forest: {
    name: "Forest Stream",
    colors: [
      [0.0, 0.02, 0.01],
      [0.05, 0.20, 0.10],
      [0.20, 0.50, 0.28],
      [0.70, 0.82, 0.50],
    ],
    light: [1.0, 0.9, 0.6],
    scale: 2.6,
    drift: [0.6, 0.25],
    aurora: 0,
    beams: 0.08,
    stars: 0,
    thread: [0.75, 0.95, 0.55],
    threadAlpha: 0.35,
    threads: 2,
  },
  water: {
    name: "Deep Water",
    colors: [
      [0.01, 0.05, 0.10],
      [0.04, 0.22, 0.33],
      [0.15, 0.52, 0.58],
      [0.78, 0.93, 0.92],
    ],
    light: [0.75, 0.95, 1.0],
    scale: 2.2,
    drift: [0.9, 0.0],
    aurora: 0,
    beams: 0.06,
    stars: 0,
    thread: [0.6, 0.9, 1.0],
    threadAlpha: 0.35,
    threads: 2,
  },
  night: {
    name: "Northern Lights",
    colors: [
      [0.01, 0.02, 0.06],
      [0.05, 0.30, 0.25],
      [0.25, 0.75, 0.50],
      [0.62, 0.48, 0.85],
    ],
    light: [0.7, 1.0, 0.85],
    scale: 1.8,
    drift: [0.3, -0.5],
    aurora: 1,
    beams: 0,
    stars: 1,
    thread: [0.7, 0.55, 1.0],
    threadAlpha: 0.25,
    threads: 1,
  },
  golden: {
    name: "Golden Meadow",
    colors: [
      [0.08, 0.04, 0.03],
      [0.45, 0.22, 0.08],
      [0.85, 0.58, 0.22],
      [1.0, 0.90, 0.70],
    ],
    light: [1.0, 0.85, 0.55],
    scale: 2.4,
    drift: [0.5, 0.4],
    aurora: 0,
    beams: 0.1,
    stars: 0,
    thread: [1.0, 0.75, 0.45],
    threadAlpha: 0.35,
    threads: 2,
  },
  smoke: {
    name: "Midnight Smoke",
    colors: [
      [0.0, 0.0, 0.02],
      [0.02, 0.03, 0.30],
      [0.08, 0.12, 0.85],
      [0.45, 0.55, 1.0],
    ],
    light: [0.55, 0.45, 1.0],
    scale: 2.0,
    drift: [0.0, 0.0],
    aurora: 0,
    beams: 0,
    stars: 0,
    thread: [0.85, 0.25, 0.95],
    threadAlpha: 0.45,
    threads: 3,
  },
};

const presets = {};
for (const [key, scene] of Object.entries(scenes)) {
  presets[key] = makePreset(scene);
}

export default presets;
