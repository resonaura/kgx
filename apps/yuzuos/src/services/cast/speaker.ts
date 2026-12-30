/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AirPlayEndpoint, SoundPort } from '@kgx/desktop';
import type { Run } from './avahi.js';

/** The output that is heard nowhere here: what comes to it goes to the receivers. */
export const SHARED_SINK = 'yuzu_airplay';
/** A receiver starts no louder than this, whatever the computer itself was at. */
const LOUDEST = 60;

/** Those of Apple refuse the old protocol, although they still tell of it. */
const APPLE = /^(?:AudioAccessory|AppleTV|Mac|iMac|iPad|iPhone|RealityDevice)/i;
export const speaksRaop = ({ raop, model }: AirPlayEndpoint): boolean =>
  raop !== undefined && !APPLE.test(model || raop.am);

type Output = ReturnType<SoundPort['state']>['outputs'][number];

/** The output that PipeWire has for a receiver. Several of them may share one address. */
export function raopSink(outputs: readonly Output[], e: AirPlayEndpoint): Output | undefined {
  const all = outputs.filter(({ id }) => /^raop[._-]/.test(id));
  const here = all.filter(({ id }) => id.includes(e.ipAddress) || id.includes(e.host));
  return (
    all.find(({ id }) => id.endsWith(`.${e.ipAddress}.${e.raop?.port ?? e.port}`)) ??
    here.find(({ name }) => name === e.name) ??
    (here.length === 1 ? here[0] : undefined) ??
    all.find(({ name }) => name === e.name)
  );
}

/** Makes an output the one of the system. What it gives back brings the last one back. */
export async function chooseSink(
  run: Run,
  sink: string,
  loud: number,
): Promise<() => Promise<void>> {
  const old = await run('pactl', 'get-default-sink');
  const level = Math.round(Math.min(LOUDEST, Math.max(0, loud)));
  await run('pactl', 'set-sink-volume', sink, `${level}%`);
  await run('pactl', 'set-default-sink', sink);
  return async () => {
    // The person may have chosen another one meanwhile.
    if (old && old !== sink && (await run('pactl', 'get-default-sink')) === sink)
      await run('pactl', 'set-default-sink', old);
  };
}

/** One output for all receivers at once. It is there as long as one of them plays. */
export class SharedSpeaker {
  private users = 0;
  private last: Promise<unknown> = Promise.resolve();
  private close: (() => Promise<void>) | undefined;

  constructor(private readonly run: Run) {}

  private queue<Value>(step: () => Promise<Value>): Promise<Value> {
    const next = this.last.then(step, step);
    this.last = next.catch(() => undefined);
    return next;
  }
  private async open(loud: number): Promise<void> {
    const { run } = this;
    // One may be left of a shell that has ended without a farewell.
    for (const line of (await run('pactl', 'list', 'short', 'modules')).split('\n'))
      if (line.includes(`sink_name=${SHARED_SINK}`))
        await run('pactl', 'unload-module', line.split('\t')[0] ?? '');
    const module = await run(
      'pactl',
      'load-module',
      'module-null-sink',
      `sink_name=${SHARED_SINK}`,
      'sink_properties=device.description=AirPlay',
    );
    try {
      const back = await chooseSink(run, SHARED_SINK, loud);
      this.close = async () => {
        await back();
        await run('pactl', 'unload-module', module);
      };
    } catch (error) {
      await run('pactl', 'unload-module', module);
      throw error;
    }
  }
  /** Settles once it is the output of the system. What it gives back is called once. */
  take(loud: number): Promise<() => Promise<void>> {
    return this.queue(async () => {
      if (this.users === 0) await this.open(loud);
      this.users += 1;
      return () =>
        this.queue(async () => {
          this.users -= 1;
          if (this.users > 0) return;
          const { close } = this;
          this.close = undefined;
          await close?.();
        });
    });
  }
}
