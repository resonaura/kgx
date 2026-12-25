// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { inflateSync } from 'node:zlib';
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mizu } from '@kgx/theme-mizu';
import { KgxUiProvider } from '@kgx/ui';
import { createMockFiles, createMockMediaBridge } from '../../src/mocks/disk.js';
import { FilesApp } from '../../src/programs/index.js';
import { encodeClip, parseClip } from '../../src/programs/media/clips.js';
import { encodePng, renderSamplePhotoPng } from '../../src/programs/media/png.js';
import {
  buildSamplePdf,
  computeAutoEnhance,
  DEFAULT_PHOTO_EDIT,
  extractPdfPageText,
  gradeImagePixels,
  parsePdf,
  ViewerApp,
  viewerMenus,
  ViewerSession,
  writePdf,
} from '../../src/programs/viewer/index.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

const cleanups: (() => void)[] = [];
afterEach(() => {
  cleanups.splice(0).forEach((fn) => fn());
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

async function mount(node: React.ReactNode): Promise<HTMLElement> {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(960);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(620);
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(
      <KgxUiProvider design={mizu} mode="dark" viewport={{ reducedMotion: true }}>
        {node}
      </KgxUiProvider>,
    );
  });
  cleanups.push(() => act(() => root.unmount()));
  return host;
}

describe('PNG encoder and sample photography', () => {
  it('writes a standards-compliant PNG whose IDAT zlib stream inflates losslessly', () => {
    const w = 16;
    const h = 12;
    const rgba = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const at = (y * w + x) * 4;
        rgba[at] = (x * 16) & 255;
        rgba[at + 1] = (y * 20) & 255;
        rgba[at + 2] = ((x + y) * 9) & 255;
        rgba[at + 3] = 255;
      }
    }
    const png = encodePng(rgba, w, h);
    expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    // Extract IDAT chunk (right after 8-byte sig + 25-byte IHDR)
    const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
    const idatLen = view.getUint32(33, false);
    const idatType = String.fromCharCode(png[37]!, png[38]!, png[39]!, png[40]!);
    expect(idatType).toBe('IDAT');
    const inflated = inflateSync(png.subarray(41, 41 + idatLen));
    expect(inflated.length).toBe((w * 4 + 1) * h);
    // Unfilter PNG Sub filter and verify exact byte-for-byte match
    const decoded = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      expect(inflated[y * (w * 4 + 1)]).toBe(1);
      for (let i = 0; i < w * 4; i += 1) {
        const raw = inflated[y * (w * 4 + 1) + 1 + i] ?? 0;
        const left = i >= 4 ? (decoded[y * w * 4 + i - 4] ?? 0) : 0;
        decoded[y * w * 4 + i] = (raw + left) & 255;
      }
    }
    expect(decoded).toEqual(rgba);
  });

  it('generates compact valid sample landscape PNGs and cinema clips', () => {
    const photo = renderSamplePhotoPng('kyoto-dusk', 120, 80);
    expect(photo.byteLength).toBeGreaterThan(200);
    expect(photo.byteLength).toBeLessThan(40_000);
    const clip = {
      scene: 'coastal' as const,
      title: 'Coastal Drift',
      duration: 14,
      width: 960,
      height: 540,
      fps: 30,
    };
    expect(parseClip(encodeClip(clip))).toEqual(clip);
    expect(parseClip(photo)).toBeNull();
  });
});

describe('PDF parser, editor, search, and binary writer', () => {
  it('round-trips multi-page PDFs with page edits, rotations, metadata, and markup', async () => {
    const raw = buildSamplePdf('field-guide');
    const header = new TextDecoder('latin1').decode(raw.subarray(0, 8));
    expect(header).toBe('%PDF-1.7');

    const parsed = await parsePdf(raw);
    expect(parsed.title).toBe('Desktop Field Guide');
    expect(parsed.pages).toHaveLength(4);
    const p1Text = extractPdfPageText(parsed.pages[0]!)
      .map((span) => span.text)
      .join(' ');
    expect(p1Text).toContain('Desktop Field Guide');

    // Edit through ViewerSession: rotate, insert blank page, reorder, add highlight + signature + note
    const bridge = createMockMediaBridge();
    const session = new ViewerSession(bridge);
    await session.openById('Documents/Field Guide.pdf');
    expect(session.state().pdf?.pages).toHaveLength(4);

    await session.setPdfSearch('Grain');
    expect(session.state().pdfMatches.length).toBeGreaterThan(0);

    session.rotatePdfPage(0, 90);
    session.addMarkup({
      id: 'hl-1',
      kind: 'highlighter',
      points: [
        { x: 0.1, y: 0.2 },
        { x: 0.6, y: 0.2 },
      ],
      color: '#ffcc00',
      strokeWidth: 4,
      opacity: 0.9,
    });
    session.addMarkup({
      id: 'txt-1',
      kind: 'text',
      x: 0.2,
      y: 0.5,
      text: 'Approved',
      fontSize: 16,
      color: '#007aff',
      strokeWidth: 2,
      opacity: 1,
    });
    session.insertBlankPage(0);
    expect(session.state().pdf?.pages).toHaveLength(5);
    session.movePdfPage(1, 1);
    session.updatePdfInfo({ author: 'Andrii' });
    await session.save();

    // Reload saved PDF bytes from bridge and confirm edits + markup persisted in real PDF binary
    const savedBytes = await bridge.read('Documents/Field Guide.pdf');
    const savedAscii = new TextDecoder('latin1').decode(savedBytes);
    expect(savedAscii).toContain('xref');
    expect(savedAscii).toContain('%%EOF');
    expect(savedAscii).toContain('(Approved) Tj');

    const reloaded = await parsePdf(savedBytes);
    expect(reloaded.author).toBe('Andrii');
    expect(reloaded.pages).toHaveLength(5);
    expect(reloaded.pages[0]?.rotation).toBe(90);
    expect(reloaded.pages[0]?.markup).toHaveLength(2);

    // Undo / redo works on PDF edits
    session.undo();
    expect(session.state().pdf?.author).not.toBe('Andrii');
    session.redo();
    expect(session.state().pdf?.author).toBe('Andrii');

    // Standalone writePdf handles deletions cleanly
    const shrunk = await parsePdf(writePdf({ ...reloaded, pages: reloaded.pages.slice(0, 2) }));
    expect(shrunk.pages).toHaveLength(2);
  });
});

describe('Photo grading, presets, organic film grain, and histogram', () => {
  const flatGray = (w: number, h: number, r: number, g: number, b: number): Uint8ClampedArray => {
    const out = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < out.length; i += 4) {
      out[i] = r;
      out[i + 1] = g;
      out[i + 2] = b;
      out[i + 3] = 255;
    }
    return out;
  };

  it('applies Noir monochrome, Matte fade, and luminance-weighted monochrome vs color grain', () => {
    const src = flatGray(32, 32, 180, 120, 70);
    const noir = gradeImagePixels(src, 32, 32, { ...DEFAULT_PHOTO_EDIT, preset: 'noir' });
    expect(noir.pixels[0]).toBe(noir.pixels[1]);
    expect(noir.pixels[1]).toBe(noir.pixels[2]);
    expect(noir.histogram.peak).toBeGreaterThan(0);

    const black = flatGray(16, 16, 0, 0, 0);
    const faded = gradeImagePixels(black, 16, 16, {
      ...DEFAULT_PHOTO_EDIT,
      adjustments: { ...DEFAULT_PHOTO_EDIT.adjustments, fade: 80 },
    });
    expect(faded.pixels[0]).toBeGreaterThan(20);

    // Monochrome grain varies luminance while keeping R === G === B on neutral gray
    const gray = flatGray(24, 24, 128, 128, 128);
    const monoGrain = gradeImagePixels(gray, 24, 24, {
      ...DEFAULT_PHOTO_EDIT,
      grain: { amount: 75, size: 1.2, colored: false, seed: 7 },
    });
    const values = new Set<number>();
    for (let i = 0; i < monoGrain.pixels.length; i += 4) {
      expect(monoGrain.pixels[i]).toBe(monoGrain.pixels[i + 1]);
      values.add(monoGrain.pixels[i] ?? 0);
    }
    expect(values.size).toBeGreaterThan(8);

    // Color grain diverges across RGB channels
    const colorGrain = gradeImagePixels(gray, 24, 24, {
      ...DEFAULT_PHOTO_EDIT,
      grain: { amount: 80, size: 1.2, colored: true, seed: 7 },
    });
    let diverged = 0;
    for (let i = 0; i < colorGrain.pixels.length; i += 4) {
      if (colorGrain.pixels[i] !== colorGrain.pixels[i + 2]) diverged += 1;
    }
    expect(diverged).toBeGreaterThan(100);

    const auto = computeAutoEnhance(src);
    expect(typeof auto.contrast).toBe('number');
  });
});

describe('Files thumbnails, Quick View, and Viewer UI integration', () => {
  it('renders media thumbnails in Files, opens Quick View on Space, steps siblings, and hands off to Viewer', async () => {
    const opened: string[] = [];
    const media = createMockMediaBridge();
    const disk = createMockFiles({ file: (id) => opened.push(id) });
    const host = await mount(
      <FilesApp window={{ width: 960, height: 560 }} disk={disk} media={media} first="Pictures" />,
    );
    await vi.waitFor(() => {
      expect(host.querySelector('[data-kgx-kind="file-thumbnail-image"]')).not.toBeNull();
    });

    const photoBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Kyoto Dusk.png"]');
    expect(photoBtn).not.toBeNull();
    await act(async () => {
      photoBtn?.click();
    });
    await act(async () => {
      photoBtn?.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    });
    const dialog = host.querySelector('[data-kgx-kind="quick-view"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain('Kyoto Dusk.png');

    // Step to next file via ArrowRight
    await act(async () => {
      dialog?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    expect(host.querySelector('[data-kgx-kind="quick-view"]')?.textContent).not.toContain(
      'Kyoto Dusk.png',
    );

    // Open hands the file over and dismisses Quick View
    const openBtn = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent === 'Open',
    );
    expect(openBtn).toBeDefined();
    await act(async () => {
      openBtn?.click();
    });
    expect(opened).toHaveLength(1);
    expect(host.querySelector('[data-kgx-kind="quick-view"]')).toBeNull();
  });

  it('renders ViewerApp with Film Grain presets, inspector tabs, Contact Sheet, and Menu Bar entries', async () => {
    const media = createMockMediaBridge();
    const session = new ViewerSession(media);
    await session.openById('Pictures/Kyoto Dusk.png');
    const host = await mount(<ViewerApp window={{ width: 960, height: 640 }} session={session} />);
    expect(host.querySelector('[data-kgx-kind="viewer"]')).not.toBeNull();
    expect(host.textContent).toContain('Kyoto Dusk.png');
    expect(host.querySelector('[data-kgx-kind="viewer-inspector"]')).toBeNull();
    act(() => session.toggleInspector('filters'));
    expect(host.textContent).toContain('FILM GRAIN & OPTICS');

    // Select a film preset via UI
    const noirBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Preset Noir"]');
    expect(noirBtn).not.toBeNull();
    await act(async () => {
      noirBtn?.click();
    });
    expect(session.state().photoEdit.preset).toBe('noir');
    expect(session.state().photoEdit.grain.amount).toBeGreaterThan(0);
    expect(session.state().dirty).toBe(true);

    // Menu bar reflects Viewer state
    const menus = viewerMenus(session);
    expect(menus.map((m) => m.id)).toEqual(['file', 'edit', 'view', 'tools', 'go']);

    // Switch to Contact Sheet
    const sheetBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Contact Sheet"]');
    await act(async () => {
      sheetBtn?.click();
    });
    expect(host.querySelector('[aria-label="Contact Sheet"]')).not.toBeNull();
  });
});
