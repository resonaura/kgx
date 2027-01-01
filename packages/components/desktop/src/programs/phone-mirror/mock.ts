/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '../../core/value.js';
import {
  INITIAL_MIRROR_STATE,
  TRANSPORT_LABELS,
  type MirrorDevice,
  type MirrorInputEvent,
  type MirrorOrientation,
  type MirrorProvider,
  type MirrorState,
  type MirrorTransportMode,
} from './types.js';

/**
 * Honest Browser-mode `MirrorProvider`: starts cleanly disconnected with zero fake devices
 * and zero simulated pseudo-OS canvas (hardware USB/CoreDevice/AirPlay mirroring requires
 * the native YuzuOS Linux `yuzu-mirrord` daemon).
 */
export function createWebMirrorProvider(): MirrorProvider {
  const val = createValue<MirrorState>({
    ...INITIAL_MIRROR_STATE,
    phase: 'disconnected',
    daemonOnline: false,
    browserMode: true,
    devices: [],
  });

  return {
    state: val.state,
    subscribe: val.subscribe,
    scanDevices: async () => undefined,
    connect: async () => undefined,
    disconnect: async () => {
      val.set((prev) => ({
        ...prev,
        phase: 'disconnected',
        activeDevice: null,
        activeTransport: null,
        activeTransportLabel: 'Disconnected',
      }));
    },
    setTransport: async (mode) => {
      val.set((prev) => ({ ...prev, requestedMode: mode }));
    },
    setOrientation: async (orientation: MirrorOrientation) => {
      val.set((prev) => ({
        ...prev,
        orientation,
        aspectRatio: orientation === 'landscape' ? 852 / 393 : 393 / 852,
      }));
    },
    setAudio: async (muted, volume) => {
      val.set((prev) => ({
        ...prev,
        audioMuted: muted ?? prev.audioMuted,
        audioVolume: volume ?? prev.audioVolume,
      }));
    },
    sendInput: async () => undefined,
    bridgeClipboard: async () => undefined,
  };
}

const TEST_DEVICES: readonly MirrorDevice[] = [
  {
    id: 'test-phone-wifi',
    name: 'Test Phone',
    model: 'Phone 16 Pro',
    osVersion: 'iOS 27.0',
    udid: '00008140-TEST-COREDEVICE',
    transport: 'coredevice-wifi',
    address: '192.168.4.42',
    pairedWifi: true,
    supportsCoreDevice: true,
    supportsMultitouch: true,
  },
  {
    id: 'test-phone-usb',
    name: 'Test Phone (USB)',
    model: 'Phone 15',
    osVersion: 'iOS 18.4',
    udid: '00008120-TEST-USB',
    transport: 'usb-capture',
    usbMuxId: 2,
    pairedWifi: false,
    supportsCoreDevice: false,
    supportsMultitouch: false,
  },
];

/**
 * Headless in-memory `MirrorProvider` test double for unit tests (zero pseudo-OS canvas).
 */
export function createMockMirrorProvider(): MirrorProvider {
  let phoneClipboard = 'Copied from Phone Mirror testbench';

  const val = createValue<MirrorState>({
    ...INITIAL_MIRROR_STATE,
    phase: 'streaming',
    requestedMode: 'auto',
    activeTransport: 'coredevice-wifi',
    activeTransportLabel: TRANSPORT_LABELS['coredevice-wifi'],
    activeDevice: TEST_DEVICES[0]!,
    devices: TEST_DEVICES,
    hwDecoder: 'software',
    airplayName: 'YuzuOS',
    latencyMs: 22,
    fps: 60,
    daemonOnline: true,
  });

  const resolveMode = (requested: MirrorTransportMode, dev: MirrorDevice): MirrorTransportMode =>
    requested === 'auto' ? dev.transport : requested;

  return {
    state: val.state,
    subscribe: val.subscribe,
    scanDevices: async () => {
      val.set((prev) => ({ ...prev, devices: TEST_DEVICES, daemonOnline: true }));
    },
    connect: async (deviceId, mode) => {
      const dev = TEST_DEVICES.find((d) => d.id === deviceId) ?? TEST_DEVICES[0]!;
      const requested = mode ?? val.state().requestedMode;
      const active = resolveMode(requested, dev);
      val.set((prev) => ({
        ...prev,
        phase: 'streaming',
        requestedMode: requested,
        activeTransport: active,
        activeTransportLabel: TRANSPORT_LABELS[active],
        activeDevice: dev,
        bleHidAdvertising: active === 'airplay-ble' || active === 'usb-capture',
        bleHidConnected: active === 'airplay-ble' || active === 'usb-capture',
        latencyMs: active === 'coredevice-usb' ? 16 : active === 'airplay-ble' ? 36 : 22,
        fps: 60,
        error: undefined,
      }));
    },
    disconnect: async () => {
      val.set((prev) => ({
        ...prev,
        phase: 'disconnected',
        activeTransport: null,
        activeTransportLabel: 'Disconnected',
        activeDevice: null,
        bleHidAdvertising: false,
        bleHidConnected: false,
        fps: 0,
        latencyMs: 0,
      }));
    },
    setTransport: async (mode) => {
      const cur = val.state();
      if (cur.phase === 'streaming' && cur.activeDevice) {
        const active = resolveMode(mode, cur.activeDevice);
        val.set((prev) => ({
          ...prev,
          requestedMode: mode,
          activeTransport: active,
          activeTransportLabel: TRANSPORT_LABELS[active],
          bleHidAdvertising: active === 'airplay-ble' || active === 'usb-capture',
          bleHidConnected: active === 'airplay-ble' || active === 'usb-capture',
        }));
      } else {
        val.set((prev) => ({ ...prev, requestedMode: mode }));
      }
    },
    setOrientation: async (orientation: MirrorOrientation) => {
      val.set((prev) => ({
        ...prev,
        orientation,
        aspectRatio: orientation === 'landscape' ? 852 / 393 : 393 / 852,
      }));
    },
    setAudio: async (muted, volume) => {
      val.set((prev) => ({
        ...prev,
        audioMuted: muted ?? prev.audioMuted,
        audioVolume: volume ?? prev.audioVolume,
      }));
    },
    sendInput: async (event: MirrorInputEvent) => {
      if (event.kind === 'text') phoneClipboard = event.text;
    },
    bridgeClipboard: async (action, text) => {
      if (action === 'paste' && text) {
        phoneClipboard = text;
        return text;
      }
      return phoneClipboard;
    },
  };
}
