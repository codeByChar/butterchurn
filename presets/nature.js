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
const float MOOD = ${f3(intensity)};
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
    // Energy follows the music quickly but without flicker.
    "var lvl = Math.min(3, (a.bass + a.mid + a.treb) / 3);",
    "a.e = a.e + (lvl - a.e) * Math.min(1, 0.18 * k);",
    // Bass hits: bass jumping above its own recent level. Fast attack, smooth release.
    "a.bavg = a.bavg + (a.bass - a.bavg) * Math.min(1, 0.07 * k);",
    "var hit = Math.max(0, a.bass - a.bavg * 1.12);",
    "a.pulse = Math.max(a.pulse * Math.pow(0.88, k), Math.min(1.4, hit * 1.6));",
    "a.mavg = a.mavg + (a.mid - a.mavg) * Math.min(1, 0.07 * k);",
    "a.mp = Math.max(a.mp * Math.pow(0.93, k), Math.min(1.4, Math.max(0, a.mid - a.mavg * 1.05) * 1.6 + Math.max(0, a.mid_att - 1) * 0.6));",
    "a.tp = Math.max(a.tp * Math.pow(0.85, k), Math.min(1.4, Math.max(0, a.treb - 1.05) * 1.5));",
    `a.ft = a.ft + (0.25 + 1.1 * a.e + 1.6 * a.pulse) * ${f3(intensity)} / f;`,
    `a.hue = a.hue + (0.06 + 0.5 * a.mp + 0.12 * a.e) * ${f3(scene.hueSpeed)} / f;`,
    "a.q1 = a.e; a.q2 = a.ft; a.q3 = a.tp; a.q4 = a.pulse; a.q5 = a.mp; a.q6 = a.hue;",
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
  jellyfish: {
    name: "Jellyfish Drift",
    kind: "jelly",
    waterTop: [0.16, 0.42, 0.98],
    waterDeep: [0.02, 0.09, 0.40],
    jelly: [1.0, 0.76, 0.66],
    glow: [1.0, 0.58, 0.80],
    rays: [0.30, 0.50, 0.95],
    hueSpeed: 1,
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
// Jellyfish Drift: moon jellies rising through deep blue water.
// Each jelly pulses its bell to the bass and pushes upward; three depths give
// parallax (small and faint far away, big and out of focus close up).
// ---------------------------------------------------------------------------

function jellyHeader(s, intensity) {
  return `
const vec3 WATER_TOP = ${vec3(s.waterTop)};
const vec3 WATER_DEEP = ${vec3(s.waterDeep)};
const vec3 JELLY = ${vec3(s.jelly)};
const vec3 GLOW = ${vec3(s.glow)};
const vec3 RAYS = ${vec3(s.rays)};
const float MOOD = ${f3(intensity)};
${header}
// One moon jelly. q: position from its centre (y up), r: bell radius,
// contract: 0 relaxed .. 1 fully pulsed, soft: edge softness (focus).
vec4 jelly(vec2 q, float r, float contract, float wob, float soft, float seed, float warm) {
  float w = r * (1.0 - 0.22 * contract);
  float h = r * (0.58 + 0.18 * contract);
  vec2 b = vec2(q.x / w, (q.y + 0.05 * r) / h);
  float d = length(b);
  // The bell is open underneath, with a frilly margin.
  float margin = -0.22 + 0.05 * sin(b.x * 17.0 + wob * 3.0);
  float under = smoothstep(margin - soft, margin + soft, b.y);
  float bell = (1.0 - smoothstep(1.0 - soft, 1.0 + soft, d)) * under;
  float rim = bell * smoothstep(0.72, 0.98, d);
  // Four-leaf pattern seen through the bell.
  vec2 g = vec2(b.x, b.y - 0.28);
  float ga = atan(g.y, g.x) + seed * 6.2831;
  float petals = 0.33 * (0.55 + 0.45 * abs(cos(2.0 * ga)));
  float clover = (1.0 - smoothstep(0.0, 0.045 + soft, abs(length(g) - petals))) * bell * 0.6;
  // Oral arms: frilly ribbons trailing below, swaying.
  float arms = 0.0;
  float y = q.y + 0.12 * r;
  if (y < 0.0 && y > -1.6 * r && abs(q.x) < 0.9 * w) {
    for (int i = 0; i < 4; i++) {
      float fi = float(i);
      float len = r * (1.05 + 0.35 * sin(seed * 20.0 + fi * 2.3));
      float along = clamp(-y / len, 0.0, 1.0);
      float ax = (fi - 1.5) * 0.16 * w * (1.0 - 0.35 * contract);
      float sway = 0.16 * w * sin(-y / r * 4.0 - wob * 2.0 + fi * 1.7) * along;
      float frill = 1.0 + 0.5 * sin(-y / r * 26.0 + fi * 3.0);
      float width = 0.07 * w * (1.0 - 0.6 * along) * frill + soft * r * 0.5;
      arms += exp(-pow((q.x - ax - sway) / width, 2.0)) * (1.0 - along) * step(-y, len);
    }
  }
  // Fine tentacles hanging from the rim.
  float fringe = 0.0;
  if (y < 0.0 && y > -0.7 * r) {
    float tx = q.x / w * 9.0 + 0.6 * sin(-y / r * 6.0 - wob * 2.5);
    fringe = smoothstep(0.85, 1.0, sin(tx * 3.1416) * 0.5 + 0.5)
           * smoothstep(1.05, 0.7, abs(q.x / w)) * (1.0 + y / (0.7 * r));
  }
  vec3 tint = mix(JELLY, GLOW, 0.1 + 0.5 * min(warm, 1.0));
  float a = clamp(bell * 0.22 + rim * 0.55 + clover * 0.5 + arms * 0.38 + fringe * 0.25, 0.0, 1.0);
  vec3 c = tint * (bell * 0.22 + rim * 0.75 + clover * 0.6 + arms * 0.45 + fringe * 0.3);
  return vec4(c, a);
}
`;
}

const jellyWarp = `
shader_body {
  float t = q2;
  float e = q1;
  float pulse = q4;
  float warm = q5;
  float asp = texsize.x / texsize.y;
  vec2 P = vec2((uv_orig.x - 0.5) * asp, 0.5 - uv_orig.y); // y up

  // Water: brighter above, deeper below and at the edges.
  vec3 col = mix(WATER_DEEP, WATER_TOP, smoothstep(-0.65, 0.6, P.y + 0.1 * sin(P.x * 1.3 + 0.05 * t)));
  col *= 0.7 + 0.3 * (1.0 - smoothstep(0.25, 1.1, length(P * vec2(0.75, 1.0))));

  // Light falling from the surface, swaying slowly.
  float rays = fbm(vec2(P.x * 2.4 + P.y * 0.9 + 0.02 * t, 0.06 * t));
  col += RAYS * smoothstep(0.45, 0.8, rays) * smoothstep(-0.7, 0.6, P.y) * (0.18 + 0.3 * e);

  // Jellies at three depths: far, middle, near.
  for (int L = 0; L < 3; L++) {
    float fl = float(L);
    float cell = 0.24 + 0.22 * fl;
    float soft = fl == 1.0 ? 0.03 : (fl == 0.0 ? 0.07 : 0.16);
    float fade = fl == 0.0 ? 0.45 : (fl == 1.0 ? 0.85 : 0.75);
    vec2 G = (P - vec2(0.02 * t * (fl - 1.0) - fl * 3.7, t * (0.022 + 0.016 * fl))) / cell;
    G.y += hash12(vec2(floor(G.x), fl * 3.0 + 1.0)) * 1.0; // stagger columns: no rows
    vec2 id0 = floor(G);
    for (int k = -1; k < 2; k++) {
      // Own cell, the one above (its arms hang down) and below (a tall bell can poke up).
      vec2 id = id0 + vec2(0.0, float(k));
      if (hash12(id + fl * 17.0) < 0.22) continue;
      float seed = hash12(id * 1.7 + fl * 5.3);
      float phase = seed * 6.2831;
      // Each jelly breathes on its own rhythm; bass hits make them all pulse.
      float breathe = pow(0.5 + 0.5 * sin(t * 1.5 + phase), 3.0);
      float contract = clamp(breathe * 0.6 + pulse * MOOD * (0.55 + 0.45 * seed), 0.0, 1.0);
      vec2 center = id + vec2(0.27 + 0.46 * hash12(id + 3.1), 0.4 + 0.35 * hash12(id + 8.2));
      center.y += 0.05 * breathe + 0.04 * pulse;
      center.x += 0.05 * sin(t * 0.2 + phase);
      vec2 q = G - center;
      float ang = 0.5 * (seed - 0.5) + 0.08 * sin(t * 0.3 + phase);
      q = mat2(cos(ang), sin(ang), -sin(ang), cos(ang)) * q;
      float r = 0.13 + 0.12 * hash12(id + 11.0);
      vec4 j = jelly(q, r, contract, t * 1.4 + phase, soft, seed, warm);
      float lit = (0.5 + 0.18 * min(e, 1.5) + 0.35 * pulse * MOOD) * fade;
      col = col * (1.0 - j.a * 0.55 * fade) + j.rgb * lit;
    }
  }

  // Marine snow: soft specks drifting down, shimmering with the treble.
  vec2 sp = P * 30.0 + vec2(0.0, t * 0.25);
  vec2 sid = floor(sp);
  vec2 so = fract(sp) - 0.5 - (vec2(hash12(sid), hash12(sid + 1.3)) - 0.5) * 0.7;
  float speck = smoothstep(0.08, 0.0, length(so)) * step(0.86, hash12(sid + 7.0));
  col += vec3(0.75, 0.88, 1.0) * speck * (0.12 + 0.6 * q3);

  // A little of the last frame stays, for soft, dreamy motion.
  vec3 prev = texture(sampler_main, uv_orig).rgb;
  ret = mix(prev, col, 0.55);
}
`;

const jellyComp = `
shader_body {
  vec3 c = texture(sampler_main, uv).rgb;
  vec3 bl = texture(sampler_blur2, uv).rgb * scale2 + bias2;
  c += bl * (0.05 + 0.06 * min(q1, 1.5) + 0.3 * q4 * MOOD);
  c *= 1.0 - 0.45 * pow(rad * 1.2, 2.5);
  ret = c;
}
`;

// ---------------------------------------------------------------------------
// Your Video: real footage, moved by the music. The page plays a video file
// and hands it to butterchurn as a texture (sampler_video). The picture stays
// natural; the music makes it breathe, ripple, glow and leave soft trails.
// ---------------------------------------------------------------------------

function videoHeader(intensity, videoAspect) {
  return `
uniform sampler2D sampler_video;
const float MOOD = ${f3(intensity)};
const float VIDEO_ASPECT = ${f3(videoAspect)};
${header}
// Fill the screen with the video without stretching it (crop the overflow).
vec2 cover(vec2 uv) {
  float a = texsize.x / texsize.y;
  vec2 c = uv - 0.5;
  if (a > VIDEO_ASPECT) c.y *= VIDEO_ASPECT / a; else c.x *= a / VIDEO_ASPECT;
  return c + 0.5;
}
`;
}

const videoWarp = `
shader_body {
  float t = q2;
  float e = min(q1, 1.6);
  float pulse = q4;
  vec2 c = uv_orig - 0.5;

  // Breathe towards the viewer on beats, a little more when the music is full.
  float zoom = 1.0 - 0.03 * pulse * MOOD - 0.012 * e;
  // Slow, liquid ripples through the picture, stronger when loud.
  vec2 p = uv_orig * 3.0;
  vec2 rip = vec2(fbm(p + vec2(0.0, 0.15 * t)), fbm(p + vec2(4.3, -0.12 * t))) - 0.5;
  vec2 vuv = 0.5 + c * zoom + rip * (0.004 + 0.008 * e + 0.012 * pulse) * MOOD;
  vec3 v = texture(sampler_video, cover(vuv)).rgb;

  // Light: a touch brighter when loud, glowing on beats; mids add warmth.
  v *= 0.97 + 0.05 * e + 0.12 * pulse * MOOD;
  v = mix(v, v * vec3(1.06, 0.98, 1.01), clamp(q5, 0.0, 1.0) * 0.5);

  // Soft trails: a little of the last frame, drifting gently outward.
  vec3 prev = texture(sampler_main, 0.5 + c * 0.996).rgb;
  ret = mix(prev, v, 0.7);
}
`;

const videoComp = `
shader_body {
  vec3 c = texture(sampler_main, uv).rgb;
  vec3 bl = texture(sampler_blur2, uv).rgb * scale2 + bias2;
  // Soft glow from the bright parts, swelling on beats.
  c += max(bl - 0.45, 0.0) * (0.1 + 0.45 * q4 * MOOD);
  c *= 1.0 - 0.2 * pow(rad * 1.2, 3.0);
  ret = c;
}
`;

export function buildPreset(sceneKey, { intensity = 1, videoAspect = 16 / 9 } = {}) {
  const scene = scenes[sceneKey];
  const isJelly = scene.kind === "jelly";
  const isVideo = scene.kind === "video";
  let h;
  if (isVideo) h = videoHeader(intensity, videoAspect);
  else if (isJelly) h = jellyHeader(scene, intensity);
  else h = sceneHeader(scene, intensity);
  return {
    baseVals: {
      decay: 1.0, gammaadj: 1.0, zoom: 1.0, warp: 0.0,
      wave_a: 0.0, wave_mode: 0.0, echo_alpha: 0.0, darken_center: 0.0,
      wrap: 1.0, ob_size: 0.0, ib_size: 0.0, mv_a: 0.0,
    },
    shapes: [],
    waves: isJelly || isVideo ? [] : Array.from({ length: scene.threads }, (_, k) => makeThread(scene, k, intensity)),
    init_eqs_str: "a.e = 1; a.bavg = 1; a.mavg = 1; a.pulse = 0; a.mp = 0; a.tp = 0; a.ft = 0; a.hue = 0;",
    frame_eqs_str: frameEqs(scene, intensity),
    pixel_eqs_str: "",
    warp: h + (isVideo ? videoWarp : isJelly ? jellyWarp : warpBody),
    comp: h + (isVideo ? videoComp : isJelly ? jellyComp : compBody),
  };
}

const presets = {};
for (const key of Object.keys(scenes)) {
  if (scenes[key].kind !== "video") presets[key] = buildPreset(key);
}

export default presets;
