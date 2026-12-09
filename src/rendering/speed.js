/*
 * Slow motion: how fast every preset moves (renderer.speed, 1 = as made).
 *
 * Every MilkDrop frame is built from the previous one. Keeping only `speed` of each new
 * frame and the rest of the previous one makes the whole picture evolve at about that
 * pace, whatever moves it (the warp mesh, a preset's own warp shader, its waves and
 * shapes). The renderer also runs the preset's clock at `speed`. Done after everything
 * is drawn into the frame, so the picture keeps its brightness (trails just linger, as
 * they would in slow motion). At speed 1 nothing changes.
 */
export default class FrameBlend {
  constructor(gl) {
    this.gl = gl;
    this.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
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
      precision mediump float;
      uniform sampler2D uPrev;
      in vec2 vUv;
      out vec4 fragColor;
      void main(void) {
        fragColor = vec4(textureLod(uPrev, vUv, 0.0).rgb, 1.0);
      }`
    );
    gl.compileShader(fs);
    this.program = gl.createProgram();
    gl.attachShader(this.program, vs);
    gl.attachShader(this.program, fs);
    gl.linkProgram(this.program);
    this.aPos = gl.getAttribLocation(this.program, "aPos");
    this.uPrev = gl.getUniformLocation(this.program, "uPrev");
  }

  // Into the bound framebuffer (the new frame): new * speed + previous * (1 - speed).
  draw(prevTexture, speed) {
    if (speed >= 1) {
      return;
    }
    const gl = this.gl;
    gl.useProgram(this.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.vertexAttribPointer(this.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(this.aPos);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, prevTexture);
    // Other passes leave sampler objects bound; they would override this texture's filtering.
    const sampler = gl.getParameter(gl.SAMPLER_BINDING);
    gl.bindSampler(0, null);
    gl.uniform1i(this.uPrev, 0);
    gl.enable(gl.BLEND);
    gl.blendColor(0, 0, 0, 1 - speed);
    gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindSampler(0, sampler);
  }
}
