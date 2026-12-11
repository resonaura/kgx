/* SPDX-License-Identifier: Apache-2.0. */
import { afterEach, describe, expect, it } from 'vitest';
import {
  allPlatformSuffixes,
  configurePlatform,
  currentPlatform,
  detectPlatform,
  has,
  parseTarget,
  platform,
  platformConditions,
  platformSuffixes,
  registerCapabilities,
  resetPlatform,
} from '../src/index.js';

describe('platform suffixes', () => {
  it('tries the OS before the engine and ends with the base file', () => {
    expect(platformSuffixes({ os: 'macos', engine: 'electron' })).toEqual([
      '.macos.electron',
      '.macos',
      '.electron',
      '',
    ]);
    expect(platformSuffixes({ os: 'windows', engine: 'legacy' })).toEqual([
      '.windows.legacy',
      '.windows',
      '.legacy',
      '',
    ]);
  });

  it('gives the native, web and mobile engines no suffix of their own', () => {
    expect(platformSuffixes({ os: 'linux', engine: 'native' })).toEqual(['.linux', '']);
    expect(platformSuffixes({ os: 'web', engine: 'web' })).toEqual(['.web', '']);
    expect(platformSuffixes({ os: 'ios', engine: 'mobile' })).toEqual(['.ios', '']);
    expect(allPlatformSuffixes()).not.toContain('.native');
  });

  it('names export conditions after the suffixes', () => {
    expect(platformConditions({ os: 'macos', engine: 'electron' })).toEqual([
      'kgx-macos-electron',
      'kgx-macos',
      'kgx-electron',
    ]);
    expect(platformConditions({ os: 'web' })).toEqual(['kgx-web']);
  });

  it('parses targets and names what is wrong', () => {
    expect(parseTarget('macos')).toEqual({ os: 'macos' });
    expect(parseTarget('windows/legacy')).toEqual({ os: 'windows', engine: 'legacy' });
    expect(() => parseTarget('amiga')).toThrow(/Unknown OS "amiga"/);
    expect(() => parseTarget('macos/qt')).toThrow(/Unknown engine "qt"/);
    expect(() => parseTarget('macos/electron/x')).toThrow(/use os or os\/engine/);
  });
});

describe('runtime platform', () => {
  afterEach(() => resetPlatform());

  it('detects each engine from its runtime', () => {
    expect(detectPlatform({ process: { platform: 'darwin', versions: {} }, Bun: {} })).toEqual({
      os: 'macos',
      engine: 'native',
    });
    expect(
      detectPlatform({
        process: { platform: 'win32', versions: { electron: '40.0.0', node: '24' } },
      }),
    ).toEqual({ os: 'windows', engine: 'electron' });
    expect(detectPlatform({ document: {} })).toEqual({ os: 'web', engine: 'web' });
    const renderer =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) app/1.0 Chrome/142.0 Electron/40.0.0 Safari/537.36';
    expect(detectPlatform({ document: {}, navigator: { userAgent: renderer } })).toEqual({
      os: 'windows',
      engine: 'electron',
    });
    expect(
      detectPlatform({ navigator: { product: 'ReactNative', userAgent: 'okhttp Android' } }),
    ).toEqual({ os: 'android', engine: 'mobile' });
    expect(
      detectPlatform({ process: { platform: 'aix', versions: { node: '24' } } }),
    ).toBeUndefined();
  });

  it('prefers what an adapter configured', () => {
    configurePlatform({ os: 'windows', engine: 'legacy', version: '4.10.2222' });
    expect(currentPlatform()).toEqual({ os: 'windows', engine: 'legacy', version: '4.10.2222' });
    expect([platform.os, platform.engine, platform.version]).toEqual([
      'windows',
      'legacy',
      '4.10.2222',
    ]);
  });

  it('treats unknown capabilities as unsupported', () => {
    expect(has('tray')).toBe(false);
    registerCapabilities({ tray: true, touchBar: false });
    expect([has('tray'), platform.has('touchBar'), has('notifications')]).toEqual([
      true,
      false,
      false,
    ]);
  });
});
