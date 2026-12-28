/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { MicMode, VoiceIsolationBackend } from '@kgx/desktop';

export const MANAGED_MIC_NODE_NAME = 'yuzu_managed_mic';

const DEEPFILTERNET_PATHS = [
  '/usr/lib/ladspa/libdeep_filter_ladspa.so',
  '/usr/lib64/ladspa/libdeep_filter_ladspa.so',
  '/usr/local/lib/ladspa/libdeep_filter_ladspa.so',
] as const;

const RNNOISE_PATHS = [
  '/usr/lib/ladspa/librnnoise_ladspa.so',
  '/usr/lib64/ladspa/librnnoise_ladspa.so',
  '/usr/local/lib/ladspa/librnnoise_ladspa.so',
] as const;

export interface VoiceIsolationProbeResult {
  readonly backend: VoiceIsolationBackend;
  readonly pluginPath: string | null;
}

/**
 * Selects the best available real-time Voice Isolation DSP backend on Linux:
 * 1. DeepFilterNet 48 kHz LADSPA plugin (preferred for Apple-grade speech clarity)
 * 2. RNNoise (`noise-suppression-for-voice`) LADSPA plugin
 * 3. ONNX neural fallback (via shared ORT runtime)
 */
export function probeVoiceIsolationBackend(
  exists: (path: string) => boolean = existsSync,
  extraSearchDirs: readonly string[] = [],
): VoiceIsolationProbeResult {
  const dfCandidates = [
    ...extraSearchDirs.map((dir) => join(dir, 'libdeep_filter_ladspa.so')),
    ...DEEPFILTERNET_PATHS,
  ];
  for (const path of dfCandidates) {
    if (exists(path)) return { backend: 'deepfilternet', pluginPath: path };
  }

  const rnCandidates = [
    ...extraSearchDirs.map((dir) => join(dir, 'librnnoise_ladspa.so')),
    ...RNNOISE_PATHS,
  ];
  for (const path of rnCandidates) {
    if (exists(path)) return { backend: 'rnnoise', pluginPath: path };
  }

  return { backend: 'onnx', pluginPath: null };
}

export function defaultAudioFxConfPath(
  env: Readonly<Record<string, string | undefined>> = process.env,
): string {
  const configHome = env.XDG_CONFIG_HOME || join(env.HOME || homedir(), '.config');
  return join(configHome, 'pipewire', 'pipewire.conf.d', '60-yuzu-audiofx.conf');
}

export interface FilterChainSpec {
  readonly mode: MicMode;
  readonly probe: VoiceIsolationProbeResult;
  readonly targetPhysicalSource?: string;
}

/**
 * Generates a PipeWire `libpipewire-module-filter-chain` virtual microphone configuration.
 * - Exposes a stable virtual source (`yuzu_managed_mic`) so switching modes never drops calls
 * - Sets `node.pause-on-idle = true` and `node.passive = true` for 0% idle CPU overhead
 * - Standard: light 80 Hz DC/high-pass filter preserving natural room tone
 * - Voice Isolation: DeepFilterNet 48 kHz LADSPA (preferred) or RNNoise / ONNX fallback
 * - Wide Spectrum: pure zero-filter passthrough (no suppression, gate, or AGC)
 */
export function renderPipeWireAudioFxConfig(spec: FilterChainSpec): string {
  const { mode, probe, targetPhysicalSource } = spec;
  const targetLine = targetPhysicalSource
    ? `        target.object = ${JSON.stringify(targetPhysicalSource)}\n`
    : '';

  let nodesBlock: string;
  if (mode === 'wide-spectrum') {
    nodesBlock = `          {
            type = builtin
            name = yuzu_wide_passthrough
            label = copy
          }`;
  } else if (mode === 'standard') {
    nodesBlock = `          {
            type = builtin
            name = yuzu_standard_hpf
            label = bq_highpass
            control = { "Freq" = 80.0 "Q" = 0.707 }
          }`;
  } else if (probe.backend === 'deepfilternet' && probe.pluginPath) {
    nodesBlock = `          {
            type = ladspa
            name = yuzu_deepfilternet
            plugin = ${JSON.stringify(probe.pluginPath)}
            label = deep_filter_mono
            control = { "Attenuation Limit (dB)" = 100 }
          }`;
  } else if (probe.backend === 'rnnoise' && probe.pluginPath) {
    nodesBlock = `          {
            type = ladspa
            name = yuzu_rnnoise
            plugin = ${JSON.stringify(probe.pluginPath)}
            label = noise_suppressor_mono
            control = { "VAD Threshold (%)" = 50.0 "VAD Grace Period (ms)" = 200 }
          }`;
  } else {
    // ONNX fallback route: lightweight speech-band pre-filter feeding the shared ORT audio worker.
    nodesBlock = `          {
            type = builtin
            name = yuzu_onnx_prefilter
            label = bq_highpass
            control = { "Freq" = 120.0 "Q" = 0.85 }
          }`;
  }

  return `# Managed by yuzu-audiofx — mode: ${mode} (${mode === 'voice-isolation' ? probe.backend : 'builtin'})
context.modules = [
  {
    name = libpipewire-module-filter-chain
    args = {
      node.description = "YuzuOS Managed Microphone"
      media.name = "YuzuOS Managed Microphone"
      filter.graph = {
        nodes = [
${nodesBlock}
        ]
      }
      audio.rate = 48000
      audio.position = [ MONO ]
      capture.props = {
        node.name = "${MANAGED_MIC_NODE_NAME}_capture"
        node.passive = true
        node.pause-on-idle = true
${targetLine}      }
      playback.props = {
        node.name = "${MANAGED_MIC_NODE_NAME}"
        media.class = Audio/Source
        node.pause-on-idle = true
        priority.session = 2500
      }
    }
  }
]
`;
}
