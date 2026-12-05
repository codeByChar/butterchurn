import ShaderUtils from "./shaders/shaderUtils";

/*
 * Fingers in the picture. Each touch can
 *   - push the picture along with the finger (vx, vy: screen fractions per frame),
 *   - swirl it around the finger (swirl) or pull it in / push it out (zoom),
 *   - and paint soft light into it (color [r,g,b], paint 0..1).
 * Because every preset builds each frame from the previous one, whatever a finger
 * moves or paints is carried on by the preset's own motion: it smears like wet paint.
 *
 * Coordinates: x 0 (left) .. 1 (right), y 0 (bottom) .. 1 (top); radius is a fraction
 * of the shorter screen side.
 */
const MAX_TOUCHES = 10;

export default class Touch {
  constructor(gl) {
    this.gl = gl;
    this.touches = [];
    this.floatPrecision = ShaderUtils.getFragmentFloatPrecision(gl);
    this.positions = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
    this.vertexBuf = gl.createBuffer();
    this.createShader();
  }

  setTouches(touches) {
    this.touches = (touches || []).slice(0, MAX_TOUCHES);
  }

  // Move the warp mesh's texture coordinates: the picture is pulled along with the fingers.
  applyToWarp(warpUVs, meshWidth, meshHeight, texsizeX, texsizeY) {
    if (!this.touches.length) {
      return;
    }
    const minDim = Math.min(texsizeX, texsizeY);
    const kx = texsizeX / minDim;
    const ky = texsizeY / minDim;
    let o = 0;
    for (let iz = 0; iz <= meshHeight; iz++) {
      const sy = iz / meshHeight;
      for (let ix = 0; ix <= meshWidth; ix++) {
        const sx = ix / meshWidth;
        let du = 0;
        let dv = 0;
        for (let i = 0; i < this.touches.length; i++) {
          const t = this.touches[i];
          const ddx = (sx - t.x) * kx; // distance in units of the shorter side
          const ddy = (sy - t.y) * ky;
          const r = t.radius || 0.12;
          const f = Math.exp(-(ddx * ddx + ddy * ddy) / (r * r));
          if (f < 0.002) {
            continue;
          }
          // Sample from behind the finger, so the picture moves along with it.
          du -= (t.vx || 0) * f;
          dv -= (t.vy || 0) * f;
          // Swirl: sample from a little around the circle; zoom: from nearer or farther.
          const sw = (t.swirl || 0) * f;
          du += (-ddy * sw) / kx;
          dv += (ddx * sw) / ky;
          const z = (t.zoom || 0) * f;
          du += (ddx * z) / kx;
          dv += (ddy * z) / ky;
        }
        warpUVs[o] += du;
        warpUVs[o + 1] += dv;
        o += 2;
      }
    }
  }

  createShader() {
    const gl = this.gl;
    this.program = gl.createProgram();
    const vs = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(
      vs,
      `#version 300 es
      in vec2 aPos;
      out vec2 vUv;
      void main(void) {
        vUv = aPos * 0.5 + 0.5;
        gl_Position = vec4(aPos, 0.0, 1.0);
      }`
    );
    gl.compileShader(vs);
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(
      fs,
      `#version 300 es
      precision ${this.floatPrecision} float;
      uniform int uCount;
      uniform vec2 uScale;
      uniform vec4 uTouch[${MAX_TOUCHES}];  // x, y, radius, paint
      uniform vec3 uColor[${MAX_TOUCHES}];
      in vec2 vUv;
      out vec4 fragColor;
      void main(void) {
        vec3 col = vec3(0.0);
        for (int i = 0; i < ${MAX_TOUCHES}; i++) {
          if (i >= uCount) break;
          vec2 d = (vUv - uTouch[i].xy) * uScale;
          float r = uTouch[i].z * 0.55;
          col += uColor[i] * uTouch[i].w * exp(-dot(d, d) / (r * r));
        }
        fragColor = vec4(col, 1.0);
      }`
    );
    gl.compileShader(fs);
    gl.attachShader(this.program, vs);
    gl.attachShader(this.program, fs);
    gl.linkProgram(this.program);
    this.aPos = gl.getAttribLocation(this.program, "aPos");
    this.uCount = gl.getUniformLocation(this.program, "uCount");
    this.uScale = gl.getUniformLocation(this.program, "uScale");
    this.uTouch = gl.getUniformLocation(this.program, "uTouch");
    this.uColor = gl.getUniformLocation(this.program, "uColor");
    this.touchData = new Float32Array(MAX_TOUCHES * 4);
    this.colorData = new Float32Array(MAX_TOUCHES * 3);
  }

  // Add the fingers' light into the frame being built (additive, so it glows).
  paint(texsizeX, texsizeY) {
    const painting = this.touches.filter((t) => t.paint > 0 && t.color);
    if (!painting.length) {
      return;
    }
    const gl = this.gl;
    const minDim = Math.min(texsizeX, texsizeY);
    painting.forEach((t, i) => {
      this.touchData.set([t.x, t.y, t.radius || 0.12, t.paint], i * 4);
      this.colorData.set(t.color, i * 3);
    });
    gl.useProgram(this.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vertexBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.positions, gl.STATIC_DRAW);
    gl.vertexAttribPointer(this.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(this.aPos);
    gl.uniform1i(this.uCount, painting.length);
    gl.uniform2f(this.uScale, texsizeX / minDim, texsizeY / minDim);
    gl.uniform4fv(this.uTouch, this.touchData);
    gl.uniform3fv(this.uColor, this.colorData);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }
}
