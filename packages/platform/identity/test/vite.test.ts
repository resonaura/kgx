/* SPDX-License-Identifier: Apache-2.0. */
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, createServer } from 'vite';
import { afterAll, describe, expect, it } from 'vitest';
import { kgxIdentity } from '../src/bundle/vite.js';
import { decodePng, readIco } from '../src/index.js';

const root = mkdtempSync(join(tmpdir(), 'kgx-vite-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

function project(name: string): string {
  const dir = join(root, name);
  mkdirSync(join(dir, 'assets'), { recursive: true });
  copyFileSync(
    new URL('../../../../assets/brand/kgx.png', import.meta.url),
    join(dir, 'assets/icon.png'),
  );
  writeFileSync(
    join(dir, 'kgx.json'),
    JSON.stringify({
      name: 'Notes & Co',
      id: 'com.example.notes',
      description: 'Plain notes',
      documents: [{ name: 'Note', extensions: ['note'] }],
    }),
  );
  writeFileSync(
    join(dir, 'index.html'),
    '<!doctype html><html><head><title>old</title></head><body><script type="module" src="/main.js"></script></body></html>',
  );
  writeFileSync(join(dir, 'main.js'), 'document.body.dataset.ready = "yes";\n');
  return dir;
}

describe('kgxIdentity for Vite', () => {
  it('emits the icons and manifest and writes the head on build, under the base path', async () => {
    const dir = project('build');
    await build({ root: dir, base: '/app/', logLevel: 'silent', plugins: [kgxIdentity()] });
    const html = readFileSync(join(dir, 'dist/index.html'), 'utf8');
    expect(html).toContain('<title>Notes &amp; Co</title>');
    expect(html).not.toContain('<title>old</title>');
    expect(html).toContain('<link rel="manifest" href="/app/manifest.webmanifest" />');
    expect(html).toContain('<script type="module" crossorigin src="/app/assets/');
    expect(readIco(readFileSync(join(dir, 'dist/favicon.ico'))).map((e) => e.size)).toEqual([
      48, 32, 16,
    ]);
    expect(decodePng(readFileSync(join(dir, 'dist/icons/icon-512.png'))).width).toBe(512);
    const manifest = JSON.parse(readFileSync(join(dir, 'dist/manifest.webmanifest'), 'utf8'));
    expect(manifest.file_handlers[0].accept).toEqual({ 'application/x-notes-note': ['.note'] });
  });

  it('serves them in dev under the base path', async () => {
    const dir = project('dev');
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
      const at = (path: string) => fetch(`http://localhost:${port}${path}`);
      const page = await (await at('/app/')).text();
      expect(page).toContain('<title>Notes &amp; Co</title>');
      expect(page).toContain('href="/app/favicon.ico"');
      const favicon = await at('/app/favicon.ico');
      expect(favicon.headers.get('content-type')).toBe('image/x-icon');
      expect(readIco(new Uint8Array(await favicon.arrayBuffer())).length).toBe(3);
      const manifest = await at('/app/manifest.webmanifest');
      expect((await manifest.json()).name).toBe('Notes & Co');
    } finally {
      await server.close();
    }
  });
});
