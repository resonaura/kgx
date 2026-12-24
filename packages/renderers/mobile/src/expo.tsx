/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * The parts React Native lacks, from Expo's modules. An Expo app calls `registerExpoPorts()` once
 * before it renders. An app without Expo registers views of its own instead.
 */

import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
  type ComponentRef,
  type ReactNode,
  type RefObject,
} from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { BlurTargetView, BlurView } from 'expo-blur';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import type { HostVideoEvent } from '@kgx/host';
import {
  registerReactNativePorts,
  type NativeBackdropProps,
  type NativeBackdropSourceProps,
  type NativeVideoProps,
} from './host/ports.js';

/** The widest blur a system material makes, in logical pixels. */
const IOS_FULL_BLUR_PX = 30;
const ANDROID_MAX_BLUR_PX = 25;

type Target = RefObject<ComponentRef<typeof View> | null>;

/** The pages that glass may blur. They can cover each other, and the last one is on top. */
let targets: readonly Target[] = [];
const listeners = new Set<() => void>();
const place = (next: readonly Target[]) => {
  targets = next;
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const topTarget = () => targets.at(-1);

/** Android draws this view once more, blurred, behind the glass beside it. */
function ExpoBackdropSource({ style, children }: NativeBackdropSourceProps): ReactNode {
  const view: Target = useRef(null);
  useLayoutEffect(() => {
    place([...targets, view]);
    return () => place(targets.filter((target) => target !== view));
  }, []);
  return (
    <BlurTargetView ref={view} style={style}>
      {children}
    </BlurTargetView>
  );
}

/** The tint lies over the blur, which would soften it away. */
const Tint = ({ color }: { readonly color: string }): ReactNode => (
  <View style={[StyleSheet.absoluteFill, { backgroundColor: color }]} />
);

function AndroidBackdrop({ radius, dark, tint, style }: NativeBackdropProps): ReactNode {
  const blurTarget = useSyncExternalStore(subscribe, topTarget, topTarget);
  return (
    <BlurView
      blurMethod="dimezisBlurViewSdk31Plus"
      blurTarget={blurTarget}
      // The number is the radius itself. It also sets a tint, which stays faint this way.
      blurReductionFactor={1}
      intensity={Math.min(ANDROID_MAX_BLUR_PX, radius)}
      tint={dark ? 'dark' : 'light'}
      style={style}
    >
      <Tint color={tint} />
    </BlurView>
  );
}

const hasLiquidGlass = (): boolean =>
  Platform.OS === 'ios' && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

function AppleBackdrop({
  radius,
  glass,
  cornerRadius,
  dark,
  tint,
  style,
}: NativeBackdropProps): ReactNode {
  // The glass of iOS has a colour of its own and needs no other.
  if (glass && hasLiquidGlass())
    return (
      <GlassView
        glassEffectStyle="clear"
        colorScheme={dark ? 'dark' : 'light'}
        style={[style, { borderRadius: cornerRadius }]}
      />
    );
  return (
    <BlurView
      intensity={Math.max(1, Math.min(100, (radius / IOS_FULL_BLUR_PX) * 100))}
      tint={dark ? 'systemUltraThinMaterialDark' : 'systemUltraThinMaterialLight'}
      style={style}
    >
      <Tint color={tint} />
    </BlurView>
  );
}

/** What `videoRef` holds: the part of a browser's video element that components use. */
export interface ExpoVideoHandle {
  currentTime: number;
  muted: boolean;
  readonly duration: number;
  readonly paused: boolean;
  play(): void;
  pause(): void;
}

const handleOf = (player: VideoPlayer): ExpoVideoHandle => ({
  get currentTime() {
    return player.currentTime;
  },
  set currentTime(value) {
    player.currentTime = value;
  },
  get muted() {
    return player.muted;
  },
  set muted(value) {
    player.muted = value;
  },
  get duration() {
    return player.duration;
  },
  get paused() {
    return !player.playing;
  },
  play: () => player.play(),
  pause: () => player.pause(),
});

function ExpoVideo({ source, style, videoRef }: NativeVideoProps): ReactNode {
  const { src, headers, autoPlay = false, muted = false, volume = 1, loop = false } = source;
  const player = useVideoPlayer(
    src ? { uri: src, ...(headers ? { headers: { ...headers } } : {}) } : null,
    (created) => {
      created.timeUpdateEventInterval = 0.25;
      created.muted = muted;
      created.loop = loop;
      // A picture inside the interface is not music: it leaves other apps' sound alone.
      created.audioMixingMode = 'mixWithOthers';
      if (autoPlay) created.play();
    },
  );
  useImperativeHandle(videoRef, () => handleOf(player), [player]);
  useEffect(() => {
    player.muted = muted;
    player.volume = volume;
  }, [muted, player, volume]);
  useEffect(() => {
    if (autoPlay) player.play();
    else player.pause();
  }, [autoPlay, player]);

  const latest = useRef(source);
  latest.current = source;
  useEffect(() => {
    const event = (errorCode?: number): HostVideoEvent => ({
      currentTime: player.currentTime,
      duration: player.duration,
      ...(errorCode === undefined ? {} : { errorCode }),
      target: null,
    });
    const subscriptions = [
      player.addListener('statusChange', ({ status }) => {
        if (status === 'readyToPlay') latest.current.onLoadedData?.(event());
        if (status === 'error') latest.current.onError?.(event(4));
      }),
      player.addListener('playingChange', ({ isPlaying }) => {
        if (isPlaying) latest.current.onPlaying?.();
        else latest.current.onPause?.();
      }),
      player.addListener('timeUpdate', () => latest.current.onTimeUpdate?.(event())),
      player.addListener('playToEnd', () => latest.current.onEnded?.()),
      player.addListener('sourceLoad', ({ availableAudioTracks }) =>
        latest.current.onAudioState?.(availableAudioTracks.length > 0 ? 'available' : 'missing'),
      ),
    ];
    return () => {
      for (const subscription of subscriptions) subscription.remove();
    };
  }, [player]);
  return (
    <VideoView
      player={player}
      nativeControls={false}
      contentFit={source.objectFit ?? 'cover'}
      // Rounded corners and the glass over a picture need a view that takes part in composition.
      surfaceType="textureView"
      style={style}
    />
  );
}

/** Registers blur, Liquid Glass and video from `expo-blur`, `expo-glass-effect`, `expo-video`. */
export function registerExpoPorts(): void {
  registerReactNativePorts({
    Backdrop: Platform.OS === 'android' ? AndroidBackdrop : AppleBackdrop,
    ...(Platform.OS === 'android' ? { BackdropSource: ExpoBackdropSource } : {}),
    Video: ExpoVideo,
  });
}
