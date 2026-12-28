/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { createBrowserAudioFxPort } from '../../src/privacy/browser/audiofx.js';
import { createBrowserMediaPrivacyMonitor } from '../../src/privacy/browser/monitor.js';

describe('Browser AudioFX DSP controller', () => {
  it('enforces zero idle overhead, per-app mode isolation, and Wide Spectrum bypass', async () => {
    const media = createBrowserMediaPrivacyMonitor();
    let stored: string | null = null;
    const fx = createBrowserAudioFxPort({
      mediaPrivacy: media.port,
      store: {
        load: () => stored,
        save: (text) => {
          stored = text;
        },
      },
    });

    try {
      expect(fx.port.state().processing).toBe(false);
      expect(fx.port.state().level).toBe(0);

      fx.port.setMode('com.discordapp.Discord', 'voice-isolation');
      fx.port.setMode('com.resonaura.meet', 'wide-spectrum');
      expect(fx.port.modeFor('com.discordapp.Discord')).toBe('voice-isolation');
      expect(fx.port.modeFor('com.resonaura.meet')).toBe('wide-spectrum');
      expect(stored).toContain('voice-isolation');

      const sid = await media.port.startStream!({
        kind: 'microphone',
        client: 'com.discordapp.Discord',
        appName: 'Discord',
        real: false,
      });
      expect(fx.port.state().processing).toBe(true);

      // Switching to Wide Spectrum bypasses DSP.
      fx.port.setMode('com.discordapp.Discord', 'wide-spectrum');
      expect(fx.port.state().processing).toBe(false);
      expect(fx.port.state().backend).toBe('bypass');

      // Stopping stream returns to idle.
      if (sid) media.port.stopSession(sid);
      expect(fx.port.state().processing).toBe(false);
      expect(fx.port.state().level).toBe(0);
    } finally {
      fx.dispose();
      media.dispose();
    }
  });
});
