/*
 * Palette recolour: the comp pass (the preset's last step) maps every colour of the
 * finished picture into a palette of three colours. Each pixel keeps its brightness; its
 * hue picks the palette colour, and colourless parts take it by brightness. So waves,
 * shapes and shader effects all change colour, and the preset keeps its look.
 *
 * Used by shaders/comp.js through the three exports below. Off (amount 0) the shader
 * skips it, so the picture is exactly as before.
 */
const glsl = `
uniform float bc_pal_amount;
uniform vec3 bc_pal0;
uniform vec3 bc_pal1;
uniform vec3 bc_pal2;

vec3 bc_pal_ring(float h) {
  float x = fract(h) * 3.0;
  if (x < 1.0) return mix(bc_pal0, bc_pal1, smoothstep(0.0, 1.0, x));
  if (x < 2.0) return mix(bc_pal1, bc_pal2, smoothstep(0.0, 1.0, x - 1.0));
  return mix(bc_pal2, bc_pal0, smoothstep(0.0, 1.0, x - 2.0));
}

vec3 bc_pal_ramp(float l) {
  return l < 0.5 ? mix(bc_pal0, bc_pal1, l * 2.0) : mix(bc_pal1, bc_pal2, l * 2.0 - 1.0);
}

// Keeps each pixel's brightness; its hue picks a colour from the palette
// (colourless parts take it by brightness).
vec3 bc_recolor(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  vec3 w = vec3(0.2126, 0.7152, 0.0722);
  float l = dot(c, w);
  float mx = max(c.r, max(c.g, c.b));
  float mn = min(c.r, min(c.g, c.b));
  float d = mx - mn;
  float sat = mx > 0.0001 ? d / mx : 0.0;
  float h = 0.0;
  if (d > 0.0001) {
    if (mx == c.r) h = (c.g - c.b) / d;
    else if (mx == c.g) h = 2.0 + (c.b - c.r) / d;
    else h = 4.0 + (c.r - c.g) / d;
    h = fract(h / 6.0);
  }
  vec3 p = mix(bc_pal_ramp(l), bc_pal_ring(h), smoothstep(0.05, 0.4, sat));
  vec3 col = p * (l / max(dot(p, w), 0.001));
  float m = max(col.r, max(col.g, col.b));
  if (m > 1.0) col = vec3(l) + (col - vec3(l)) * ((1.0 - l) / max(m - l, 0.0001));
  col = mix(vec3(l), col, mix(0.6, 1.0, sat));
  // a little by the brightest channel too, so white turns the palette's lightest
  vec3 byValue = p * (mx / max(max(p.r, max(p.g, p.b)), 0.001));
  return mix(col, byValue, 0.35);
}
`;

const apply = "if (bc_pal_amount > 0.0) ret = mix(ret, bc_recolor(ret), bc_pal_amount);";

function locations(gl, program) {
  return {
    amount: gl.getUniformLocation(program, "bc_pal_amount"),
    colors: [0, 1, 2].map((i) => gl.getUniformLocation(program, `bc_pal${i}`)),
  };
}

// palette: { colors: three [r, g, b] (0-1), amount: 0-1 } or null for off.
function setUniforms(gl, locs, palette) {
  gl.uniform1f(locs.amount, palette ? palette.amount : 0);
  if (palette) {
    palette.colors.forEach((c, i) => gl.uniform3fv(locs.colors[i], c));
  }
}

export default { glsl, apply, locations, setUniforms };
