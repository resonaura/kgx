/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createWebAppHost } from '@kgx/app/web';
import { SAMPLE_MEDIA_SPECS, sampleMediaBytes } from '@kgx/desktop/programs';
import type { AppInfo } from '@kgx/yuzu-host';
import { createPageSystem, type DiskImage, type LocalSystem } from '@kgx/yuzu-host/web';

const HOME = '/home/yuzu';
const FOLDERS = ['Desktop', 'Documents', 'Downloads', 'Music', 'Pictures', 'Videos'];
const TIME = Date.UTC(2026, 11, 20, 18, 30);

const WELCOME_RTF = [
  '{\\rtf1\\ansi\\ansicpg1252\\deff0\\uc1',
  '{\\fonttbl{\\f0\\fswiss Helvetica Neue;}{\\f1\\froman Georgia;}{\\f2\\fmodern Menlo;}}',
  '{\\colortbl;\\red38\\green116\\blue232;\\red255\\green224\\blue138;}',
  '\\pard\\ql {\\b\\fs48 Welcome to YuzuOS Editor}\\par',
  '\\pard\\ql {\\fs28 Edit }{\\b\\fs28 Rich Text}{\\fs28  documents (}{\\f2\\fs26 .rtf, .docx, .doc, .odt, .html}{\\fs28 ) and }{\\cf1\\b\\fs28 source code}{\\fs28  with automatic language detection, syntax highlighting, and smart hanging-indent wrapping.}\\par',
  '\\pard\\ql {\\fs28 • Press }{\\b\\fs28 \\u8679?\\u8984?T}{\\fs28  to convert between Rich Text and Plain/Code mode.}\\par',
  '\\pard\\ql {\\fs28 • Open }{\\highlight2\\fs28 Guide.md}{\\fs28  for live split Markdown preview.}\\par',
  '}',
].join('\n');

const GUIDE_MD = [
  '# YuzuOS Editor Guide',
  '',
  'A modern document & code editor built on **KazumiGX**.',
  '',
  '## Highlights',
  '- [x] Rich documents: `.rtf`, `.docx`, `.doc`, `.odt`, `.html`',
  '- [x] Automatic language detection for **250+ languages** & Markdown',
  '- [x] Smart auto-indentation and hanging-indent soft wrapping',
  '- [x] Theme-driven syntax & highlight colors across Light and Dark modes',
  '',
  '## Sample Code',
  '```ts',
  'export function greet(os: string): string {',
  '  return `Hello from ${os}!`;',
  '}',
  '```',
  '',
  '| Format | Read | Write |',
  '| --- | --- | --- |',
  '| RTF | Yes | Yes |',
  '| DOCX | Yes | Yes |',
  '| DOC (OLE2) | Yes | Saves as DOCX |',
  '| ODT | Yes | Yes |',
].join('\n');

const SHADER_TS = [
  'export interface GlassParams {',
  '  readonly blurRadius: number;',
  '  readonly refraction: number;',
  '  readonly tintAlpha: number;',
  '}',
  '',
  'export function interpolateGlass(a: GlassParams, b: GlassParams, t: number): GlassParams {',
  '  const clamped = Math.max(0, Math.min(1, t));',
  '  return {',
  '    blurRadius: a.blurRadius + (b.blurRadius - a.blurRadius) * clamped,',
  '    refraction: a.refraction + (b.refraction - a.refraction) * clamped,',
  '    tintAlpha: a.tintAlpha + (b.tintAlpha - a.tintAlpha) * clamped,',
  '  };',
  '}',
  '',
].join('\n');

const MAIN_RS = [
  '#[derive(Debug, Clone)]',
  'pub struct WindowFrame {',
  '    pub width: f32,',
  '    pub height: f32,',
  '}',
  '',
  'impl WindowFrame {',
  '    pub fn aspect_ratio(&self) -> f32 {',
  '        self.width / self.height.max(1.0)',
  '    }',
  '}',
  '',
  'fn main() {',
  '    let frame = WindowFrame { width: 1280.0, height: 800.0 };',
  '    println!("Aspect ratio: {:.2}", frame.aspect_ratio());',
  '}',
  '',
].join('\n');

const FILES: Readonly<Record<string, string>> = {
  'Desktop/To Do.txt': 'Water the yuzu\nCall the framer\nReturn the books\n',
  'Documents/Welcome.rtf': WELCOME_RTF,
  'Documents/Guide.md': GUIDE_MD,
  'Documents/Code/glass.ts': SHADER_TS,
  'Documents/Code/main.rs': MAIN_RS,
  'Documents/Code/settings.json':
    '{\n  "theme": "mizu",\n  "indent": 2,\n  "autoDetectLanguage": true\n}\n',
  'Documents/Budget 2026.txt': 'Rent 900\nFood 320\nBooks 45\nTrips 210\n',
  'Documents/Garden/Plants.txt': 'Yuzu, two pots\nMint\nThyme\n',
  'Documents/Garden/Spring.txt': 'Repot the yuzu in March.\n',
  'Documents/Letter.txt': 'Dear Hana,\n\nthe tree has its first fruit.\n',
  'Documents/Recipes/Rice.txt': 'One cup of rice, one and a quarter of water.\n',
  'Documents/Recipes/Soup.txt': 'Dashi, tofu, spring onion, a strip of yuzu peel.\n',
  'Documents/Recipes/Yuzu Tea.txt': 'One yuzu, sliced thinly.\nHoney.\nWater at 80 degrees.\n',
  'Downloads/Manual.txt': 'Hold the button for three seconds.\n',
};

/** What every new disk of the page has. Files that the person changed stay as they are. */
export const IMAGE: DiskImage = {
  time: TIME,
  entries: [
    { path: '/home', protected: true },
    { path: HOME, protected: true },
    ...FOLDERS.map((name) => ({ path: `${HOME}/${name}`, protected: true })),
    { path: `${HOME}/Music/Live` },
    { path: `${HOME}/Music/Studio` },
    { path: `${HOME}/Pictures/Holiday` },
    ...Object.entries(FILES).map(([path, data]) => ({ path: `${HOME}/${path}`, data })),
    ...SAMPLE_MEDIA_SPECS.flatMap((spec) => {
      const data = sampleMediaBytes().get(spec.path);
      return data
        ? [{ path: `${HOME}/${spec.path}`, data, modified: TIME - spec.daysAgo * 86_400_000 }]
        : [];
    }),
  ],
};

export const openSystem = (
  apps: readonly AppInfo[],
  launch: (app: string, files: readonly string[]) => void,
): LocalSystem =>
  createPageSystem({
    name: 'kgx.desktop.system.v1',
    image: IMAGE,
    home: HOME,
    apps,
    base: (app) => createWebAppHost({ appId: app }),
    launch,
  });
