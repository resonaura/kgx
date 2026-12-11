/* SPDX-License-Identifier: Apache-2.0. */
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import {
  IdentityError,
  slug,
  type AppIdentity,
  type FontFaceSpec,
  type FontFormat,
} from '../config/identity.js';
import { readIdentity } from '../config/load.js';

const CSS_FORMAT: Readonly<Record<FontFormat, string>> = {
  ttf: 'truetype',
  otf: 'opentype',
  woff2: 'woff2',
  woff: 'woff',
};

export const FONT_MIME_TYPES: Readonly<Record<`.${FontFormat}`, string>> = {
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

/** True for formats native desktop, mobile (Expo) and WASM `registerFont` accept. */
export const isNativeFontFormat = (format: FontFormat): boolean =>
  format === 'ttf' || format === 'otf';

/**
 * Checks a font file's magic header bytes without external tools.
 * Recognizes TrueType (`00 01 00 00`, `true`), OpenType (`OTTO`), WOFF (`wOFF`), and WOFF2 (`wOF2`).
 */
export function inspectFontBytes(bytes: Uint8Array, label = 'font file'): FontFormat {
  if (bytes.length < 4) throw new IdentityError([`${label} is too short to be a font`]);
  const [b0, b1, b2, b3] = [bytes[0] ?? 0, bytes[1] ?? 0, bytes[2] ?? 0, bytes[3] ?? 0];
  if (
    (b0 === 0x00 && b1 === 0x01 && b2 === 0x00 && b3 === 0x00) ||
    (b0 === 0x74 && b1 === 0x72 && b2 === 0x75 && b3 === 0x65)
  ) {
    return 'ttf';
  }
  if (b0 === 0x4f && b1 === 0x54 && b2 === 0x54 && b3 === 0x4f) return 'otf';
  if (b0 === 0x77 && b1 === 0x4f && b2 === 0x46 && b3 === 0x32) return 'woff2';
  if (b0 === 0x77 && b1 === 0x4f && b2 === 0x46 && b3 === 0x46) return 'woff';
  throw new IdentityError([`${label} does not have a valid TTF, OTF, WOFF or WOFF2 header`]);
}

/** Reads and header-validates one font file declared in `kgx.json`. */
export async function readFontFile(dir: string, path: string): Promise<Uint8Array> {
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await readFile(join(dir, path)));
  } catch {
    throw new IdentityError([`font file ${path} is missing`]);
  }
  inspectFontBytes(bytes, `font file ${path}`);
  return bytes;
}

/** Deterministic output path under `<base>fonts/` for a declared font face. */
export function webFontAssetPath(font: FontFaceSpec, index: number): string {
  const family = slug(font.family) || 'font';
  const weight = Array.isArray(font.weight)
    ? `${font.weight[0]}-${font.weight[1]}`
    : `${font.weight}`;
  return `fonts/${family}-${weight}-${font.style}-${index}.${font.format}`;
}

const escapeCss = (value: string): string => value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

/** `@font-face` stylesheet for every font declared in `kgx.json`, under `base`. */
export function webFontsCss(identity: AppIdentity, base = ''): string {
  if (!identity.fonts.length) return '';
  return (
    identity.fonts
      .map((font, index) => {
        const asset = webFontAssetPath(font, index);
        const weight = Array.isArray(font.weight)
          ? `${font.weight[0]} ${font.weight[1]}`
          : String(font.weight);
        return [
          '@font-face {',
          `  font-family: "${escapeCss(font.family)}";`,
          `  src: url("${escapeCss(`${base}${asset}`)}") format("${CSS_FORMAT[font.format]}");`,
          `  font-weight: ${weight};`,
          `  font-style: ${font.style};`,
          `  font-display: ${font.display};`,
          '}',
        ].join('\n');
      })
      .join('\n\n') + '\n'
  );
}

export interface WebFontManifestEntry {
  readonly family: string;
  readonly url: string;
  readonly format: FontFormat;
  readonly weight: number | readonly [number, number];
  readonly style: FontFaceSpec['style'];
  /** True when the browser WASM engine (`registerFont`) can load this font directly. */
  readonly native: boolean;
}

/** JSON manifest describing the app's fonts so a WASM app can fetch and register them at start. */
export function webFontsManifest(identity: AppIdentity, base = ''): WebFontManifestEntry[] {
  return identity.fonts.map((font, index) => ({
    family: font.family,
    url: `${base}${webFontAssetPath(font, index)}`,
    format: font.format,
    weight: font.weight,
    style: font.style,
    native: isNativeFontFormat(font.format),
  }));
}

export interface WasmFontRegistrar {
  registerFont(data: Uint8Array): void;
}

/** Fetches every TTF/OTF entry from a `fonts.json` manifest and registers it with the WASM engine. */
export async function registerWasmFonts(
  renderer: WasmFontRegistrar,
  entries: readonly WebFontManifestEntry[],
  fetchFn: typeof fetch = fetch,
): Promise<{ readonly registered: number; readonly skipped: readonly string[] }> {
  let registered = 0;
  const skipped: string[] = [];
  for (const entry of entries) {
    if (!entry.native) {
      skipped.push(entry.url);
      continue;
    }
    const response = await fetchFn(entry.url);
    if (!response.ok) {
      throw new Error(`Failed to fetch font ${entry.url}: HTTP ${response.status}`);
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    inspectFontBytes(bytes, entry.url);
    renderer.registerFont(bytes);
    registered += 1;
  }
  return { registered, skipped };
}

export interface LoadedFont {
  readonly spec: FontFaceSpec;
  readonly bytes: Uint8Array;
  readonly native: boolean;
}

export interface ProjectFonts {
  readonly identity: AppIdentity;
  readonly fonts: readonly LoadedFont[];
  /** Ready to pass to `@kgx/react`'s `render(node, { fonts })`. */
  readonly nativeBuffers: readonly Uint8Array[];
  readonly warnings: readonly string[];
}

/** Reads every font declared in `kgx.json` for a desktop or build-time consumer. */
export async function loadProjectFonts(projectDir = '.'): Promise<ProjectFonts> {
  const dir = resolve(projectDir);
  const identity = await readIdentity(dir);
  const fonts: LoadedFont[] = [];
  const nativeBuffers: Uint8Array[] = [];
  const warnings: string[] = [];
  for (const spec of identity.fonts) {
    const bytes = await readFontFile(dir, spec.file);
    const native = isNativeFontFormat(spec.format);
    fonts.push({ spec, bytes, native });
    if (native) {
      nativeBuffers.push(bytes);
    } else {
      warnings.push(
        `Font "${spec.family}" (${spec.file}) is ${spec.format.toUpperCase()}; native desktop and mobile require .ttf or .otf.`,
      );
    }
  }
  return { identity, fonts, nativeBuffers, warnings };
}
