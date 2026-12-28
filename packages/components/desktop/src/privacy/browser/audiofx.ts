/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../core/ports.js';
import { createValue } from '../../core/value.js';
import {
  MIC_MODES,
  type AudioFxState,
  type AudioInputDevice,
  type MicMode,
  type VoiceIsolationBackend,
} from '../media-types.js';
import type { AudioFxPort, MediaPrivacyPort } from '../ports.js';

const DEFAULT_DEVICES: readonly AudioInputDevice[] = [
  { id: 'builtin-mic', name: 'Built-in Microphone', selected: true, kind: 'builtin' },
  { id: 'studio-usb', name: 'Studio USB Microphone', selected: false, kind: 'usb' },
];

function readModes(store: StorePort | undefined): Readonly<Record<string, MicMode>> {
  if (!store) return {};
  try {
    const raw = store.load();
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    const out: Record<string, MicMode> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string' && (MIC_MODES as readonly string[]).includes(v)) {
        out[k] = v as MicMode;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export interface BrowserAudioFxOptions {
  readonly store?: StorePort;
  readonly mediaPrivacy?: MediaPrivacyPort;
  readonly getMediaStream?: (client?: string) => MediaStream | null;
}

export interface BrowserAudioFxHandle {
  readonly port: AudioFxPort;
  readonly attachStream: (client: string, stream: MediaStream | null) => void;
  readonly dispose: () => void;
}

/**
 * Browser Testbench `yuzu-audiofx` controller:
 * - Persists Mic Mode independently per application (`standard` | `voice-isolation` | `wide-spectrum`)
 * - Zero idle overhead: suspends WebAudio graph completely when no microphone session is active
 *   or when `wide-spectrum` bypass is selected on a live stream (only lightweight meter runs while active)
 * - Routes real WebRTC audio through Biquad/Dynamics Voice Isolation DSP with live RMS level telemetry
 */
export function createBrowserAudioFxPort(
  options: BrowserAudioFxOptions = {},
): BrowserAudioFxHandle {
  const { store, mediaPrivacy } = options;
  const state = createValue<AudioFxState>({
    available: true,
    processing: false,
    backend: 'bypass',
    level: 0,
    devices: DEFAULT_DEVICES,
    modesByClient: readModes(store),
  });

  let audioCtx: AudioContext | null = null;
  let sourceNode: MediaStreamAudioSourceNode | null = null;
  let hpfNode: BiquadFilterNode | null = null;
  let lpfNode: BiquadFilterNode | null = null;
  let presenceNode: BiquadFilterNode | null = null;
  let compressorNode: DynamicsCompressorNode | null = null;
  let analyserNode: AnalyserNode | null = null;
  let activeStream: MediaStream | null = null;
  let activeClient: string | null = null;
  let meterTimer: ReturnType<typeof setInterval> | null = null;
  let simPhase = 0;

  const persist = (): void => {
    store?.save(JSON.stringify(state.state().modesByClient));
  };

  const modeFor = (client: string): MicMode => state.state().modesByClient[client] ?? 'standard';

  const teardownGraph = (): void => {
    if (meterTimer !== null) {
      clearInterval(meterTimer);
      meterTimer = null;
    }
    try {
      sourceNode?.disconnect();
      hpfNode?.disconnect();
      lpfNode?.disconnect();
      presenceNode?.disconnect();
      compressorNode?.disconnect();
      analyserNode?.disconnect();
    } catch {
      // Already disconnected.
    }
    sourceNode = null;
    hpfNode = null;
    lpfNode = null;
    presenceNode = null;
    compressorNode = null;
    analyserNode = null;
    if (audioCtx && audioCtx.state !== 'closed') {
      void audioCtx.suspend().catch(() => undefined);
    }
  };

  const rewireMode = (mode: MicMode): void => {
    if (!audioCtx || !sourceNode || !analyserNode) return;
    try {
      sourceNode.disconnect();
      hpfNode?.disconnect();
      lpfNode?.disconnect();
      presenceNode?.disconnect();
      compressorNode?.disconnect();
    } catch {
      // Ignore disconnect errors.
    }

    if (mode === 'wide-spectrum') {
      // Zero filtering / zero noise gate / zero AGC — full unfiltered spectrum.
      sourceNode.connect(analyserNode);
      state.set((prev) => ({ ...prev, processing: false, backend: 'bypass' }));
      return;
    }

    if (mode === 'standard') {
      // Light 80 Hz DC/rumble high-pass filter, preserving natural room tone.
      hpfNode ??= audioCtx.createBiquadFilter();
      hpfNode.type = 'highpass';
      hpfNode.frequency.value = 80;
      hpfNode.Q.value = 0.707;
      sourceNode.connect(hpfNode);
      hpfNode.connect(analyserNode);
      state.set((prev) => ({ ...prev, processing: true, backend: 'webaudio' }));
      return;
    }

    // Voice Isolation: aggressive low-rumble + high-hiss attenuation + speech presence + gating dynamics.
    hpfNode ??= audioCtx.createBiquadFilter();
    hpfNode.type = 'highpass';
    hpfNode.frequency.value = 135;
    hpfNode.Q.value = 1.1;

    lpfNode ??= audioCtx.createBiquadFilter();
    lpfNode.type = 'lowpass';
    lpfNode.frequency.value = 7200;
    lpfNode.Q.value = 0.9;

    presenceNode ??= audioCtx.createBiquadFilter();
    presenceNode.type = 'peaking';
    presenceNode.frequency.value = 2800;
    presenceNode.Q.value = 1.2;
    presenceNode.gain.value = 2.8;

    compressorNode ??= audioCtx.createDynamicsCompressor();
    compressorNode.threshold.value = -36;
    compressorNode.knee.value = 18;
    compressorNode.ratio.value = 4.5;
    compressorNode.attack.value = 0.005;
    compressorNode.release.value = 0.14;

    sourceNode.connect(hpfNode);
    hpfNode.connect(lpfNode);
    lpfNode.connect(presenceNode);
    presenceNode.connect(compressorNode);
    compressorNode.connect(analyserNode);
    state.set((prev) => ({ ...prev, processing: true, backend: 'webaudio' }));
  };

  const syncActiveState = (): void => {
    const activeMics = (mediaPrivacy?.state().active ?? []).filter((s) => s.kind === 'microphone');
    const first = activeMics[0] ?? null;
    if (!first && !activeStream) {
      teardownGraph();
      activeClient = null;
      if (state.state().processing || state.state().level !== 0) {
        state.set((prev) => ({ ...prev, processing: false, backend: 'bypass', level: 0 }));
      }
      return;
    }

    const client = activeClient ?? first?.client ?? 'default';
    const mode = modeFor(client);
    const backend: VoiceIsolationBackend =
      mode === 'wide-spectrum' ? 'bypass' : mode === 'voice-isolation' ? 'webaudio' : 'webaudio';

    if (activeStream && sourceNode) {
      rewireMode(mode);
      return;
    }

    // Simulated stream mode: drive a gentle, realistic speech-envelope meter only while active.
    state.set((prev) => ({
      ...prev,
      processing: mode !== 'wide-spectrum',
      backend,
    }));
    if (meterTimer === null) {
      meterTimer = setInterval(() => {
        simPhase += 0.28;
        const envelope =
          0.18 + 0.34 * Math.abs(Math.sin(simPhase)) * (0.65 + 0.35 * Math.cos(simPhase * 2.3));
        state.set((prev) => ({ ...prev, level: Number(envelope.toFixed(3)) }));
      }, 90);
    }
  };

  const attachStream = (client: string, stream: MediaStream | null): void => {
    teardownGraph();
    activeStream = stream;
    activeClient = stream ? client : null;
    if (!stream || typeof AudioContext === 'undefined') {
      syncActiveState();
      return;
    }
    try {
      audioCtx ??= new AudioContext();
      if (audioCtx.state === 'suspended') {
        void audioCtx.resume().catch(() => undefined);
      }
      sourceNode = audioCtx.createMediaStreamSource(stream);
      analyserNode = audioCtx.createAnalyser();
      analyserNode.fftSize = 256;
      rewireMode(modeFor(client));

      const samples = new Float32Array(analyserNode.fftSize);
      meterTimer = setInterval(() => {
        if (!analyserNode) return;
        analyserNode.getFloatTimeDomainData(samples);
        let sumSq = 0;
        for (let i = 0; i < samples.length; i += 1) {
          const s = samples[i] ?? 0;
          sumSq += s * s;
        }
        const rms = Math.sqrt(sumSq / samples.length);
        const normalized = Math.min(1, rms * 3.8);
        state.set((prev) => ({ ...prev, level: Number(normalized.toFixed(3)) }));
      }, 65);
    } catch {
      syncActiveState();
    }
  };

  // Enumerate real browser audio input devices if permitted.
  if (typeof navigator !== 'undefined' && navigator.mediaDevices?.enumerateDevices) {
    void navigator.mediaDevices
      .enumerateDevices()
      .then((list) => {
        const inputs = list.filter((d) => d.kind === 'audioinput' && d.label.trim().length > 0);
        if (inputs.length === 0) return;
        state.set((prev) => ({
          ...prev,
          devices: inputs.map((d, idx) => ({
            id: d.deviceId,
            name: d.label,
            selected: idx === 0,
          })),
        }));
      })
      .catch(() => undefined);
  }

  const unsubMedia = mediaPrivacy?.subscribe(syncActiveState);
  syncActiveState();

  return {
    port: {
      state: state.state,
      subscribe: state.subscribe,
      modeFor,
      setMode: (client, mode) => {
        state.set((prev) => ({
          ...prev,
          modesByClient: { ...prev.modesByClient, [client]: mode },
        }));
        persist();
        if (activeClient === client || activeClient === null) {
          syncActiveState();
        }
      },
      selectDevice: (deviceId) => {
        state.set((prev) => ({
          ...prev,
          devices: prev.devices.map((d) => ({ ...d, selected: d.id === deviceId })),
        }));
      },
    },
    attachStream,
    dispose: () => {
      unsubMedia?.();
      teardownGraph();
      if (audioCtx && audioCtx.state !== 'closed') {
        void audioCtx.close().catch(() => undefined);
      }
    },
  };
}
