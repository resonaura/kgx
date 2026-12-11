/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { configurePlatformLogger } from '../src/log.js';
import { applyWindowsAcrylicFallback } from '../src/windows/acrylic.js';
import { configureYuzuOS, YUZUOS_UUID } from '../src/linux/yuzuos-id.js';
import { yuzuosControlsEnabled } from '../src/linux/window-controls.js';
import { activeYuzuOSCapabilities } from '../src/linux/yuzuos-appearance.js';
import * as linux from '../src/linux/index.js';
import * as root from '../src/index.js';

const DEFAULT_ID = 'yuzuos@resonaura.local';
const enabledState = "{'state': <1>}";

function capabilities(uuid: string) {
  const revision = 'a'.repeat(16);
  return {
    status: { uuid, enabled: true, phase: 'active', error: null, revision },
    capabilities: {
      version: 1,
      uuid,
      revision,
      applicationBlur: { enabled: true },
      trafficLights: { enabled: false, style: 'off', artworkDirectory: null },
    },
  };
}

afterEach(() => {
  configurePlatformLogger(undefined);
  configureYuzuOS({ uuid: DEFAULT_ID });
  vi.restoreAllMocks();
});

describe('platform logger', () => {
  it('routes material warnings to the configured logger, then back to the console', () => {
    const window = { getNativeWindowHandle: () => Buffer.alloc(8) };
    const failing = () => {
      throw new Error('dwm down');
    };
    const logger = { info: vi.fn(), warn: vi.fn() };
    configurePlatformLogger(logger);
    expect(applyWindowsAcrylicFallback(window, '10.0.19045', failing)).toBe(false);
    expect(logger.warn).toHaveBeenCalledWith(
      'Windows acrylic fallback unavailable',
      expect.any(Error),
    );

    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    configurePlatformLogger(undefined);
    applyWindowsAcrylicFallback(window, '10.0.19045', failing);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(consoleWarn).toHaveBeenCalledWith(
      expect.stringMatching(
        /WRN\s+\[materials\]\s+Windows acrylic fallback unavailable — dwm down/,
      ),
    );
  });
});

describe('YuzuOS extension id', () => {
  it('defaults to the published extension', () => {
    expect(YUZUOS_UUID).toBe(DEFAULT_ID);
    expect(yuzuosControlsEnabled(`['${DEFAULT_ID}']`, 'false', enabledState, 'macos')).toBe(true);
    expect(activeYuzuOSCapabilities(capabilities(DEFAULT_ID))).not.toBeNull();
  });

  it('applies a configured id to controls and capability detection', () => {
    configureYuzuOS({ uuid: 'yuzuos@example.org' });
    expect(linux.YUZUOS_UUID).toBe('yuzuos@example.org');
    expect(yuzuosControlsEnabled(`['${DEFAULT_ID}']`, 'false', enabledState, 'macos')).toBe(false);
    expect(yuzuosControlsEnabled("['yuzuos@example.org']", 'false', enabledState, 'macos')).toBe(
      true,
    );
    expect(activeYuzuOSCapabilities(capabilities(DEFAULT_ID))).toBeNull();
    expect(activeYuzuOSCapabilities(capabilities('yuzuos@example.org'))).not.toBeNull();
  });

  it('rejects ids that could escape the extension directory or the matcher', () => {
    for (const uuid of ['../x@y', 'a/b@c', 'x@y)|(.*', 'no-at-sign', '']) {
      expect(() => configureYuzuOS({ uuid })).toThrow(/Invalid GNOME Shell extension id/);
    }
    expect(YUZUOS_UUID).toBe(DEFAULT_ID);
  });
});

describe('entry points', () => {
  it('export the material services without name collisions', () => {
    expect(typeof root.probeSystemReducedTransparency).toBe('function');
    expect(typeof root.configurePlatformLogger).toBe('function');
    expect(typeof linux.readLinuxWindowControls).toBe('function');
    expect(typeof linux.configureYuzuOS).toBe('function');
  });
});
