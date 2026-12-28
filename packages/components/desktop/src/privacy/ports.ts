/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Port } from '../core/ports.js';
import type {
  AudioFxState,
  CameraEffectConfig,
  CameraFxState,
  MediaPrivacyState,
  MediaStreamKind,
  MicMode,
  PresenterOverlayState,
  ReactionKind,
  VirtualBackgroundSpec,
} from './media-types.js';
import type {
  PrivacyCategoryId,
  TccAuthReason,
  TccAuthValue,
  TccClientType,
  TccEntry,
  TccService,
} from './types.js';

export interface PermissionPromptRequest {
  readonly id: string;
  readonly service: TccService;
  readonly client: string;
  readonly clientType: TccClientType;
  readonly appName: string;
  readonly usageDescription?: string;
  readonly indirectObject?: string;
  readonly targetAppName?: string;
}

export interface PermissionPromptOutcome {
  readonly authValue: TccAuthValue;
  readonly openSettings?: boolean;
}

export interface PrivacyState {
  readonly entries: readonly TccEntry[];
  readonly pendingPrompt: PermissionPromptRequest | null;
  /** macOS "Privacy Indicators on External Displays" toggle (Camera & Microphone panes). */
  readonly indicatorsOnExternalDisplays: boolean;
  /** Optional deep-link highlight target when opening Settings from an elevated prompt. */
  readonly focusTarget?: {
    readonly category: PrivacyCategoryId;
    readonly client?: string;
    readonly at: number;
  };
}

export interface SetPermissionInput {
  readonly service: TccService;
  readonly client: string;
  readonly clientType?: TccClientType;
  readonly authValue: TccAuthValue;
  readonly authReason?: TccAuthReason;
  readonly indirectObject?: string;
  readonly expiresAt?: number | null;
  readonly appName?: string;
}

export interface PrivacyPort extends Port<PrivacyState> {
  /** Checks current effective decision without prompting. */
  readonly check: (service: TccService, client: string, indirectObject?: string) => TccAuthValue;
  /**
   * Requests authorization for a client/service. If `unknown`, queues the non-spoofable
   * macOS-exact system modal and resolves when the user decides.
   */
  readonly request: (
    request: Omit<PermissionPromptRequest, 'id'>,
  ) => Promise<PermissionPromptOutcome>;
  /** Resolves the active permission prompt from the shell overlay. */
  readonly respond: (promptId: string, outcome: PermissionPromptOutcome) => void;
  /** Sets or updates a permission entry (e.g., from Settings or CLI). */
  readonly setPermission: (input: SetPermissionInput) => void;
  /** Removes a permission entry (e.g., `-` button in Settings). */
  readonly removePermission: (service: TccService, client: string, indirectObject?: string) => void;
  /** Resets permissions for one service or all services (`tccutil` semantics). */
  readonly reset: (service: TccService | 'all', client?: string) => void;
  /** Updates the "Privacy Indicators on External Displays" setting. */
  readonly setIndicatorsOnExternalDisplays: (enabled: boolean) => void;
  /** Deep-links Settings -> Privacy & Security to a category (and optional app highlight). */
  readonly openCategoryInSettings?: (category: PrivacyCategoryId, client?: string) => void;
  /** Verifies system password / biometric authentication before sensitive TCC changes. */
  readonly authenticate?: (reason: string) => Promise<boolean>;
}

export interface MediaPrivacyPort extends Port<MediaPrivacyState> {
  /** Stops a specific active capture session (e.g., "Stop Sharing" in Purple Screen pill). */
  readonly stopSession: (sessionId: string) => void;
  /** Optional testbench hook to start/stop simulated or real WebRTC sessions. */
  readonly startStream?: (spec: {
    readonly kind: MediaStreamKind;
    readonly client: string;
    readonly appName: string;
    readonly deviceName?: string;
    readonly real?: boolean;
  }) => Promise<string | null>;
  readonly clearRecent?: () => void;
}

export interface AudioFxPort extends Port<AudioFxState> {
  readonly modeFor: (client: string) => MicMode;
  readonly setMode: (client: string, mode: MicMode) => void;
  readonly selectDevice: (deviceId: string) => void;
}

export interface CameraFxPort extends Port<CameraFxState> {
  readonly effectsFor: (client: string) => CameraEffectConfig;
  readonly updateEffects: (client: string, patch: Partial<CameraEffectConfig>) => void;
  readonly triggerReaction: (client: string, kind: ReactionKind) => void;
  readonly addCustomBackground: (spec: VirtualBackgroundSpec) => void;
  readonly setPresenter: (patch: Partial<PresenterOverlayState>) => void;
  /** Optional browser/canvas frame preview provider for the live 16:9 preview card. */
  readonly attachPreview?: (canvas: HTMLCanvasElement, client: string) => () => void;
  /** Optional browser/canvas provider for Presenter Overlay Small/Large preview or bubble. */
  readonly attachPresenterPreview?: (
    canvas: HTMLCanvasElement,
    variant: 'bubble' | 'mini',
  ) => () => void;
}
