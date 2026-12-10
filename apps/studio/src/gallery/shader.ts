/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 *
 * A small WebGL2 program for the canvas specimen: a full-screen triangle and an animated
 * fragment shader, tinted with the theme's accent colour.
 */

const VERTEX = `#version 300 es
in vec2 position;
out vec2 uv;
void main() {
  uv = position * 0.5 + 0.5;
  gl_Position = vec4(position, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 uv;
uniform float time;
uniform vec3 accent;
out vec4 color;
void main() {
  float wave = sin(uv.x * 9.0 + time * 1.7) * 0.5 + 0.5;
  float ring = sin(length(uv - 0.5) * 24.0 - time * 3.0) * 0.5 + 0.5;
  vec3 base = mix(accent * 0.35, accent, wave * ring);
  color = vec4(base + 0.08 * vec3(uv, 1.0 - uv.x), 1.0);
}`;

export interface ShaderProgram {
  draw(timeSec: number, width: number, height: number): void;
  dispose(): void;
}

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('WebGL2 could not create a shader.');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader compilation failed.');
  }
  return shader;
}

export function isWebGl2(context: unknown): context is WebGL2RenderingContext {
  return typeof WebGL2RenderingContext !== 'undefined' && context instanceof WebGL2RenderingContext;
}

export function createShaderProgram(
  gl: WebGL2RenderingContext,
  accent: readonly [number, number, number],
): ShaderProgram {
  const program = gl.createProgram();
  if (!program) throw new Error('WebGL2 could not create a program.');
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? 'Shader link failed.');
  }
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'position');
  const time = gl.getUniformLocation(program, 'time');
  const tint = gl.getUniformLocation(program, 'accent');
  return {
    draw(timeSec, width, height) {
      gl.viewport(0, 0, width, height);
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
      gl.uniform1f(time, timeSec);
      gl.uniform3f(tint, accent[0], accent[1], accent[2]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vertex);
      gl.deleteShader(fragment);
    },
  };
}
