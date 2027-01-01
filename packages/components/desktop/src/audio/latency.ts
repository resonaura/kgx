/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AirPlayEndpoint } from '../cast/discovery.js';

export type AudioTransport = 'wired' | 'airplay' | 'cast' | 'bluetooth' | 'virtual';
export type LatencySource = 'reported' | 'profile' | 'calibrated';

export interface ResolvedLatency {
  readonly ms: number;
  readonly transport: AudioTransport;
  readonly source: LatencySource;
  readonly codec?: string;
}

/** Baseline local hardware (ALSA / USB / HDMI / analog) pipeline latency in milliseconds. */
export const WIRED_LATENCY_MS = 5;
/** AirPlay 2 realtime / PipeWire RAOP default playback latency in milliseconds. */
export const AIRPLAY2_LATENCY_MS = 250;
/** Legacy AirPlay 1 (RAOP without AirPlay 2 realtime timing) playback latency in milliseconds. */
export const AIRPLAY1_LATENCY_MS = 2000;
/** Google Cast realtime audio latency baseline in milliseconds. */
export const CAST_AUDIO_LATENCY_MS = 350;
/** Google Cast rolling 1s HLS audio stream end-to-end latency in milliseconds. */
export const CAST_HLS_LATENCY_MS = 2200;
/** Google Cast screen/video cast pipeline latency baseline in milliseconds. */
export const CAST_SCREEN_LATENCY_MS = 450;
/** Fallback Bluetooth A2DP latency when the active codec is unknown. */
export const BLUETOOTH_DEFAULT_LATENCY_MS = 175;
/**
 * Minimum reported latency (ms) on a Bluetooth sink considered real hardware AVDTP
 * Delay Reporting rather than an uninitialized PipeWire quantum buffer.
 */
export const BLUETOOTH_AVDTP_MIN_MS = 25;

/**
 * Empirically calibrated end-to-end Bluetooth codec latencies (encoding + RF transport +
 * receiver jitter buffer + DAC) used automatically when AVDTP Delay Reporting is absent.
 */
export const BLUETOOTH_CODEC_LATENCY_MS: Readonly<Record<string, number>> = {
  lc3: 35,
  lc3plus: 35,
  bap: 35,
  le_audio: 35,
  aptx_ll: 40,
  aptx_low_latency: 40,
  faststream: 45,
  faststream_duplex: 45,
  cvsd: 55,
  msbc: 55,
  hfp: 55,
  hsp: 55,
  opus: 60,
  opus_g: 60,
  opus_05: 60,
  opus_05_51: 60,
  opus_05_71: 60,
  opus_05_duplex: 60,
  aptx: 120,
  aptx_hd: 150,
  aptx_adaptive: 150,
  aptx_tws: 150,
  sbc_xq: 155,
  sbc: 170,
  aac: 190,
  ldac: 220,
};

function sanitizeCodecKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replaceAll('-', '_')
    .replaceAll(' ', '_')
    .replace(/^a2dp_sink_/, '')
    .replace(/^a2dp_source_/, '')
    .replace(/^headset_head_unit_/, '');
}

/** Extracts a canonical Bluetooth codec identifier from PipeWire codec/profile strings. */
export function normalizeBluetoothCodec(codec?: string, profile?: string): string | undefined {
  if (codec?.trim()) {
    const key = sanitizeCodecKey(codec);
    if (key in BLUETOOTH_CODEC_LATENCY_MS) return key;
    if (key.startsWith('sbc_xq')) return 'sbc_xq';
    if (key.startsWith('aptx_ll')) return 'aptx_ll';
    if (key.startsWith('aptx_hd')) return 'aptx_hd';
    if (key.startsWith('aptx_adaptive')) return 'aptx_adaptive';
    if (key.startsWith('aptx')) return 'aptx';
    if (key.startsWith('opus')) return 'opus';
    if (key.startsWith('lc3')) return 'lc3';
    if (key.startsWith('ldac')) return 'ldac';
    if (key.startsWith('aac')) return 'aac';
    if (key.startsWith('sbc')) return 'sbc';
    if (key.startsWith('msbc')) return 'msbc';
    if (key.startsWith('cvsd')) return 'cvsd';
    return key;
  }
  if (!profile?.trim()) return undefined;
  const lowered = profile.trim().toLowerCase().replaceAll('-', '_');
  if (lowered.includes('bap') || lowered.includes('lc3') || lowered.includes('le_audio')) {
    return 'lc3';
  }
  if (lowered.includes('msbc')) return 'msbc';
  if (lowered.includes('cvsd')) return 'cvsd';
  if (lowered.includes('headset') || lowered.includes('hfp') || lowered.includes('hsp')) {
    return 'hfp';
  }
  const suffix = sanitizeCodecKey(lowered);
  if (suffix in BLUETOOTH_CODEC_LATENCY_MS) return suffix;
  return undefined;
}

/** Resolves end-to-end Bluetooth latency, honoring hardware AVDTP Delay Reporting first. */
export function resolveBluetoothLatencyMs(options?: {
  readonly codec?: string;
  readonly profile?: string;
  readonly reportedMs?: number;
}): ResolvedLatency {
  const codec = normalizeBluetoothCodec(options?.codec, options?.profile);
  const reported = options?.reportedMs;
  if (reported !== undefined && Number.isFinite(reported) && reported >= BLUETOOTH_AVDTP_MIN_MS) {
    return {
      ms: Math.round(reported),
      transport: 'bluetooth',
      source: 'reported',
      ...(codec ? { codec } : {}),
    };
  }
  const ms =
    (codec !== undefined ? BLUETOOTH_CODEC_LATENCY_MS[codec] : undefined) ??
    BLUETOOTH_DEFAULT_LATENCY_MS;
  return {
    ms,
    transport: 'bluetooth',
    source: 'profile',
    ...(codec ? { codec } : {}),
  };
}

/** Resolves AirPlay output latency for PipeWire RAOP and AirPlay 2 / legacy AirPlay 1 senders. */
export function resolveAirPlayLatencyMs(
  endpoint?: Pick<AirPlayEndpoint, 'buffered' | 'airplay2' | 'raop'>,
  options?: {
    readonly sessionLatencyMs?: number;
    readonly transport?: 'raop' | 'doubletake';
  },
): ResolvedLatency {
  const sessionMs = options?.sessionLatencyMs;
  if (sessionMs !== undefined && Number.isFinite(sessionMs) && sessionMs > 0) {
    return { ms: Math.round(sessionMs), transport: 'airplay', source: 'reported' };
  }
  if (options?.transport === 'raop') {
    return { ms: AIRPLAY2_LATENCY_MS, transport: 'airplay', source: 'profile' };
  }
  const airplay2 = Boolean(endpoint?.airplay2 || endpoint?.buffered);
  return {
    ms: airplay2 ? AIRPLAY2_LATENCY_MS : AIRPLAY1_LATENCY_MS,
    transport: 'airplay',
    source: 'profile',
  };
}

/** Resolves Google Cast output latency (realtime Cast audio, HLS audio bridge, or screen cast). */
export function resolveCastLatencyMs(options?: {
  readonly purpose?: 'audio' | 'screen' | 'media';
  readonly hls?: boolean;
}): ResolvedLatency {
  if (options?.hls) {
    return { ms: CAST_HLS_LATENCY_MS, transport: 'cast', source: 'profile' };
  }
  if (options?.purpose === 'screen') {
    return { ms: CAST_SCREEN_LATENCY_MS, transport: 'cast', source: 'profile' };
  }
  return { ms: CAST_AUDIO_LATENCY_MS, transport: 'cast', source: 'profile' };
}

export interface SinkLatencyInput {
  readonly id: string;
  readonly name: string;
  readonly codec?: string;
  readonly profile?: string;
  readonly sessionLatencyMs?: number;
  readonly internalLatencyMs?: number;
  readonly reportedLatencyMs?: number;
  readonly portOffsetMs?: number;
}

/**
 * Resolves automatic end-to-end latency for any system audio sink (PipeWire / PulseAudio / mock)
 * without requiring acoustic calibration.
 */
export function resolveSinkLatency(input: SinkLatencyInput): ResolvedLatency {
  const idLower = input.id.toLowerCase();
  const combined = `${input.id} ${input.name}`.toLowerCase();
  const internalMs =
    input.internalLatencyMs !== undefined &&
    Number.isFinite(input.internalLatencyMs) &&
    input.internalLatencyMs > 0
      ? Math.round(input.internalLatencyMs)
      : undefined;

  if (/^raop[._-]/.test(idLower) || idLower.includes('airplay')) {
    const sessionMs =
      input.sessionLatencyMs !== undefined &&
      Number.isFinite(input.sessionLatencyMs) &&
      input.sessionLatencyMs > 0
        ? Math.round(input.sessionLatencyMs)
        : undefined;
    if (sessionMs !== undefined) {
      return { ms: sessionMs, transport: 'airplay', source: 'reported' };
    }
    if (internalMs !== undefined) {
      return { ms: internalMs, transport: 'airplay', source: 'reported' };
    }
    return { ms: AIRPLAY2_LATENCY_MS, transport: 'airplay', source: 'profile' };
  }

  if (
    idLower.includes('bluez') ||
    combined.includes('bluetooth') ||
    combined.includes('airpods') ||
    Boolean(input.codec) ||
    Boolean(input.profile)
  ) {
    const resolved = resolveBluetoothLatencyMs({
      codec: input.codec,
      profile: input.profile,
      reportedMs: input.reportedLatencyMs,
    });
    if (
      resolved.source === 'profile' &&
      input.portOffsetMs !== undefined &&
      Number.isFinite(input.portOffsetMs) &&
      input.portOffsetMs > 0
    ) {
      return { ...resolved, ms: Math.round(input.portOffsetMs), source: 'calibrated' };
    }
    return resolved;
  }

  if (/^yuzu_[0-9a-f]{32}$/.test(idLower) || idLower.includes('chromecast') || idLower.includes('googlecast')) {
    return {
      ms: internalMs ?? CAST_HLS_LATENCY_MS,
      transport: 'cast',
      source: internalMs !== undefined ? 'reported' : 'profile',
    };
  }

  if (
    idLower.includes('virtual') ||
    idLower.includes('loopback') ||
    idLower.includes('null') ||
    idLower.includes('combine')
  ) {
    return {
      ms: internalMs ?? WIRED_LATENCY_MS,
      transport: 'virtual',
      source: internalMs !== undefined ? 'reported' : 'profile',
    };
  }

  const wiredOffset =
    input.portOffsetMs !== undefined &&
    Number.isFinite(input.portOffsetMs) &&
    input.portOffsetMs > 0
      ? Math.round(WIRED_LATENCY_MS + input.portOffsetMs)
      : undefined;

  return {
    ms: wiredOffset ?? WIRED_LATENCY_MS,
    transport: 'wired',
    source: wiredOffset !== undefined ? 'calibrated' : 'profile',
  };
}

/** Converts milliseconds to integer nanoseconds for PipeWire `ProcessLatency`. */
export function latencyToNsec(ms: number): number {
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.round(ms * 1_000_000);
}

/** Converts milliseconds to integer microseconds for PulseAudio `set-port-latency-offset`. */
export function latencyToUsec(ms: number): number {
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.round(ms * 1_000);
}
