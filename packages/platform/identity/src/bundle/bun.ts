/* SPDX-License-Identifier: Apache-2.0. */
import { loadProjectFonts } from '../platform/fonts.js';

export const VIRTUAL_FONTS_ID = 'virtual:kgx-fonts';

/** Minimal structural type matching `BunPlugin` without requiring `@types/bun`. */
export interface KgxBunPlugin {
  readonly name: string;
  setup(build: {
    onResolve(
      args: { readonly filter: RegExp },
      callback: (args: { readonly path: string }) => {
        readonly path: string;
        readonly namespace: string;
      },
    ): void;
    onLoad(
      args: { readonly filter: RegExp; readonly namespace: string },
      callback: () => Promise<{ readonly contents: string; readonly loader: 'js' }>,
    ): void;
  }): void;
}

/**
 * Generates an ESM module whose default export (`fonts`) holds `Uint8Array[]` decoded from the
 * project's `.ttf`/`.otf` fonts declared in `kgx.json`, ready for `bun build --compile`.
 */
export async function generateEmbeddedFontsModule(projectDir = '.'): Promise<{
  readonly code: string;
  readonly count: number;
  readonly warnings: readonly string[];
}> {
  const { fonts, warnings } = await loadProjectFonts(projectDir);
  const entries = fonts
    .filter((font) => font.native)
    .map((font) => ({
      family: font.spec.family,
      file: font.spec.file,
      base64: Buffer.from(font.bytes).toString('base64'),
    }));
  const lines = [
    'const decode = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));',
    `export const fontEntries = ${JSON.stringify(entries)}.map((entry) => ({`,
    '  family: entry.family,',
    '  file: entry.file,',
    '  bytes: decode(entry.base64),',
    '}));',
    'export const fonts = fontEntries.map((entry) => entry.bytes);',
    'export default fonts;',
    '',
  ];
  return { code: lines.join('\n'), count: entries.length, warnings };
}

/**
 * Bun plugin that embeds every `.ttf`/`.otf` font from `kgx.json` into a compiled desktop
 * executable under `import fonts from 'virtual:kgx-fonts'`.
 */
export function kgxFontsBunPlugin(options: { readonly project?: string } = {}): KgxBunPlugin {
  return {
    name: 'kgx-fonts',
    setup(build) {
      build.onResolve({ filter: /^virtual:kgx-fonts$/ }, ({ path }) => ({
        path,
        namespace: 'kgx-fonts',
      }));
      build.onLoad({ filter: /.*/, namespace: 'kgx-fonts' }, async () => {
        const { code } = await generateEmbeddedFontsModule(options.project);
        return { contents: code, loader: 'js' };
      });
    },
  };
}
