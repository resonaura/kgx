/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export const MIRROR_TRANSPORTS = [
  'auto',
  'coredevice-wifi',
  'coredevice-usb',
  'usb-capture',
  'airplay-ble',
  'esp32-hid',
] as const;

export type MirrorTransportMode = (typeof MIRROR_TRANSPORTS)[number];
export type MirrorOrientation = 'portrait' | 'landscape';
export type MirrorPhase =
  'disconnected' | 'discovering' | 'pairing' | 'connecting' | 'streaming' | 'error';

export type MirrorHardwareButton =
  | 'home'
  | 'app-switcher'
  | 'spotlight'
  | 'lock'
  | 'wake'
  | 'volume-up'
  | 'volume-down'
  | 'mute-switch';

export interface MirrorDevice {
  readonly id: string;
  readonly name: string;
  readonly model: string;
  readonly osVersion: string;
  readonly udid: string;
  readonly transport: MirrorTransportMode;
  readonly address?: string;
  readonly usbMuxId?: number;
  readonly pairedWifi: boolean;
  readonly supportsCoreDevice: boolean;
  readonly supportsMultitouch: boolean;
  readonly esp32Port?: string;
}

export interface MirrorFrame {
  readonly seq: number;
  readonly width: number;
  readonly height: number;
  readonly orientation: MirrorOrientation;
  readonly ptsMs: number;
  readonly fps: number;
  readonly codec: string;
  readonly hwAccel: string;
  readonly format: string;
  /** Optional base64 image/rgba data from native daemon; testbench renders via `drawFrame`. */
  readonly dataB64?: string;
}

export type MirrorInputEvent =
  | { readonly kind: 'tap'; readonly x: number; readonly y: number }
  | {
      readonly kind: 'pointer-down';
      readonly x: number;
      readonly y: number;
      readonly pointerId: number;
    }
  | {
      readonly kind: 'pointer-move';
      readonly x: number;
      readonly y: number;
      readonly pointerId: number;
    }
  | {
      readonly kind: 'pointer-up';
      readonly x: number;
      readonly y: number;
      readonly pointerId: number;
    }
  | {
      readonly kind: 'scroll';
      readonly x: number;
      readonly y: number;
      readonly dx: number;
      readonly dy: number;
      readonly momentum: boolean;
    }
  | { readonly kind: 'pinch'; readonly x: number; readonly y: number; readonly scale: number }
  | {
      readonly kind: 'key';
      readonly code: string;
      readonly text?: string;
      readonly down: boolean;
      readonly meta: boolean;
      readonly ctrl: boolean;
      readonly alt: boolean;
      readonly shift: boolean;
    }
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'hardware'; readonly button: MirrorHardwareButton };

export interface MirrorState {
  readonly phase: MirrorPhase;
  readonly requestedMode: MirrorTransportMode;
  readonly activeTransport: MirrorTransportMode | null;
  readonly activeTransportLabel: string;
  readonly activeDevice: MirrorDevice | null;
  readonly devices: readonly MirrorDevice[];
  readonly orientation: MirrorOrientation;
  readonly aspectRatio: number;
  readonly audioMuted: boolean;
  readonly audioVolume: number;
  readonly audioSink: string;
  readonly hwDecoder: string;
  readonly bleHidAdvertising: boolean;
  readonly bleHidConnected: boolean;
  readonly airplayName: string;
  readonly airplayPort: number;
  readonly esp32Detected: string | null;
  readonly latencyMs: number;
  readonly fps: number;
  readonly daemonOnline: boolean;
  /** True inside a web browser where USB/CoreDevice/AirPlay hardware mirroring is unavailable. */
  readonly browserMode?: boolean;
  readonly error?: string;
}

export interface MirrorProvider {
  readonly state: () => MirrorState;
  readonly subscribe: (listener: () => void) => () => void;
  readonly scanDevices: () => Promise<void>;
  readonly connect: (deviceId?: string, mode?: MirrorTransportMode) => Promise<void>;
  readonly disconnect: () => Promise<void>;
  readonly setTransport: (mode: MirrorTransportMode) => Promise<void>;
  readonly setOrientation: (orientation: MirrorOrientation) => Promise<void>;
  readonly setAudio: (muted?: boolean, volume?: number) => Promise<void>;
  readonly sendInput: (event: MirrorInputEvent) => Promise<void>;
  readonly bridgeClipboard: (
    action: 'copy' | 'paste',
    text?: string,
  ) => Promise<string | undefined>;
  /** Optional canvas painter (used by native decoded frame blit or Browser Testbench simulation). */
  readonly drawFrame?: (
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    nowMs: number,
  ) => void;
  readonly latestFrame?: () => MirrorFrame | null;
  readonly dispose?: () => void;
}

export interface MirrorHost {
  readonly readClipboard?: () => Promise<string | null> | string | null;
  readonly writeClipboard?: (text: string) => Promise<void> | void;
  readonly onResizeWindow?: (width: number, height: number) => void;
}

export const TRANSPORT_LABELS: Readonly<Record<MirrorTransportMode, string>> = {
  auto: 'Auto',
  'coredevice-wifi': 'Wi-Fi CoreDevice',
  'coredevice-usb': 'USB CoreDevice',
  'usb-capture': 'USB Video + BLE',
  'airplay-ble': 'AirPlay + BLE',
  'esp32-hid': 'ESP32-S3 Multi-Touch',
};

export const INITIAL_MIRROR_STATE: MirrorState = {
  phase: 'disconnected',
  requestedMode: 'auto',
  activeTransport: null,
  activeTransportLabel: 'Disconnected',
  activeDevice: null,
  devices: [],
  orientation: 'portrait',
  aspectRatio: 393 / 852,
  audioMuted: false,
  audioVolume: 0.85,
  audioSink: 'Phone Mirror',
  hwDecoder: 'auto',
  bleHidAdvertising: false,
  bleHidConnected: false,
  airplayName: 'YuzuOS',
  airplayPort: 7000,
  esp32Detected: null,
  latencyMs: 0,
  fps: 0,
  daemonOnline: false,
};
