// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. */

/** Which Expo view stands behind a piece of glass, and what the player tells a component. */
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BackdropMaterial,
  createDefaultShaderRegistry,
  DEFAULT_VIEWPORT,
  Theme,
  type UiStyleSpec,
} from '@kgx/ir';
import type { RenderContext, UiContentHost } from '@kgx/host';

type Listener = (payload: Record<string, unknown>) => void;

const platform = vi.hoisted(() => ({ OS: 'ios', liquid: true }));
const players = vi.hoisted(() => [] as { source: unknown; player: Record<string, unknown> }[]);
const listeners = vi.hoisted(() => new Map<string, (payload: Record<string, unknown>) => void>());

vi.mock('react-native', async () => ({
  ...(await import('react-native-web')),
  Platform: {
    get OS() {
      return platform.OS;
    },
  },
}));
vi.mock('react-native-svg', () => ({ SvgXml: () => null }));
vi.mock('expo-gl', () => ({}));

const view = (kind: string) =>
  function View({ children, ref, ...props }: Record<string, unknown>) {
    const { blurTarget, style: _style, player: _player, ...rest } = props;
    const known = blurTarget as React.RefObject<HTMLElement | null> | undefined;
    return React.createElement(
      'i',
      {
        'data-view': kind,
        'data-props': JSON.stringify(rest),
        'data-target': known?.current?.dataset.view,
        ref: ref as React.Ref<HTMLElement>,
      },
      children as React.ReactNode,
    );
  };
vi.mock('expo-blur', () => ({ BlurView: view('blur'), BlurTargetView: view('target') }));
vi.mock('expo-glass-effect', () => ({
  GlassView: view('glass'),
  isLiquidGlassAvailable: () => platform.liquid,
  isGlassEffectAPIAvailable: () => platform.liquid,
}));
vi.mock('expo-video', () => ({
  VideoView: view('video'),
  useVideoPlayer: (source: unknown, setup: (player: unknown) => void) => {
    const key = JSON.stringify(source);
    return React.useMemo(() => {
      const player: Record<string, unknown> = {
        currentTime: 3,
        duration: 20,
        playing: false,
        play: vi.fn(),
        pause: vi.fn(),
        addListener: (name: string, listener: Listener) => {
          listeners.set(name, listener);
          return { remove: () => listeners.delete(name) };
        },
      };
      setup(player);
      players.push({ source, player });
      return player;
    }, [key]);
  },
}));

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

const context: RenderContext = {
  theme: Theme.default.forAppearance('dark'),
  viewport: { ...DEFAULT_VIEWPORT, width: 390, height: 844 },
  shaderRegistry: createDefaultShaderRegistry(),
};

let container: HTMLDivElement;
let root: Root;
let host: Required<UiContentHost>;
beforeEach(async () => {
  vi.resetModules();
  players.length = 0;
  listeners.clear();
  Object.assign(platform, { OS: 'ios', liquid: true });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function register(): Promise<void> {
  const [{ REACT_NATIVE_CONTENT_HOST }, { registerExpoPorts }] = await Promise.all([
    import('../src/host.js'),
    import('../src/expo.js'),
  ]);
  registerExpoPorts();
  host = REACT_NATIVE_CONTENT_HOST as Required<UiContentHost>;
}
const show = (node: React.ReactNode) => act(() => root.render(node));
const views = (kind: string) => [...document.querySelectorAll<HTMLElement>(`[data-view=${kind}]`)];
const propsOf = (element: HTMLElement | undefined): Record<string, unknown> =>
  JSON.parse(element?.dataset.props ?? '{}') as Record<string, unknown>;

const blur: UiStyleSpec = { material: new BackdropMaterial({ blurRadius: 15 }) };

describe('glass on a phone', () => {
  it('is blurred by the system, with a tint no heavier than it must be', async () => {
    await register();
    show(host.renderBox({ style: blur }, context));
    expect(views('blur')).toHaveLength(1);
    expect(propsOf(views('blur')[0])).toMatchObject({
      intensity: 50,
      tint: 'systemUltraThinMaterialDark',
    });
  });

  it('is absent when the person asked for less transparency', async () => {
    await register();
    const calm = { ...context, viewport: { ...context.viewport, reducedTransparency: true } };
    show(host.renderBox({ style: blur }, calm));
    expect(views('blur')).toHaveLength(0);
  });

  it('blurs a named page on Android, and only from outside it', async () => {
    platform.OS = 'android';
    await register();
    const bar = (
      <React.Fragment key="bar">{host.renderBox({ style: blur }, context)}</React.Fragment>
    );
    show([bar]);
    expect(views('blur')).toHaveLength(0);

    const card = host.renderBox({ style: blur }, context);
    show([
      <React.Fragment key="page">
        {host.renderBox({ backdropSource: true, children: card }, context)}
      </React.Fragment>,
      bar,
    ]);
    expect(views('target')).toHaveLength(1);
    expect(views('blur')).toHaveLength(1);
    expect(views('target')[0]?.contains(views('blur')[0] ?? null)).toBe(false);
    expect(views('blur')[0]?.dataset.target).toBe('target');
    expect(propsOf(views('blur')[0])).toMatchObject({ intensity: 15, blurReductionFactor: 1 });
  });
});

describe('a video on a phone', () => {
  it('sends the headers, plays, and reports like a video element', async () => {
    await register();
    const heard: string[] = [];
    const videoRef = React.createRef<{ currentTime: number; pause(): void }>();
    const video = (autoPlay: boolean) =>
      host.renderVideo(
        {
          src: 'https://hub.test/live/index.m3u8',
          headers: { authorization: 'Bearer t' },
          autoPlay,
          muted: true,
          videoRef,
          onLoadedData: () => heard.push('loaded'),
          onPlaying: () => heard.push('playing'),
          onEnded: () => heard.push('ended'),
          onError: ({ errorCode }) => heard.push(`error ${errorCode}`),
          onAudioState: (state) => heard.push(state),
        },
        context,
      );
    show(video(true));
    expect(players).toHaveLength(1);
    const [{ source, player } = { source: undefined, player: {} }] = players;
    expect(source).toEqual({
      uri: 'https://hub.test/live/index.m3u8',
      headers: { authorization: 'Bearer t' },
    });
    expect(player.muted).toBe(true);
    expect(player.play).toHaveBeenCalled();

    listeners.get('sourceLoad')?.({ availableAudioTracks: [] });
    listeners.get('statusChange')?.({ status: 'readyToPlay' });
    listeners.get('playingChange')?.({ isPlaying: true });
    listeners.get('playToEnd')?.({});
    listeners.get('statusChange')?.({ status: 'error' });
    expect(heard).toEqual(['missing', 'loaded', 'playing', 'ended', 'error 4']);

    if (videoRef.current) videoRef.current.currentTime = 12;
    expect(player.currentTime).toBe(12);
    show(video(false));
    expect(players).toHaveLength(1);
    expect(player.pause).toHaveBeenCalled();
  });
});
