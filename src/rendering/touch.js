import ShaderUtils from "./shaders/shaderUtils";

/*
 * Fingers in the picture, like fingers in a bowl of paint.
 *
 * The fingers stir a small liquid: a grid of velocities that keeps flowing after a
 * finger lets go, carries itself along (so a curved stroke rolls up into eddies), spreads
 * out a little and slowly calms down. Each frame the picture is moved by that liquid.
 * Because every preset builds each frame from the previous one, whatever is moved or
 * painted is carried on by the preset's own motion too.
 *
 * A touch: { x, y, vx, vy, radius, swirl, zoom, burst, color, paint }
 *   x, y     where: 0..1, y pointing up
 *   vx, vy   how the finger moved since the last frame (screen fractions)
 *   radius   size of the finger's reach, a fraction of the shorter screen side
 *   swirl    turn the picture around the touch (radians this frame)
 *   zoom     spread it out (> 0) or pull it together (< 0), relative this frame
 *   burst    a push outward from the touch, like a drop falling in (one frame)
 *   color, paint   soft light added at the touch ([r,g,b], 0..1)
 */
const MAX_TOUCHES = 10;
const CELLS = 44; // grid cells along the shorter screen side

export default class Touch {
  constructor(gl) {
    this.gl = gl;
    this.touches = [];
    this.floatPrecision = ShaderUtils.getFragmentFloatPrecision(gl);
    this.positions = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
    this.vertexBuf = gl.createBuffer();
    this.nx = 0;
    this.ny = 0;
    this.moving = false;
    // How the liquid behaves; a page can change these.
    this.settings = {
      calm: 0.975, // how much motion is left after each frame (closer to 1 = flows longer)
      spread: 0.1, // how much motion spreads to the neighbours each frame
      grip: 0.9, // how firmly the liquid under a finger follows it
      gain: 1.5, // the liquid moves a bit more than the finger: it feels lively
      bend: 2.5, // how far the finished image bends with the liquid (0 = off)
    };
    this.createShader();
    this.createBendShader();
  }

  setTouches(touches) {
    this.touches = (touches || []).slice(0, MAX_TOUCHES);
  }

  resize(texsizeX, texsizeY) {
    const minDim = Math.min(texsizeX, texsizeY);
    const nx = Math.max(8, Math.round((CELLS * texsizeX) / minDim));
    const ny = Math.max(8, Math.round((CELLS * texsizeY) / minDim));
    if (nx === this.nx && ny === this.ny) {
      return;
    }
    this.nx = nx;
    this.ny = ny;
    this.u = new Float32Array((nx + 1) * (ny + 1)); // velocity in x (screen fractions per frame)
    this.v = new Float32Array((nx + 1) * (ny + 1));
    this.u2 = new Float32Array(this.u.length);
    this.v2 = new Float32Array(this.v.length);
  }

  // Bilinear look-up in a field at screen position (x, y).
  sample(f, x, y) {
    const nx = this.nx;
    const ny = this.ny;
    const gx = Math.min(Math.max(x * nx, 0), nx - 0.0001);
    const gy = Math.min(Math.max(y * ny, 0), ny - 0.0001);
    const i = Math.floor(gx);
    const j = Math.floor(gy);
    const fx = gx - i;
    const fy = gy - j;
    const w = nx + 1;
    const a = f[j * w + i];
    const b = f[j * w + i + 1];
    const c = f[(j + 1) * w + i];
    const d = f[(j + 1) * w + i + 1];
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  }

  // One frame of the liquid: carry itself along, spread, calm down, then the fingers.
  step(kx, ky) {
    const { nx, ny } = this;
    const w = nx + 1;
    const s = this.settings;
    const { u, v, u2, v2 } = this;
    // The settings are per 60th of a second; scale them by the real frame time, so the
    // liquid flows equally long at 30, 60 or 120 frames a second.
    const now = performance.now();
    const dt = Math.min(
      3,
      Math.max(0.25, (now - (this.lastStep || now - 16.7)) / 16.7)
    );
    this.lastStep = now;
    const calm = s.calm ** dt;
    const spread = 1 - (1 - s.spread) ** dt;
    if (this.moving) {
      // Carry the motion along with itself (this is what rolls strokes into eddies).
      // (Both fields are looked up at once, in grid units, to keep this cheap.)
      const mx = nx - 0.0001;
      const my = ny - 0.0001;
      for (let j = 0; j <= ny; j++) {
        for (let i = 0; i <= nx; i++) {
          const k = j * w + i;
          let gx = i - u[k] * nx;
          let gy = j - v[k] * ny;
          gx = gx < 0 ? 0 : gx > mx ? mx : gx;
          gy = gy < 0 ? 0 : gy > my ? my : gy;
          const ii = gx | 0;
          const jj = gy | 0;
          const fx = gx - ii;
          const fy = gy - jj;
          const a = jj * w + ii;
          const c = a + w;
          const w00 = (1 - fx) * (1 - fy);
          const w10 = fx * (1 - fy);
          const w01 = (1 - fx) * fy;
          const w11 = fx * fy;
          u2[k] = u[a] * w00 + u[a + 1] * w10 + u[c] * w01 + u[c + 1] * w11;
          v2[k] = v[a] * w00 + v[a + 1] * w10 + v[c] * w01 + v[c + 1] * w11;
        }
      }
      // Spread to the neighbours and calm down.
      for (let j = 0; j <= ny; j++) {
        for (let i = 0; i <= nx; i++) {
          const k = j * w + i;
          const l = i > 0 ? k - 1 : k;
          const r = i < nx ? k + 1 : k;
          const d = j > 0 ? k - w : k;
          const t = j < ny ? k + w : k;
          const au = (u2[l] + u2[r] + u2[d] + u2[t]) * 0.25;
          const av = (v2[l] + v2[r] + v2[d] + v2[t]) * 0.25;
          u[k] = (u2[k] + (au - u2[k]) * spread) * calm;
          v[k] = (v2[k] + (av - v2[k]) * spread) * calm;
        }
      }
    }
    // The fingers.
    for (const t of this.touches) {
      const r = t.radius || 0.14;
      const reach = Math.ceil(r * 2.2 * CELLS) + 1;
      const ci = Math.round(t.x * nx);
      const cj = Math.round(t.y * ny);
      const fvx = (t.vx || 0) * s.gain;
      const fvy = (t.vy || 0) * s.gain;
      for (
        let j = Math.max(0, cj - reach);
        j <= Math.min(ny, cj + reach);
        j++
      ) {
        for (
          let i = Math.max(0, ci - reach);
          i <= Math.min(nx, ci + reach);
          i++
        ) {
          const ddx = (i / nx - t.x) * kx; // in units of the shorter side
          const ddy = (j / ny - t.y) * ky;
          // Firm across the whole touch, soft only at the edge.
          const q = (ddx * ddx + ddy * ddy) / (r * r);
          const f = Math.exp(-q * q);
          if (f < 0.003) {
            continue;
          }
          const k = j * w + i;
          // Drag the liquid along with the finger (a finger held still holds it still).
          const g = 1 - (1 - Math.min(1, s.grip * f)) ** dt;
          let tu = fvx;
          let tv = fvy;
          // Turning and pinching move points around / away from the touch.
          if (t.swirl) {
            tu += (-ddy * t.swirl) / kx;
            tv += (ddx * t.swirl) / ky;
          }
          if (t.zoom) {
            tu += (ddx * t.zoom) / kx;
            tv += (ddy * t.zoom) / ky;
          }
          if (t.vx || t.vy || t.swirl || t.zoom || t.hold) {
            u[k] += (tu - u[k]) * g;
            v[k] += (tv - v[k]) * g;
          }
          // A drop: push outward, strongest on a ring around the touch.
          if (t.burst) {
            const dist = Math.sqrt(ddx * ddx + ddy * ddy) + 1e-4;
            const ring = (t.burst * f * dist) / r;
            u[k] += ((ddx / dist) * ring) / kx;
            v[k] += ((ddy / dist) * ring) / ky;
          }
        }
      }
    }
    let m = 0;
    for (let k = 0; k < u.length; k++) {
      m = Math.max(m, Math.abs(u[k]), Math.abs(v[k]));
    }
    this.maxSpeed = m;
    this.moving = m > 1e-5 || this.touches.length > 0;
  }

  // Move the warp mesh's texture coordinates by the liquid: the picture flows with it.
  applyToWarp(warpUVs, meshWidth, meshHeight, texsizeX, texsizeY) {
    if (!this.touches.length && !this.moving) {
      return;
    }
    this.resize(texsizeX, texsizeY);
    const minDim = Math.min(texsizeX, texsizeY);
    this.step(texsizeX / minDim, texsizeY / minDim);
    let o = 0;
    for (let iz = 0; iz <= meshHeight; iz++) {
      const sy = iz / meshHeight;
      for (let ix = 0; ix <= meshWidth; ix++) {
        const sx = ix / meshWidth;
        // Sample from where the liquid came from, so the picture moves along with it.
        warpUVs[o] -= this.sample(this.u, sx, sy);
        // (The frame texture is stored upside down compared to the screen, so up is minus.)
        warpUVs[o + 1] += this.sample(this.v, sx, sy);
        o += 2;
      }
    }
  }

  wantsBend() {
    // Only while the bend would be visible (more than a fraction of a pixel).
    return (
      this.settings.bend > 0 &&
      this.nx > 0 &&
      (this.touches.length > 0 || this.maxSpeed * this.settings.bend > 3e-4)
    );
  }

  // The finished image, drawn again with each point taken from where the liquid
  // pushed it from. Springs back as the liquid calms down.
  createBendShader() {
    const gl = this.gl;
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
      uniform sampler2D uImage;
      uniform sampler2D uField;
      uniform float uAmount;
      in vec2 vUv;
      out vec4 fragColor;
      void main(void) {
        vec2 f = texture(uField, vUv).rg;
        vec2 uv = clamp(vUv - f * uAmount, 0.0, 1.0);
        fragColor = vec4(textureLod(uImage, uv, 0.0).rgb, 1.0);
      }`
    );
    gl.compileShader(fs);
    this.bendProgram = gl.createProgram();
    gl.attachShader(this.bendProgram, vs);
    gl.attachShader(this.bendProgram, fs);
    gl.linkProgram(this.bendProgram);
    this.bendPos = gl.getAttribLocation(this.bendProgram, "aPos");
    this.bendImage = gl.getUniformLocation(this.bendProgram, "uImage");
    this.bendField = gl.getUniformLocation(this.bendProgram, "uField");
    this.bendAmount = gl.getUniformLocation(this.bendProgram, "uAmount");
    this.fieldTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.fieldTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  drawBent(imageTexture) {
    const gl = this.gl;
    const w = this.nx + 1;
    const h = this.ny + 1;
    if (!this.fieldData || this.fieldData.length !== w * h * 2) {
      this.fieldData = new Float32Array(w * h * 2);
    }
    for (let k = 0; k < w * h; k++) {
      this.fieldData[k * 2] = this.u[k];
      this.fieldData[k * 2 + 1] = this.v[k];
    }
    gl.useProgram(this.bendProgram);
    gl.disable(gl.BLEND);
    // The preset passes leave sampler objects on units 0 and 1 (with mipmap filtering);
    // take them off for this pass so our textures use their own settings.
    gl.activeTexture(gl.TEXTURE0);
    const sampler0 = gl.getParameter(gl.SAMPLER_BINDING);
    gl.activeTexture(gl.TEXTURE1);
    const sampler1 = gl.getParameter(gl.SAMPLER_BINDING);
    gl.bindSampler(0, null);
    gl.bindSampler(1, null);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.fieldTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RG16F,
      w,
      h,
      0,
      gl.RG,
      gl.FLOAT,
      this.fieldData
    );
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, imageTexture);
    gl.uniform1i(this.bendImage, 0);
    gl.uniform1i(this.bendField, 1);
    gl.uniform1f(this.bendAmount, this.settings.bend);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vertexBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.positions, gl.STATIC_DRAW);
    gl.vertexAttribPointer(this.bendPos, 2, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(this.bendPos);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindSampler(0, sampler0);
    gl.bindSampler(1, sampler1);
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
      this.touchData.set([t.x, 1 - t.y, t.radius || 0.12, t.paint], i * 4);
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
