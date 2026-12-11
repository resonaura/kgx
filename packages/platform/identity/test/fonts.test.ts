/* SPDX-License-Identifier: Apache-2.0. */
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, createServer } from 'vite';
import { afterAll, describe, expect, it } from 'vitest';
import { generateEmbeddedFontsModule } from '../src/bundle/bun.js';
import { kgxIdentity } from '../src/bundle/vite.js';
import {
  expoConfig,
  expoFontMap,
  inspectFontBytes,
  loadProjectFonts,
  parseIdentity,
  registerWasmFonts,
  webFontsCss,
  webFontsManifest,
  webHead,
} from '../src/index.js';

const LOGO = new URL('../../../../assets/brand/kgx.png', import.meta.url);
const SQUARE_TTF = new URL(
  '../../../../crates/engine/packages/react/src/__tests__/fixtures/kazumigx-test-square.ttf',
  import.meta.url,
);
const root = mkdtempSync(join(tmpdir(), 'kgx-fonts-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

/** Minimal valid WOFF2 header bytes (magic `wOF2` + padding) for format/warning tests. */
const FAKE_WOFF2 = Uint8Array.of(0x77, 0x4f, 0x46, 0x32, 0, 1, 0, 0);

describe('kgx.json fonts schema and validation', () => {
  it('parses static and variable font faces and validates fields', () => {
    const identity = parseIdentity({
      name: 'Notes',
      id: 'com.example.notes',
      fonts: [
        { family: 'KazumiGXTestSquare', file: 'assets/fonts/square.ttf' },
        {
          family: 'Inter',
          file: 'assets/fonts/Inter-Var.woff2',
          weight: [100, 900],
          style: 'italic',
          display: 'optional',
        },
      ],
    });
    expect(identity.fonts).toEqual([
      {
        family: 'KazumiGXTestSquare',
        file: 'assets/fonts/square.ttf',
        format: 'ttf',
        weight: 400,
        style: 'normal',
        display: 'swap',
      },
      {
        family: 'Inter',
        file: 'assets/fonts/Inter-Var.woff2',
        format: 'woff2',
        weight: [100, 900],
        style: 'italic',
        display: 'optional',
      },
    ]);

    expect(() =>
      parseIdentity({
        name: 'Notes',
        id: 'com.example.notes',
        fonts: [{ family: 'Bad', file: '../escape.ttf', weight: [900, 100], style: 'bold' }],
      }),
    ).toThrow(/relative project path[\s\S]*weight must be[\s\S]*style must be/);
  });

  it('validates font binary magic headers', () => {
    expect(inspectFontBytes(readFileSync(SQUARE_TTF))).toBe('ttf');
    expect(inspectFontBytes(Uint8Array.of(0x4f, 0x54, 0x54, 0x4f))).toBe('otf');
    expect(inspectFontBytes(Uint8Array.of(0x77, 0x4f, 0x46, 0x46))).toBe('woff');
    expect(inspectFontBytes(FAKE_WOFF2)).toBe('woff2');
    expect(() => inspectFontBytes(Uint8Array.of(1, 2, 3, 4), 'bad.ttf')).toThrow(
      'bad.ttf does not have a valid TTF, OTF, WOFF or WOFF2 header',
    );
  });
});

describe('fonts across web (DOM + WASM), mobile (Expo) and desktop', () => {
  it('generates @font-face CSS, head link, WASM manifest and Expo config', async () => {
    const identity = parseIdentity({
      name: 'Notes',
      id: 'com.example.notes',
      fonts: [
        { family: 'KazumiGXTestSquare', file: 'assets/fonts/square.ttf', weight: 400 },
        { family: 'Inter', file: 'assets/fonts/Inter.woff2', weight: [100, 900], style: 'italic' },
      ],
    });

    const css = webFontsCss(identity, '/app/');
    expect(css).toContain('font-family: "KazumiGXTestSquare";');
    expect(css).toContain(
      'url("/app/fonts/kazumigxtestsquare-400-normal-0.ttf") format("truetype")',
    );
    expect(css).toContain('font-weight: 100 900;');
    expect(css).toContain('format("woff2")');
    expect(webHead(identity, '/app/')).toContain('<link rel="stylesheet" href="/app/fonts.css" />');

    const manifest = webFontsManifest(identity, '/app/');
    expect(manifest.map((m) => m.native)).toEqual([true, false]);

    const ttfBytes = readFileSync(SQUARE_TTF);
    const registered: Uint8Array[] = [];
    const result = await registerWasmFonts(
      { registerFont: (data) => registered.push(data) },
      manifest,
      async () => new Response(ttfBytes, { status: 200 }),
    );
    expect(result.registered).toBe(1);
    expect(result.skipped).toEqual(['/app/fonts/inter-100-900-italic-1.woff2']);
    expect(registered[0]).toEqual(new Uint8Array(ttfBytes));

    const expo = expoConfig(identity, './assets/icon.png');
    expect(expo.plugins).toEqual([['expo-font', { fonts: ['./assets/fonts/square.ttf'] }]]);
    expect(expoFontMap(identity)).toEqual({ KazumiGXTestSquare: './assets/fonts/square.ttf' });
  });

  it('serves and emits fonts, fonts.css and fonts.json through Vite and embeds them for Bun', async () => {
    const dir = join(root, 'vite-fonts');
    mkdirSync(join(dir, 'assets/fonts'), { recursive: true });
    copyFileSync(LOGO, join(dir, 'assets/icon.png'));
    copyFileSync(SQUARE_TTF, join(dir, 'assets/fonts/square.ttf'));
    writeFileSync(join(dir, 'assets/fonts/web.woff2'), FAKE_WOFF2);
    writeFileSync(
      join(dir, 'kgx.json'),
      JSON.stringify({
        name: 'Notes',
        id: 'com.example.notes',
        fonts: [
          { family: 'KazumiGXTestSquare', file: 'assets/fonts/square.ttf' },
          { family: 'WebOnly', file: 'assets/fonts/web.woff2' },
        ],
      }),
    );
    writeFileSync(
      join(dir, 'index.html'),
      '<!doctype html><html><head><title>x</title></head><body><script type="module" src="/main.js"></script></body></html>',
    );
    writeFileSync(join(dir, 'main.js'), 'export const ok = true;\n');

    // Desktop loader + Bun embedded module.
    const loaded = await loadProjectFonts(dir);
    expect(loaded.nativeBuffers).toHaveLength(1);
    expect(loaded.nativeBuffers[0]).toEqual(new Uint8Array(readFileSync(SQUARE_TTF)));
    expect(loaded.warnings).toHaveLength(1);
    expect(loaded.warnings[0]).toContain('WOFF2');

    const embedded = await generateEmbeddedFontsModule(dir);
    expect(embedded.count).toBe(1);
    expect(embedded.code).toContain('KazumiGXTestSquare');

    // Vite build.
    await build({ root: dir, base: '/app/', logLevel: 'silent', plugins: [kgxIdentity()] });
    const html = readFileSync(join(dir, 'dist/index.html'), 'utf8');
    expect(html).toContain('<link rel="stylesheet" href="/app/fonts.css" />');
    expect(readFileSync(join(dir, 'dist/fonts.css'), 'utf8')).toContain(
      '/app/fonts/kazumigxtestsquare-400-normal-0.ttf',
    );
    expect(readFileSync(join(dir, 'dist/fonts/kazumigxtestsquare-400-normal-0.ttf'))).toEqual(
      readFileSync(SQUARE_TTF),
    );
    const emittedManifest = JSON.parse(readFileSync(join(dir, 'dist/fonts.json'), 'utf8'));
    expect(emittedManifest).toHaveLength(2);

    // Vite dev server.
    const server = await createServer({
      root: dir,
      base: '/app/',
      logLevel: 'silent',
      server: { port: 0, strictPort: false },
      plugins: [kgxIdentity()],
    });
    await server.listen();
    try {
      const address = server.httpServer?.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      const cssRes = await fetch(`http://localhost:${port}/app/fonts.css`);
      expect(cssRes.headers.get('content-type')).toContain('text/css');
      expect(await cssRes.text()).toContain('KazumiGXTestSquare');
      const ttfRes = await fetch(
        `http://localhost:${port}/app/fonts/kazumigxtestsquare-400-normal-0.ttf`,
      );
      expect(ttfRes.headers.get('content-type')).toBe('font/ttf');
      expect(new Uint8Array(await ttfRes.arrayBuffer())).toEqual(
        new Uint8Array(readFileSync(SQUARE_TTF)),
      );
    } finally {
      await server.close();
    }
  });
});
