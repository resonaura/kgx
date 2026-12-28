/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createBrowserMediaPrivacyMonitor } from '@kgx/desktop';
import {
  openLinuxAudioFx,
  parseAudioInputDevices,
  probeVoiceIsolationBackend,
  renderPipeWireAudioFxConfig,
} from '../src/services/audiofx/index.js';

let workDir: string;

beforeEach(async () => {
  workDir = await mkdtemp(join(tmpdir(), 'yuzu-audiofx-test-'));
});

afterEach(() => rm(workDir, { recursive: true, force: true }));

describe('Linux yuzu-audiofx (PipeWire filter-chain + DeepFilterNet/RNNoise/ONNX)', () => {
  it('prefers DeepFilterNet LADSPA, falls back to RNNoise, then ONNX', () => {
    const df = probeVoiceIsolationBackend((p) => p.includes('libdeep_filter_ladspa.so'));
    expect(df.backend).toBe('deepfilternet');

    const rn = probeVoiceIsolationBackend((p) => p.includes('librnnoise_ladspa.so'));
    expect(rn.backend).toBe('rnnoise');

    const onnx = probeVoiceIsolationBackend(() => false);
    expect(onnx.backend).toBe('onnx');
  });

  it('renders PipeWire filter-chain configs with pause-on-idle for Standard, Voice Isolation, and Wide Spectrum', () => {
    const std = renderPipeWireAudioFxConfig({
      mode: 'standard',
      probe: { backend: 'deepfilternet', pluginPath: '/usr/lib/ladspa/libdeep_filter_ladspa.so' },
    });
    expect(std).toContain('bq_highpass');
    expect(std).toContain('node.pause-on-idle = true');

    const vi = renderPipeWireAudioFxConfig({
      mode: 'voice-isolation',
      probe: { backend: 'deepfilternet', pluginPath: '/usr/lib/ladspa/libdeep_filter_ladspa.so' },
    });
    expect(vi).toContain('deep_filter_mono');

    const wide = renderPipeWireAudioFxConfig({
      mode: 'wide-spectrum',
      probe: { backend: 'deepfilternet', pluginPath: '/usr/lib/ladspa/libdeep_filter_ladspa.so' },
    });
    expect(wide).toContain('label = copy');
    expect(wide).not.toContain('deep_filter_mono');
  });

  it('persists per-app Mic Modes, stays idle when no mic is active, and filters monitor/virtual sources', async () => {
    const media = createBrowserMediaPrivacyMonitor();
    const modesPath = join(workDir, 'modes.json');
    const confPath = join(workDir, '60-yuzu-audiofx.conf');
    const devices = parseAudioInputDevices(
      JSON.stringify([
        { name: 'alsa_input.usb-mic', description: 'USB Studio Mic' },
        { name: 'alsa_output.speakers.monitor', description: 'Monitor of Speakers' },
        { name: 'yuzu_managed_mic', description: 'YuzuOS Managed Microphone' },
      ]),
      'alsa_input.usb-mic',
    );
    expect(devices).toHaveLength(1);
    expect(devices[0]?.name).toBe('USB Studio Mic');

    const fx = await openLinuxAudioFx({
      mediaPrivacy: media.port,
      modesPath,
      confPath,
      probe: { backend: 'deepfilternet', pluginPath: '/usr/lib/ladspa/libdeep_filter_ladspa.so' },
      runner: async (_cmd, args) => {
        if (args.includes('sources')) {
          return JSON.stringify([{ name: 'alsa_input.builtin', description: 'Built-in Mic' }]);
        }
        return 'alsa_input.builtin\n';
      },
    });

    try {
      // Zero idle overhead when no microphone stream is active.
      expect(fx.port.state().processing).toBe(false);

      // Independent per-app persistence.
      fx.port.setMode('com.discordapp.Discord', 'voice-isolation');
      fx.port.setMode('com.obsproject.Studio', 'wide-spectrum');
      expect(fx.port.modeFor('com.discordapp.Discord')).toBe('voice-isolation');
      expect(fx.port.modeFor('com.obsproject.Studio')).toBe('wide-spectrum');
      expect(fx.port.modeFor('com.other.app')).toBe('standard');

      const saved = JSON.parse(await readFile(modesPath, 'utf8')) as Record<string, string>;
      expect(saved['com.discordapp.Discord']).toBe('voice-isolation');

      // Activating Discord mic engages Voice Isolation with DeepFilterNet.
      const sid = await media.port.startStream!({
        kind: 'microphone',
        client: 'com.discordapp.Discord',
        appName: 'Discord',
        real: false,
      });
      expect(fx.port.state().processing).toBe(true);
      expect(fx.port.state().backend).toBe('deepfilternet');
      expect(await readFile(confPath, 'utf8')).toContain('deep_filter_mono');

      // Stopping mic returns immediately to zero idle overhead.
      if (sid) media.port.stopSession(sid);
      expect(fx.port.state().processing).toBe(false);
    } finally {
      fx.stop();
      media.dispose();
    }
  });
});
