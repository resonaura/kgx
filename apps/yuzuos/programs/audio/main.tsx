/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { AudioSetup, MultiVendorGroupEngine } from '@kgx/desktop/programs';
import { defineProgram } from '@kgx/yuzu-host/program';
import { AlsaMidi } from '../../src/services/cast/midi.js';
import { borrowAudio } from '../../src/services/cast/shared.js';

const report = (message: string): void => console.error(`Audio & MIDI Setup: ${message}`);

export default defineProgram({
  start: ({ host }) => {
    const audio = borrowAudio(host.ipc, report);
    const studio = new MultiVendorGroupEngine(audio.cast, audio.sound, () => undefined);
    const stopStudio = studio.start();
    const midi = new AlsaMidi(() => report('ALSA MIDI error'));
    return {
      render: (window) => <AudioSetup window={window} studio={studio} midi={midi} />,
      stop: () => {
        stopStudio();
        audio.stop();
      },
    };
  },
});
