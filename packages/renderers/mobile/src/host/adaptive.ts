/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  AccessibilityInfo,
  Dimensions,
  I18nManager,
  Keyboard,
  PixelRatio,
  Platform,
  type EmitterSubscription,
} from 'react-native';
import type { AdaptiveEnvironment, AdaptiveInsets, DeviceFamily } from '@kgx/ir';

type Facts = Partial<Omit<AdaptiveEnvironment, 'container' | 'breakpoint'>>;
type Preferences = Pick<
  AdaptiveEnvironment,
  'reducedMotion' | 'reducedTransparency' | 'highContrast'
>;

const NO_INSETS: AdaptiveInsets = { top: 0, right: 0, bottom: 0, left: 0 };
/** Android's own line between a phone and a tablet, in density-independent pixels. */
const TABLET_SIDE = 600;

function deviceFamily(width: number, height: number): DeviceFamily {
  if (Platform.isTV) return 'tv';
  if (Platform.OS === 'ios') return Platform.isPad ? 'tablet' : 'phone';
  return Math.min(width, height) >= TABLET_SIDE ? 'tablet' : 'phone';
}

/**
 * The adaptive environment of an iOS or Android window: size, type size, keyboard, reading
 * direction and accessibility settings, as they are now and as they change.
 *
 * React Native does not report safe areas, so the app hands them over with `setSafeArea`, for
 * example from `react-native-safe-area-context`.
 */
export class NativeAdaptiveSource {
  private readonly listeners = new Set<() => void>();
  private subscriptions: readonly EmitterSubscription[] = [];
  private safeArea = NO_INSETS;
  private keyboard = 0;
  private preferences: Preferences = {
    reducedMotion: false,
    reducedTransparency: false,
    highContrast: false,
  };

  get = (): Facts => {
    const { width, height, fontScale } = Dimensions.get('window');
    const device = deviceFamily(width, height);
    return {
      window: { width, height },
      density: PixelRatio.get(),
      ...this.preferences,
      safeArea: this.safeArea,
      keyboard: this.keyboard,
      device,
      textScale: fontScale || 1,
      direction: I18nManager.isRTL ? 'rtl' : 'ltr',
      input:
        device === 'tv'
          ? { available: ['remote'], active: 'remote', hover: false }
          : { available: ['touch', 'keyboard'], active: 'touch', hover: false },
    };
  };

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    if (this.listeners.size === 1) this.start();
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) this.stop();
    };
  };

  setSafeArea(next: AdaptiveInsets): void {
    const sides = ['top', 'right', 'bottom', 'left'] as const;
    if (sides.every((side) => this.safeArea[side] === next[side])) return;
    this.safeArea = { top: next.top, right: next.right, bottom: next.bottom, left: next.left };
    this.emit();
  }

  private readonly emit = (): void => {
    for (const listener of this.listeners) listener();
  };

  private prefer(change: Partial<Preferences>): void {
    this.preferences = { ...this.preferences, ...change };
    this.emit();
  }

  private start(): void {
    const { height } = Dimensions.get('screen');
    const cover = (covered: number) => {
      this.keyboard = Math.max(0, covered);
      this.emit();
    };
    // iOS says where the keyboard is going, so the page can move with it. Android says it is there.
    const [shows, hides] =
      Platform.OS === 'ios'
        ? (['keyboardWillChangeFrame', 'keyboardWillHide'] as const)
        : (['keyboardDidShow', 'keyboardDidHide'] as const);
    // A keyboard may have opened or closed while nobody listened.
    const open = Keyboard.isVisible() ? Keyboard.metrics() : undefined;
    this.keyboard = open
      ? Math.max(0, Platform.OS === 'ios' ? height - open.screenY : open.height)
      : 0;
    this.subscriptions = [
      Dimensions.addEventListener('change', this.emit),
      Keyboard.addListener(shows, ({ endCoordinates }) =>
        cover(Platform.OS === 'ios' ? height - endCoordinates.screenY : endCoordinates.height),
      ),
      Keyboard.addListener(hides, () => cover(0)),
      AccessibilityInfo.addEventListener('reduceMotionChanged', (reducedMotion) =>
        this.prefer({ reducedMotion }),
      ),
      ...(Platform.OS === 'ios'
        ? [
            AccessibilityInfo.addEventListener('reduceTransparencyChanged', (reducedTransparency) =>
              this.prefer({ reducedTransparency }),
            ),
          ]
        : [
            AccessibilityInfo.addEventListener('highTextContrastChanged', (highContrast) =>
              this.prefer({ highContrast }),
            ),
          ]),
    ].filter((subscription) => subscription !== undefined);
    void AccessibilityInfo.isReduceMotionEnabled().then((reducedMotion) => {
      if (reducedMotion) this.prefer({ reducedMotion });
    });
    if (Platform.OS === 'ios')
      void AccessibilityInfo.isReduceTransparencyEnabled().then((reducedTransparency) => {
        if (reducedTransparency) this.prefer({ reducedTransparency });
      });
  }

  private stop(): void {
    for (const subscription of this.subscriptions) subscription.remove();
    this.subscriptions = [];
  }
}
