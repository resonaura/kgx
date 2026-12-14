/* SPDX-License-Identifier: Apache-2.0. */
import { describe, expect, it } from 'vitest';
import { createCanvas } from '@napi-rs/canvas';
import { installImageSampler, sampleImage } from '../src/image/backend.js';
import { NODE_IMAGE_SAMPLER } from '../src/image/node.js';

describe('host image sampling port', () => {
  it('routes through the installed decoder and preserves dimensions and real RGBA', async () => {
    const source = createCanvas(128, 32);
    const context = source.getContext('2d');
    context.fillStyle = '#1256ab';
    context.fillRect(0, 0, 128, 32);
    const sample = await sampleImage(source.toDataURL());
    expect([sample.width, sample.height, sample.sourceWidth, sample.sourceHeight]).toEqual([
      64, 16, 128, 32,
    ]);
    expect(sample.format).toBe('rgba');
    expect(Array.from(sample.pixels)).toEqual(
      Array.from({ length: 64 * 16 }, () => [18, 86, 171, 255]).flat(),
    );
  });

  it('rejects invalid image bytes and replacement of an active decoder', async () => {
    await expect(sampleImage('data:image/png;base64,bm90IGFuIGltYWdl')).rejects.toThrow();
    expect(() => installImageSampler(NODE_IMAGE_SAMPLER)).not.toThrow();
    expect(() => installImageSampler((source) => NODE_IMAGE_SAMPLER(source))).toThrow(
      'already installed',
    );
  });
});
