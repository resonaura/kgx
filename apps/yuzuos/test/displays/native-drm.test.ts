/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import { moveDisplay, type StorePort } from '@kgx/desktop';
import type {
  Compositor,
  CompositorOutput,
  CompositorOutputConfig,
  CompositorState,
} from '@kgx/spaces';
import { openHostDisplays, RETINA_SCALE } from '../../src/services/displays/manager.js';
import { openNativeDisplays } from '../../src/services/displays/native.js';
import { nativeScreenOutput, Resources } from '../../src/services/cast/capture.js';
import { createInputPort, resolveSessionPort } from '../../src/services/system/drm.js';

function fakeDrmCompositor(initialOutputs: CompositorOutput[]) {
  let state: CompositorState = {
    backend: 'drm',
    socket: '/run/user/1000/wayland-1',
    locked: false,
    outputs: initialOutputs,
    captures: [],
    windows: [],
  };
  const listeners = new Set<() => void>();
  const configured: CompositorOutputConfig[] = [];
  const inputConfigs: unknown[] = [];
  const locks: boolean[] = [];
  const emit = () => {
    for (const l of listeners) l();
  };

  const compositor: Compositor = {
    state: () => state,
    subscribe: (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    place: vi.fn(),
    resize: vi.fn(),
    focus: vi.fn(),
    blur: vi.fn(),
    maximize: vi.fn(),
    minimize: vi.fn(),
    close: vi.fn(),
    shortcuts: () => () => undefined,
    stop: vi.fn(),
    configureOutput: (cfg) => {
      configured.push(cfg);
      state = {
        ...state,
        outputs: (state.outputs ?? []).map((o) => {
          if (o.name !== cfg.name) return o;
          const scale = cfg.scale ?? o.scale;
          const transform = cfg.transform ?? o.transform;
          const mode =
            cfg.width && cfg.height
              ? {
                  width: cfg.width,
                  height: cfg.height,
                  refreshMhz: cfg.refreshMhz ?? o.currentMode.refreshMhz,
                  preferred: false,
                }
              : o.currentMode;
          const rotated = transform === '90' || transform === '270';
          const physW = rotated ? mode.height : mode.width;
          const physH = rotated ? mode.width : mode.height;
          return {
            ...o,
            x: cfg.x ?? o.x,
            y: cfg.y ?? o.y,
            scale,
            transform,
            currentMode: mode,
            width: Math.round(physW / scale),
            height: Math.round(physH / scale),
          };
        }),
      };
      emit();
    },
    createVirtualOutput: ({ id, width, height, refreshMhz = 60_000 }) => {
      const name = id ?? 'VIRTUAL-1';
      state = {
        ...state,
        outputs: [
          ...(state.outputs ?? []),
          {
            name,
            identity: name,
            make: 'KGX',
            model: 'Virtual Display',
            serial: name,
            x: 3200,
            y: 0,
            width,
            height,
            scale: 1,
            transform: 'normal',
            dpms: true,
            virtual: true,
            currentMode: { width, height, refreshMhz, preferred: true },
            modes: [{ width, height, refreshMhz, preferred: true }],
          },
        ],
      };
      emit();
    },
    removeVirtualOutput: (name) => {
      state = {
        ...state,
        outputs: (state.outputs ?? []).filter((o) => o.name !== name),
      };
      emit();
    },
    configureInput: (cfg) => {
      inputConfigs.push(cfg);
    },
    lockSession: (locked) => {
      locks.push(locked);
      state = { ...state, locked };
      emit();
    },
    startCapture: vi.fn(),
    stopCapture: vi.fn(),
  };

  return { compositor, configured, inputConfigs, locks };
}

const RETINA_EDP: CompositorOutput = {
  name: 'eDP-1',
  identity: 'BOE NV133QUM 001',
  make: 'BOE',
  model: 'NV133QUM',
  serial: '001',
  x: 0,
  y: 0,
  width: 1280,
  height: 800,
  scale: 2,
  transform: 'normal',
  dpms: true,
  virtual: false,
  currentMode: { width: 2560, height: 1600, refreshMhz: 60_000, preferred: true },
  modes: [
    { width: 2560, height: 1600, refreshMhz: 60_000, preferred: true },
    { width: 1920, height: 1200, refreshMhz: 60_000, preferred: false },
  ],
};

const EXTERNAL_HDMI: CompositorOutput = {
  name: 'HDMI-A-1',
  identity: 'DEL U2723QE 999',
  make: 'DEL',
  model: 'U2723QE',
  serial: '999',
  x: 1280,
  y: 0,
  width: 1920,
  height: 1080,
  scale: 1,
  transform: 'normal',
  dpms: true,
  virtual: false,
  currentMode: { width: 1920, height: 1080, refreshMhz: 60_000, preferred: true },
  modes: [{ width: 1920, height: 1080, refreshMhz: 60_000, preferred: true }],
};

describe('native DRM display, input, lock, and cast integration', () => {
  it('manages per-monitor native scales (2x eDP + 1x HDMI) without Sway', async () => {
    let saved: string | null = null;
    const store: StorePort = { load: () => saved, save: (t) => void (saved = t) };
    const report = vi.fn();
    const { compositor, configured } = fakeDrmCompositor([RETINA_EDP, EXTERNAL_HDMI]);

    const displays = await openHostDisplays({
      store,
      report,
      backend: async (changed) => openNativeDisplays(compositor, changed),
    });

    expect(displays.port.state().displays.map((d) => [d.id, d.scale, d.frame])).toEqual([
      ['eDP-1', 2, { x: 0, y: 0, width: 1280, height: 800 }],
      ['HDMI-A-1', 1, { x: 1280, y: 0, width: 1920, height: 1080 }],
    ]);
    expect(displays.port.state().displays[0]?.scales).toContain(RETINA_SCALE);

    // Switch Retina eDP to 5/3 (~167%) -> exact 1536x960 logical points.
    displays.port.change?.('eDP-1', { scale: RETINA_SCALE });
    await vi.waitFor(() =>
      expect(displays.port.state().displays[0]).toMatchObject({
        scale: RETINA_SCALE,
        frame: { x: 0, y: 0, width: 1536, height: 960 },
      }),
    );

    // Rearrange HDMI above eDP and rotate it 90 degrees.
    displays.port.arrange(
      moveDisplay(displays.port.state().displays, 'HDMI-A-1', { x: 0, y: -1080 }),
    );
    await vi.waitFor(() => expect(configured.length).toBeGreaterThanOrEqual(3));
    displays.port.change?.('HDMI-A-1', { turn: 90 });
    await vi.waitFor(() =>
      expect(displays.port.state().displays.find((d) => d.id === 'HDMI-A-1')?.turn).toBe(90),
    );
    expect(report).not.toHaveBeenCalled();
    displays.stop();
  });

  it('creates and cleans up native virtual outputs for ScreenCast extend mode', async () => {
    const { compositor } = fakeDrmCompositor([RETINA_EDP]);
    const resources = new Resources(vi.fn());
    const out = await nativeScreenOutput(
      { id: 'c1', purpose: 'screen', protocol: 'airplay', mode: 'extend', optimize: 'builtin' },
      compositor,
      resources,
    );
    expect(out.virtual).toBe(true);
    expect(out.name.startsWith('CAST-')).toBe(true);
    expect(compositor.state().outputs).toHaveLength(2);
    resources.close();
    await vi.waitFor(() => expect(compositor.state().outputs).toHaveLength(1));
  });

  it('routes keyboard layout updates and Rust lock fallback directly to DRM compositor', () => {
    const { compositor, inputConfigs, locks } = fakeDrmCompositor([RETINA_EDP]);
    const input = createInputPort(compositor);
    input.configure?.(['us', 'ua']);
    input.select('ua');
    // Both layouts stay loaded, so that a key can go from one to the other.
    expect(inputConfigs).toEqual([
      { keyboardLayout: 'us,ua', keyboardGroup: 0 },
      { keyboardLayout: 'us,ua', keyboardGroup: 1 },
    ]);

    const session = resolveSessionPort(undefined, undefined, compositor, vi.fn());
    expect(session.can).toContain('lock');
    session.end('lock');
    expect(locks).toEqual([true]);
  });
});
