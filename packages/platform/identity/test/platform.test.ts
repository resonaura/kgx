/* SPDX-License-Identifier: Apache-2.0. */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  androidPackage,
  appStream,
  buildIcons,
  bunWindowsOptions,
  desktopEntry,
  expoConfig,
  infoPlist,
  mimeInfo,
  parseIdentity,
  resourceScript,
  webHead,
  webManifest,
  windowsVersion,
} from '../src/index.js';

const identity = parseIdentity({
  name: 'Notes & Sketches',
  shortName: 'Notes',
  id: 'com.example.notes-app',
  version: '1.4.2-beta.1',
  build: 37,
  description: 'Write "anything"',
  creator: 'Example Studio',
  homepage: 'https://example.com',
  category: 'productivity',
  documents: [
    { name: 'Note', extensions: ['note'] },
    { name: 'Notebook', extensions: ['notebook'], package: true },
    {
      name: 'Plain text',
      extensions: ['txt'],
      mime: 'text/plain',
      uti: 'public.plain-text',
      owned: false,
      role: 'viewer',
    },
  ],
});

const dir = mkdtempSync(join(tmpdir(), 'kgx-platform-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const tool = (path: string) => (existsSync(path) ? path : undefined);
const plutil = tool('/usr/bin/plutil');
const xmllint = tool('/usr/bin/xmllint');
const iconutil = tool('/usr/bin/iconutil');
const llvmRc = tool('/opt/homebrew/opt/llvm/bin/llvm-rc');

describe('macOS', () => {
  const text = infoPlist(identity, { executable: 'notes', appIcon: 'AppIcon.icns' });

  it('writes identity, category, documents and exported types', () => {
    for (const fragment of [
      '<key>CFBundleIdentifier</key>\n  <string>com.example.notes-app</string>',
      '<key>CFBundleShortVersionString</key>\n  <string>1.4.2</string>',
      '<key>CFBundleVersion</key>\n  <string>37</string>',
      '<string>Notes &amp; Sketches</string>',
      '<string>public.app-category.productivity</string>',
      '<key>LSTypeIsPackage</key>\n      <true/>',
      '<string>com.apple.package</string>',
    ]) {
      expect(text).toContain(fragment);
    }
    // The type it only views is not exported.
    expect(text.match(/<key>UTTypeIdentifier<\/key>/g)).toHaveLength(2);
  });

  it.skipIf(!plutil)('is a property list plutil accepts', () => {
    writeFileSync(join(dir, 'Info.plist'), text);
    execFileSync(plutil!, ['-lint', join(dir, 'Info.plist')]);
    const json = JSON.parse(
      execFileSync(plutil!, ['-convert', 'json', '-o', '-', join(dir, 'Info.plist')], {
        encoding: 'utf8',
      }),
    );
    expect(json.CFBundleDocumentTypes).toHaveLength(3);
    expect(json.CFBundleDocumentTypes[2]).toMatchObject({
      LSHandlerRank: 'Alternate',
      CFBundleTypeRole: 'Viewer',
    });
  });

  it.skipIf(!iconutil)('generates an .icns iconutil can unpack', () => {
    const { icns } = buildIcons({
      png: readFileSync(new URL('../../../../assets/brand/kgx.png', import.meta.url)),
    });
    writeFileSync(join(dir, 'app.icns'), icns);
    execFileSync(iconutil!, [
      '-c',
      'iconset',
      '-o',
      join(dir, 'app.iconset'),
      join(dir, 'app.icns'),
    ]);
    expect(existsSync(join(dir, 'app.iconset', 'icon_512x512@2x.png'))).toBe(true);
    expect(existsSync(join(dir, 'app.iconset', 'icon_16x16.png'))).toBe(true);
  });
});

describe('Linux', () => {
  it('writes a desktop entry with the MIME types it opens', () => {
    expect(desktopEntry(identity, 'notes')).toBe(
      [
        '[Desktop Entry]',
        'Type=Application',
        'Version=1.5',
        'Name=Notes & Sketches',
        'Comment=Write "anything"',
        'Exec=notes %F',
        'Icon=com.example.notes-app',
        'Terminal=false',
        'Categories=Office;',
        'MimeType=application/x-notes-app-note;text/plain;',
        'StartupWMClass=com.example.notes-app',
        '',
      ].join('\n'),
    );
    expect(() => desktopEntry(identity, '/opt/my notes/notes')).toThrow('must not contain spaces');
  });

  it.skipIf(!xmllint)('writes well-formed shared-mime-info and AppStream XML', () => {
    const mime = mimeInfo(identity) ?? '';
    expect(mime).toContain('<glob pattern="*.note"/>');
    expect(mime).not.toContain('notebook');
    expect(mime).not.toContain('text/plain');
    for (const [file, text] of [
      ['mime.xml', mime],
      ['metainfo.xml', appStream(identity)],
    ] as const) {
      writeFileSync(join(dir, file), text);
      execFileSync(xmllint!, ['--noout', join(dir, file)]);
    }
  });
});

describe('web and Expo', () => {
  it('writes a manifest with file handlers and the page head', () => {
    const manifest = JSON.parse(webManifest(identity));
    expect(manifest).toMatchObject({
      id: 'com.example.notes-app',
      name: 'Notes & Sketches',
      short_name: 'Notes',
    });
    expect(manifest.file_handlers[0].accept).toEqual({ 'application/x-notes-app-note': ['.note'] });
    expect(webHead(identity)).toContain('<title>Notes &amp; Sketches</title>');
    expect(webHead(identity)).toContain(
      '<meta name="description" content="Write &quot;anything&quot;" />',
    );
  });

  it('maps the id to an Android package and fills the Expo config', () => {
    expect(androidPackage('com.example.notes-app')).toBe('com.example.notes_app');
    expect(androidPackage('com.3d.view')).toBe('com._3d.view');
    const config = expoConfig(identity, './assets/icon.png');
    expect(config).toMatchObject({
      version: '1.4.2',
      ios: { bundleIdentifier: 'com.example.notes-app', buildNumber: '37' },
    });
    expect(config.android).toMatchObject({ package: 'com.example.notes_app', versionCode: 37 });
  });
});

describe('Windows', () => {
  it('stores the version in four parts, the build last', () => {
    expect(windowsVersion(identity)).toEqual({ parts: [1, 4, 2, 37] });
    expect(windowsVersion({ ...identity, build: 70000 }).warning).toBe(
      'Build 70000 is above 65535; Windows shows build 0.',
    );
    expect(bunWindowsOptions(identity, 'icon.ico')).toMatchObject({
      version: '1.4.2.37',
      publisher: 'Example Studio',
    });
  });

  it.skipIf(!llvmRc)('writes a resource script the resource compiler builds', () => {
    const { ico } = buildIcons({
      png: readFileSync(new URL('../../../../assets/brand/kgx.png', import.meta.url)),
    });
    writeFileSync(join(dir, 'app.ico'), ico);
    const script = resourceScript(identity, 'notes.exe', ['app.ico', 'app.ico']);
    expect(script).toContain('VALUE "FileDescription", L"Write ""anything"""');
    writeFileSync(join(dir, 'app.rc'), script);
    execFileSync(llvmRc!, ['/FO', join(dir, 'app.res'), join(dir, 'app.rc')]);
    const res = readFileSync(join(dir, 'app.res'));
    // The compiled resources carry the strings as UTF-16 and every icon image.
    expect(res.includes(Buffer.from('Example Studio', 'utf16le'))).toBe(true);
    // Non-ASCII survives whatever code page the compiler assumes.
    expect(identity.copyright).toContain('©');
    expect(res.includes(Buffer.from(identity.copyright, 'utf16le'))).toBe(true);
    expect(res.length).toBeGreaterThan(ico.length * 2);
  });
});
