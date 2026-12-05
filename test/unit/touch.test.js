import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import Touch from "../../src/rendering/touch.js";

// Just enough WebGL for the liquid, which is plain arithmetic on the CPU.
const fakeGl = new Proxy({}, {
  get: (_, name) => (name === "getShaderPrecisionFormat" ? () => ({ precision: 23 }) : () => ({})),
});

// A 1:1 screen and a warp mesh of (M+1)×(M+1) points, as the renderer has.
const M = 32;
const SIZE = 512;
function mesh() {
  const uv = new Float32Array((M + 1) * (M + 1) * 2);
  let o = 0;
  for (let iz = 0; iz <= M; iz++) for (let ix = 0; ix <= M; ix++) { uv[o++] = ix / M; uv[o++] = iz / M; }
  return uv;
}
// How far the mesh point nearest to (x, y) was moved: { dx, dy }, y up on the screen.
function moved(uv, x, y) {
  const ix = Math.round(x * M), iz = Math.round(y * M);
  const o = (iz * (M + 1) + ix) * 2;
  // A point samples from where the liquid came from, so it moves the other way;
  // the frame texture is stored upside down, so up is the other way again.
  return { dx: -(uv[o] - ix / M), dy: uv[o + 1] - iz / M };
}

let clock;
function frame(touch, touches, ms = 1000 / 60) {
  clock += ms;
  touch.setTouches(touches);
  const uv = mesh();
  touch.applyToWarp(uv, M, M, SIZE, SIZE);
  return uv;
}

beforeEach(() => {
  clock = 0;
  jest.spyOn(performance, "now").mockImplementation(() => clock);
});

describe("the touch liquid", () => {
  test("nothing moves without a touch", () => {
    const t = new Touch(fakeGl);
    const uv = frame(t, []);
    expect(uv).toEqual(mesh());
    expect(t.moving).toBe(false);
    expect(t.wantsBend()).toBe(false);
  });

  test.each([
    ["right", 0.01, 0],
    ["left", -0.01, 0],
    ["up", 0, 0.01],
    ["down", 0, -0.01],
  ])("the picture under a finger moves %s with it", (_, vx, vy) => {
    const t = new Touch(fakeGl);
    let uv;
    for (let i = 0; i < 5; i++) uv = frame(t, [{ x: 0.5, y: 0.5, vx, vy, radius: 0.08 }]);
    const m = moved(uv, 0.5, 0.5);
    const dir = (n) => (n > 1e-4 ? 1 : n < -1e-4 ? -1 : 0);
    expect(dir(m.dx)).toBe(dir(vx));
    expect(dir(m.dy)).toBe(dir(vy));
    // Far from the finger, nothing happens.
    const far = moved(uv, 0.05, 0.05);
    expect(Math.abs(far.dx) + Math.abs(far.dy)).toBeLessThan(1e-4);
  });

  test("the liquid keeps flowing after the finger lets go, then calms down", () => {
    const t = new Touch(fakeGl);
    for (let i = 0; i < 5; i++) frame(t, [{ x: 0.5, y: 0.5, vx: 0.01, vy: 0, radius: 0.08 }]);
    const after = frame(t, []);
    expect(t.moving).toBe(true);
    expect(t.wantsBend()).toBe(true);
    expect(moved(after, 0.5, 0.5).dx).toBeGreaterThan(0);
    for (let i = 0; i < 1500; i++) frame(t, []);
    expect(t.moving).toBe(false);
    expect(t.wantsBend()).toBe(false);
  });

  test("a finger held still holds the liquid still", () => {
    const t = new Touch(fakeGl);
    for (let i = 0; i < 5; i++) frame(t, [{ x: 0.5, y: 0.5, vx: 0.01, vy: 0, radius: 0.08 }]);
    for (let i = 0; i < 30; i++) frame(t, [{ x: 0.5, y: 0.5, vx: 0, vy: 0, radius: 0.08, hold: true }]);
    const uv = frame(t, [{ x: 0.5, y: 0.5, vx: 0, vy: 0, radius: 0.08, hold: true }]);
    expect(Math.abs(moved(uv, 0.5, 0.5).dx)).toBeLessThan(1e-4);
  });

  test("two fingers turning swirl the picture around them", () => {
    const t = new Touch(fakeGl);
    let uv;
    for (let i = 0; i < 5; i++) uv = frame(t, [{ x: 0.5, y: 0.5, swirl: 0.05, radius: 0.2 }]);
    // Counter-clockwise: right of the centre goes up, above it goes left.
    expect(moved(uv, 0.6, 0.5).dy).toBeGreaterThan(0);
    expect(moved(uv, 0.5, 0.6).dx).toBeLessThan(0);
  });

  test("a drop pushes outward", () => {
    const t = new Touch(fakeGl);
    const uv = frame(t, [{ x: 0.5, y: 0.5, burst: 0.01, radius: 0.1 }]);
    expect(moved(uv, 0.56, 0.5).dx).toBeGreaterThan(0);
    expect(moved(uv, 0.44, 0.5).dx).toBeLessThan(0);
    expect(moved(uv, 0.5, 0.56).dy).toBeGreaterThan(0);
  });

  test("flows equally long at 30, 60 and 120 frames a second", () => {
    function remaining(fps) {
      clock = 0;
      const t = new Touch(fakeGl);
      const ms = 1000 / fps;
      for (let i = 0; i < fps / 10; i++) frame(t, [{ x: 0.5, y: 0.5, vx: 0.6 / fps, vy: 0, radius: 0.1 }], ms);
      for (let i = 0; i < fps; i++) frame(t, [], ms); // one second after letting go
      return t.maxSpeed * fps; // speed in screens per second
    }
    const at60 = remaining(60);
    expect(at60).toBeGreaterThan(0);
    expect(remaining(30) / at60).toBeGreaterThan(0.75);
    expect(remaining(30) / at60).toBeLessThan(1.33);
    expect(remaining(120) / at60).toBeGreaterThan(0.75);
    expect(remaining(120) / at60).toBeLessThan(1.33);
  });

  test("a wide screen keeps a round touch", () => {
    const t = new Touch(fakeGl);
    t.setTouches([{ x: 0.5, y: 0.5, vx: 0.01, vy: 0, radius: 0.08 }]);
    const uv = new Float32Array((M + 1) * (M + 1) * 2);
    t.applyToWarp(uv, M, M, 1024, 512);
    expect(t.nx).toBe(2 * t.ny);
  });

  test("at most ten fingers", () => {
    const t = new Touch(fakeGl);
    t.setTouches(Array.from({ length: 15 }, () => ({ x: 0.5, y: 0.5 })));
    expect(t.touches.length).toBe(10);
  });
});
