/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { SemanticIconName } from '@kgx/ui';

export type ControlSize = '1x1' | '2x1' | '2x2' | '4x1';

export type ControlCategoryId =
  | 'all'
  | 'battery'
  | 'clock'
  | 'connectivity'
  | 'desktop-finder'
  | 'display'
  | 'fast-user'
  | 'focus'
  | 'keyboards'
  | 'lock-screen'
  | 'notes'
  | 'now-playing'
  | 'screenshot'
  | 'shortcuts'
  | 'sounds'
  | 'utilities'
  | 'voice-memos'
  | 'accessibility';

export interface ControlCategoryMeta {
  readonly id: ControlCategoryId;
  readonly label: string;
  readonly icon: SemanticIconName;
}

export interface ControlDefinition {
  readonly id: string;
  readonly category: Exclude<ControlCategoryId, 'all'>;
  readonly subcategory?: string;
  readonly label: string;
  readonly shortLabel?: string;
  readonly icon: SemanticIconName;
  readonly supportedSizes: readonly ControlSize[];
  readonly defaultSize: ControlSize;
  readonly kind: 'toggle' | 'action' | 'slider' | 'now-playing' | 'battery';
  readonly suggested?: boolean;
  readonly description?: string;
}

export interface PlacedControl {
  readonly instanceId: string;
  readonly controlId: string;
  readonly size: ControlSize;
}

export interface ControlSlotRect {
  readonly instanceId: string;
  readonly controlId: string;
  readonly size: ControlSize;
  readonly col: number;
  readonly row: number;
  readonly colSpan: number;
  readonly rowSpan: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export type AirDropMode = 'off' | 'contacts' | 'everyone';
export type BackgroundSoundKind = 'rain' | 'ocean' | 'stream' | 'balanced-noise' | 'dark-noise';

export interface DisplayEffectsState {
  readonly nightShift: boolean;
  readonly trueTone: boolean;
  readonly screenMirroring: boolean;
  readonly stageManager: boolean;
  readonly airdrop: AirDropMode;
  readonly keyboardBrightness: number;
  readonly displaySleeping: boolean;
  readonly screenSaverActive: boolean;
}

export interface AccessibilityControlsState {
  readonly reduceMotion: boolean;
  readonly reduceTransparency: boolean;
  readonly increaseContrast: boolean;
  readonly invertColors: boolean;
  readonly smartInvert: boolean;
  readonly colorFilters: boolean;
  readonly dimFlashingLights: boolean;
  readonly showBorders: boolean;
  readonly hoverText: boolean;
  readonly hoverTyping: boolean;
  readonly zoom: boolean;
  readonly voiceOver: boolean;
  readonly liveCaptions: boolean;
  readonly hearing: boolean;
  readonly backgroundSounds: boolean;
  readonly backgroundSoundKind: BackgroundSoundKind;
  readonly accessibilityKeyboard: boolean;
  readonly alternatePointer: boolean;
  readonly fullKeyboardAccess: boolean;
  readonly headPointer: boolean;
  readonly mouseKeys: boolean;
  readonly slowKeys: boolean;
  readonly stickyKeys: boolean;
  readonly switchControl: boolean;
  readonly voiceControl: boolean;
  readonly vocalShortcuts: boolean;
  readonly liveSpeech: boolean;
}

export interface NowPlayingState {
  readonly playing: boolean;
  readonly title: string;
  readonly artist: string;
  readonly trackIndex: number;
}

export interface VoiceMemoState {
  readonly recording: boolean;
  readonly startedAt: number | null;
  readonly lastUrl: string | null;
  readonly lastDurationSec: number;
  readonly error: string | null;
}

export interface ControlCenterState {
  readonly items: readonly PlacedControl[];
  readonly pinnedToMenuBar: readonly string[];
  readonly editMode: boolean;
  readonly display: DisplayEffectsState;
  readonly accessibility: AccessibilityControlsState;
  readonly nowPlaying: NowPlayingState;
  readonly voiceMemo: VoiceMemoState;
}
