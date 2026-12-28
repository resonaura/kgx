/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Hardware / capture media stream kinds monitored in real time. */
export type MediaStreamKind = 'camera' | 'microphone' | 'screen' | 'system-audio';

/** Apple-equivalent semantic privacy indicator color category. */
export type PrivacyIndicatorTone = 'green' | 'orange' | 'purple';

/** Active media capture stream reported by PipeWire, `/dev/video*`, compositor, or WebRTC. */
export interface MediaPrivacySession {
  readonly id: string;
  readonly kind: MediaStreamKind;
  readonly client: string;
  readonly appName: string;
  readonly pid?: number;
  readonly deviceName?: string;
  readonly startedAt: number;
  /** Origin source for diagnostics and revocation routing. */
  readonly source: 'pipewire' | 'v4l2' | 'screencast' | 'browser' | 'simulated';
}

/** Recently ended capture entry kept in the 60-second Recent Activity Buffer. */
export interface MediaPrivacyRecentEntry {
  readonly id: string;
  readonly kind: MediaStreamKind;
  readonly client: string;
  readonly appName: string;
  readonly endedAt: number;
}

export interface MediaPrivacyState {
  readonly active: readonly MediaPrivacySession[];
  readonly recent: readonly MediaPrivacyRecentEntry[];
  /** True when the system has at least one usable camera (for Presenter Overlay availability). */
  readonly cameraAvailable: boolean;
}

export const RECENT_ACTIVITY_WINDOW_MS = 60_000;

/** Resolves the macOS privacy dot tone (`green` > `orange` > `purple`). */
export function primaryIndicatorTone(
  active: readonly MediaPrivacySession[],
): PrivacyIndicatorTone | null {
  if (active.some((s) => s.kind === 'camera')) return 'green';
  if (active.some((s) => s.kind === 'microphone')) return 'orange';
  if (active.some((s) => s.kind === 'screen' || s.kind === 'system-audio')) return 'purple';
  return null;
}

export function toneOfKind(kind: MediaStreamKind): PrivacyIndicatorTone {
  if (kind === 'camera') return 'green';
  if (kind === 'microphone') return 'orange';
  return 'purple';
}

// ---------------------------------------------------------------------------
// Phase 3: Microphone Modes & Audio DSP (`yuzu-audiofx`)
// ---------------------------------------------------------------------------

export const MIC_MODES = ['standard', 'voice-isolation', 'wide-spectrum'] as const;
export type MicMode = (typeof MIC_MODES)[number];

export interface AudioInputDevice {
  readonly id: string;
  readonly name: string;
  readonly selected: boolean;
  readonly kind?: 'builtin' | 'usb' | 'bluetooth' | 'virtual';
}

export type VoiceIsolationBackend = 'deepfilternet' | 'rnnoise' | 'onnx' | 'webaudio' | 'bypass';

export interface AudioFxState {
  readonly available: boolean;
  /** Active virtual source processing state; false when zero-idle suspended. */
  readonly processing: boolean;
  readonly backend: VoiceIsolationBackend;
  /** Real-time normalized RMS microphone input level (0..1). */
  readonly level: number;
  readonly devices: readonly AudioInputDevice[];
  /** Per-app persisted Mic Mode keyed by client ID. */
  readonly modesByClient: Readonly<Record<string, MicMode>>;
}

// ---------------------------------------------------------------------------
// Phase 4: Camera Effects, Edge Light & Presenter Overlay (`yuzu-camfx`)
// ---------------------------------------------------------------------------

export const REACTION_KINDS = [
  'heart',
  'thumbs-up',
  'thumbs-down',
  'balloons',
  'rain',
  'confetti',
  'lasers',
  'fireworks',
] as const;
export type ReactionKind = (typeof REACTION_KINDS)[number];

export type VirtualBackgroundKind = 'none' | 'solid' | 'gradient' | 'curated' | 'custom';

export interface VirtualBackgroundSpec {
  readonly kind: VirtualBackgroundKind;
  readonly id: string;
  readonly label: string;
  /** CSS/hex color, gradient stops, curated preset ID, or file/data URL. */
  readonly value: string;
  readonly secondary?: string;
}

export interface CameraManualFraming {
  readonly zoom: 1 | 1.5 | 2;
  /** Normalized pan offsets in [-0.5, 0.5]. */
  readonly panX: number;
  readonly panY: number;
}

export interface CameraEffectConfig {
  readonly centerStage: boolean;
  readonly portrait: boolean;
  /** Bokeh intensity from 0 to 1. */
  readonly portraitBlur: number;
  readonly studioLight: boolean;
  /** Studio Light intensity from 0 to 1. */
  readonly studioLightIntensity: number;
  readonly edgeLight: boolean;
  /** Edge Light luminance from 0.1 to 1. */
  readonly edgeLightBrightness: number;
  /** Edge Light color temperature from 0 (warm 2700K) to 1 (cool 6500K). */
  readonly edgeLightTemperature: number;
  readonly background: VirtualBackgroundSpec;
  /** Automatic ONNX hand-gesture reaction recognition. */
  readonly reactionsGestures: boolean;
  readonly framing: CameraManualFraming;
}

export const DEFAULT_VIRTUAL_BACKGROUND: VirtualBackgroundSpec = {
  kind: 'none',
  id: 'none',
  label: 'None',
  value: '',
};

export const DEFAULT_CAMERA_EFFECTS: CameraEffectConfig = {
  centerStage: false,
  portrait: false,
  portraitBlur: 0.6,
  studioLight: false,
  studioLightIntensity: 0.55,
  edgeLight: false,
  edgeLightBrightness: 0.72,
  edgeLightTemperature: 0.48,
  background: DEFAULT_VIRTUAL_BACKGROUND,
  reactionsGestures: true,
  framing: { zoom: 1, panX: 0, panY: 0 },
};

export const PRESENTER_OVERLAY_MODES = ['off', 'small', 'large'] as const;
export type PresenterOverlayMode = (typeof PRESENTER_OVERLAY_MODES)[number];

export interface PresenterOverlayState {
  readonly mode: PresenterOverlayMode;
  /** Large mode: swaps the shared screen between left and right behind the presenter. */
  readonly swapSide: boolean;
  /** Large mode: toggles floating framed screen vs full-bleed background. */
  readonly fillBackground: boolean;
  /** Small mode: normalized bubble center coordinates (0..1) on screen. */
  readonly bubbleX: number;
  readonly bubbleY: number;
}

export const DEFAULT_PRESENTER_OVERLAY: PresenterOverlayState = {
  mode: 'off',
  swapSide: false,
  fillBackground: false,
  bubbleX: 0.84,
  bubbleY: 0.78,
};

export interface ActiveReactionEvent {
  readonly id: number;
  readonly kind: ReactionKind;
  readonly startedAt: number;
  readonly triggeredBy: 'manual' | 'gesture';
}

export interface CameraFxState {
  readonly available: boolean;
  /** Active ONNX/shader processing; false during zero-copy passthrough or idle. */
  readonly processing: boolean;
  readonly onnxReady: boolean;
  readonly activeDeviceName: string;
  /** Per-app persisted video effect configs keyed by client ID. */
  readonly effectsByClient: Readonly<Record<string, CameraEffectConfig>>;
  /** Presenter Overlay state (applies to active Screen Sharing session). */
  readonly presenter: PresenterOverlayState;
  /** Active animated reaction bursts (auto-pruned after ~3.2s). */
  readonly reactions: readonly ActiveReactionEvent[];
  /** Custom backgrounds added via `+ Choose Custom Image`. */
  readonly customBackgrounds: readonly VirtualBackgroundSpec[];
}

/** True when every GPU/ONNX camera effect is disabled (eligible for zero-copy passthrough). */
export function isCameraEffectsBypass(
  config: CameraEffectConfig,
  presenterMode: PresenterOverlayMode = 'off',
): boolean {
  return (
    !config.centerStage &&
    !config.portrait &&
    !config.studioLight &&
    config.background.kind === 'none' &&
    !config.reactionsGestures &&
    config.framing.zoom === 1 &&
    config.framing.panX === 0 &&
    config.framing.panY === 0 &&
    presenterMode !== 'large'
  );
}
