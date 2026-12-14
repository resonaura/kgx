/* SPDX-License-Identifier: Apache-2.0. */
import * as canvas from '@kgx/renderer-canvas';
import * as ui from '@kgx/ui';
import * as charts from '@kgx/charts';
import * as terminal from '@kgx/terminal';
import { installImageSampler, KGX_CONTENT_HOST, type ImageSampler } from '@kgx/renderer-native';

function require(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function verify(backend: canvas.CanvasBackend, sampler: ImageSampler, hardware: boolean) {
  let missing = false;
  try {
    canvas.createNativeCanvas();
  } catch (error) {
    missing = error instanceof Error && error.message.includes('Install a canvas backend');
  }
  require(missing, 'Missing backend did not fail clearly');
  canvas.installCanvasBackend(backend);
  canvas.installCanvasBackend(backend);
  let replaced = false;
  try {
    canvas.installCanvasBackend({ ...backend });
  } catch {
    replaced = true;
  }
  require(replaced, 'An active realm accepted replacement of its canvas backend');
  installImageSampler(sampler);
  canvas.installKgxCanvasGlobals();
  require(typeof ui.Button === 'function' &&
    typeof charts.KgxChart === 'function', 'Catalogue lost UI/charts');
  require(typeof KGX_CONTENT_HOST.renderImage === 'function', 'Native image surface missing');
  const surface = canvas.createNativeCanvas(14, 8);
  try {
    const ctx = surface.getContext('2d');
    require(ctx, 'No real 2D context');
    ctx.fillStyle = '#1256ab';
    ctx.fillRect(0, 0, 14, 8);
    ctx.fillStyle = '#ef4532';
    ctx.fillRect(2, 3, 5, 2);
    const frame = surface.__readRgbaPixels();
    require(frame?.width === 14 && frame.height === 8, 'Wrong 2D dimensions');
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 14; x++) {
        const expected =
          x >= 2 && x < 7 && y >= 3 && y < 5 ? [239, 69, 50, 255] : [18, 86, 171, 255];
        const at = (y * 14 + x) * 4;
        require(expected.every((v, c) => frame.pixels[at + c] === v), `Wrong Skia pixel ${x},${y}`);
      }
    const sample = await sampler(surface.toDataURL());
    require(sample.width === 14 &&
      sample.height === 8 &&
      sample.pixels.every((v, i) => v === frame.pixels[i]), 'Image sampling lost pixels');
    const child = surface.ownerDocument.createElement('canvas');
    require(child instanceof canvas.KgxCanvasElement, 'Nested canvas lost backend');
    try {
      child.width = 5;
      child.height = 3;
      const nested = child.getContext('2d');
      require(nested, 'No nested context');
      const ImageData = backend.ImageData;
      nested.putImageData(new ImageData(new Uint8ClampedArray([7, 14, 21, 255]), 1, 1), 2, 1);
      const pixels = child.__readRgbaPixels();
      require(pixels?.width === 5 &&
        pixels.pixels[(1 * 5 + 2) * 4] === 7, 'ImageData/resize failed across realm');
    } finally {
      child.dispose();
    }
  } finally {
    surface.dispose();
  }

  const target = canvas.createNativeCanvas(240, 120);
  const engine = new terminal.KgxXtermEngine({ readOnly: false, themeMode: 'dark' });
  try {
    engine.attachCanvas(target);
    engine.fitToPixels(240, 120);
    await new Promise<void>((resolve) =>
      engine.write('\x1b[38;2;90;200;250mVM terminal: Привет\x1b[0m\r\n', resolve),
    );
    engine.renderNow();
    require(engine
      .getPlainText()
      .includes('VM terminal: Привет'), 'ANSI/Unicode terminal parsing failed');
    require(engine.search('VM', { regex: false, wholeWord: true, caseSensitive: true })
      .resultCount === 1, 'Terminal search failed');
    engine.selectLine(0);
    require(engine.getSelection().includes('VM terminal:'), 'Terminal selection failed');
    const frame = target.__readRgbaPixels();
    require(frame?.width === 480 && frame.height === 240, 'Terminal backing resolution failed');
    let colored = 0;
    for (let i = 0; i < frame.pixels.length; i += 4)
      if (frame.pixels[i + 2] === 250 && frame.pixels[i + 1] === 200 && frame.pixels[i] === 90)
        colored++;
    require(colored > 10, 'ANSI truecolor glyphs were not painted by Skia');
  } finally {
    engine.dispose();
    target.dispose();
  }

  if (hardware) {
    const target = canvas.createNativeCanvas(8, 6);
    try {
      const gl = target.getContext('webgl2', { antialias: false });
      require(gl, 'No real WebGL2 context');
      gl.clearColor(1, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      target.flush();
      const frame = target.__readRgbaPixels();
      require(frame?.width === 8 && frame.height === 6, 'Wrong GL frame dimensions');
      for (let i = 0; i < frame.pixels.length; i += 4)
        require(frame.pixels[i] === 255 &&
          frame.pixels[i + 1] === 0 &&
          frame.pixels[i + 2] === 0 &&
          frame.pixels[i + 3] === 255, 'Wrong GL clear pixel');
      require(target
        .toDataURL()
        .startsWith('data:image/png;base64,'), 'GL framebuffer could not encode through the host');
    } finally {
      target.dispose();
    }
  }
}
Reflect.set(globalThis, 'KazumiGXVerifyPorts', verify);
