/*
 * KazumiGX — originally developed as part of Haus.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

/*
 * Ported from the transpiler cases of Haus packages/ui/test/canvas-and-terminal.test.ts @ 93580b8f;
 * the keymap and xterm engine cases live in @kazumigx/terminal.
 */

import { describe, expect, it } from 'vitest';
import { transpileWebGlShader } from '../src/index.js';

const VERTEX_SHADER = 0x8b31;
const FRAGMENT_SHADER = 0x8b30;

describe('GPUI WebGL GLSL transpiler', () => {
  it('translates WebGL2 GLSL ES 3.00 and strips ES precision lines for desktop Core Profile', () => {
    const src = [
      '#version 300 es',
      'precision highp float;',
      'precision highp sampler2DArray;',
      '#extension GL_EXT_color_buffer_float : require',
      'in vec3 position;',
      'void main() { gl_Position = vec4(position, 1.0); }',
    ].join('\n');
    const out = transpileWebGlShader(src, VERTEX_SHADER, 410);
    expect(out.isEs300).toBe(true);
    expect(out.source.startsWith('#version 410 core\n')).toBe(true);
    expect(out.source).not.toContain('precision highp');
    expect(out.source).not.toContain('GL_EXT_color_buffer_float');
    expect(out.source).toContain('in vec3 position;');
  });

  it('translates legacy WebGL1 GLSL ES 1.00 fragment shaders to Core Profile outputs', () => {
    const src = [
      'precision mediump float;',
      'varying vec2 vUv;',
      'uniform sampler2D uTex;',
      'void main() { gl_FragColor = texture2D(uTex, vUv); }',
    ].join('\n');
    const out = transpileWebGlShader(src, FRAGMENT_SHADER, 330);
    expect(out.isEs300).toBe(false);
    expect(out.source.startsWith('#version 330 core\nout vec4 _hausFragColor;\n')).toBe(true);
    expect(out.source).toContain('in vec2 vUv;');
    expect(out.source).toContain('_hausFragColor = texture(uTex, vUv);');
  });
});
