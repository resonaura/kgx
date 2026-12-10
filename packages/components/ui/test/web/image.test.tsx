// @vitest-environment happy-dom
/* SPDX-License-Identifier: GPL-3.0-or-later. Copyright © 2026 Andrii Vynohradov. */

import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { downscaleImage, SmoothImage } from '../../src/web/index.js';
import { mount, settle } from './mount.js';

const images = (root: ParentNode) => [...root.querySelectorAll('img')];
const sources = (root: ParentNode) => images(root).map((img) => img.getAttribute('src'));

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('SmoothImage', () => {
  it('shows nothing until the first frame has decoded, then fades it in', async () => {
    const decode = vi.spyOn(HTMLImageElement.prototype, 'decode').mockResolvedValue(undefined);
    const { container } = mount(<SmoothImage src="/a.jpg" alt="Porch" />);
    expect(images(container)).toHaveLength(0);
    await settle();
    expect(decode).toHaveBeenCalledTimes(1);
    const [img] = images(container);
    expect(img?.getAttribute('src')).toBe('/a.jpg');
    expect(img?.getAttribute('alt')).toBe('Porch');
    expect(img?.style.objectFit).toBe('cover');
    await settle();
    expect(img?.style.opacity).toBe('1');
  });

  it('keeps the previous frame under the next one, hidden from assistive technology', async () => {
    vi.spyOn(HTMLImageElement.prototype, 'decode').mockResolvedValue(undefined);
    const { container, rerender } = mount(<SmoothImage src="/a.jpg" alt="Porch" />);
    await settle();
    rerender(<SmoothImage src="/b.jpg" alt="Porch" />);
    await settle();
    expect(sources(container)).toEqual(['/a.jpg', '/b.jpg']);
    const [previous, current] = images(container);
    expect(previous?.getAttribute('aria-hidden')).toBe('true');
    expect(previous?.getAttribute('alt')).toBe('');
    expect(current?.getAttribute('alt')).toBe('Porch');
  });

  it('keeps the last frame when a refresh fails to decode', async () => {
    const decode = vi.spyOn(HTMLImageElement.prototype, 'decode').mockResolvedValue(undefined);
    const { container, rerender } = mount(<SmoothImage src="/a.jpg" alt="Porch" />);
    await settle();
    decode.mockRejectedValueOnce(new Error('broken'));
    rerender(<SmoothImage src="/broken.jpg" alt="Porch" />);
    await settle();
    expect(sources(container)).toEqual(['/a.jpg']);
  });

  it('reports which source is on screen once it loads', async () => {
    vi.spyOn(HTMLImageElement.prototype, 'decode').mockResolvedValue(undefined);
    const onLoad = vi.fn<(source: string) => void>();
    const { container } = mount(<SmoothImage src="/a.jpg" alt="Porch" onLoad={onLoad} />);
    await settle();
    act(() => {
      images(container)[0]?.dispatchEvent(new Event('load'));
    });
    expect(onLoad).toHaveBeenCalledWith('/a.jpg');
  });
});

describe('downscaleImage', () => {
  it('leaves an image alone when the saving would be small or there is no target', async () => {
    const image = new Image();
    Object.defineProperty(image, 'naturalWidth', { value: 1000 });
    Object.defineProperty(image, 'naturalHeight', { value: 500 });
    await expect(downscaleImage(image, 900, 450)).resolves.toBeUndefined();
    await expect(downscaleImage(image, 0, 0)).resolves.toBeUndefined();
  });
});
