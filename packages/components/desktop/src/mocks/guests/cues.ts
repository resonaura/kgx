/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { cueWave, type Cue, type CuePort } from '../../voiceover/speak/cues.js';

interface SinkContext {
  setSinkId(id: string): Promise<void>;
}
const canChoose = (context: object): context is SinkContext => 'setSinkId' in context;

/** The sounds of the reader from the side of the screen where they belong. */
export function pageCues(): CuePort | undefined {
  if (typeof AudioContext === 'undefined') return undefined;
  let context: AudioContext | undefined;
  let sink = '';
  const waves = new Map<Cue, AudioBuffer>();
  const waveOf = (on: AudioContext, cue: Cue): AudioBuffer => {
    const known = waves.get(cue);
    if (known) return known;
    const wave = cueWave(cue, on.sampleRate);
    const buffer = on.createBuffer(1, wave.length, on.sampleRate);
    buffer.copyToChannel(wave, 0);
    waves.set(cue, buffer);
    return buffer;
  };
  const play: CuePort['play'] = (cue, { pan, output }) => {
    context ??= new AudioContext();
    const on = context;
    // A browser holds sound back until the person has pressed something on the page.
    if (on.state === 'suspended') void on.resume();
    const wanted = output ?? '';
    if (wanted !== sink && canChoose(on)) {
      sink = wanted;
      on.setSinkId(wanted).catch((error: unknown) => {
        console.warn(`The sounds of VoiceOver stay where they are: ${String(error)}`);
      });
    }
    const source = new AudioBufferSourceNode(on, { buffer: waveOf(on, cue) });
    source
      .connect(new StereoPannerNode(on, { pan }))
      .connect(new GainNode(on, { gain: 0.5 }))
      .connect(on.destination);
    source.start();
  };
  const devices = typeof navigator === 'undefined' ? undefined : navigator.mediaDevices;
  if (!devices?.enumerateDevices || !('setSinkId' in AudioContext.prototype)) return { play };
  return {
    play,
    // Without a permission the browser names none of them, and then there is nothing to choose.
    outputs: async () =>
      (await devices.enumerateDevices())
        .filter(
          ({ kind, deviceId, label }) =>
            kind === 'audiooutput' && label !== '' && deviceId !== '' && deviceId !== 'default',
        )
        .map(({ deviceId, label }) => ({ id: deviceId, name: label })),
  };
}
