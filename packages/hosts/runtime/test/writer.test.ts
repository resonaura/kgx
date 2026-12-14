/* SPDX-License-Identifier: Apache-2.0. */
import { Writable } from 'node:stream';
import { finished } from 'node:stream/promises';
import { describe, expect, it } from 'vitest';
import { OutputQueue } from '../src/node/writer.js';

class SlowOutput extends Writable {
  readonly chunks: number[][] = [];
  readonly completions: ((error?: Error | null) => void)[] = [];
  constructor() {
    super({ highWaterMark: 1 });
  }
  override _write(
    chunk: Uint8Array,
    _encoding: BufferEncoding,
    done: (error?: Error | null) => void,
  ): void {
    this.chunks.push([...chunk]);
    this.completions.push(done);
  }
  complete(): void {
    const callback = this.completions.shift();
    if (!callback) throw new Error('No pending write');
    callback();
  }
}
const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

describe('bounded stdio output queue', () => {
  it('preserves order and owns bytes while honoring real writable backpressure', async () => {
    const output = new SlowOutput();
    const failures: Error[] = [];
    const queue = new OutputQueue(output, (error) => failures.push(error));
    const mutable = Uint8Array.of(1, 2);
    queue.send(mutable);
    mutable.fill(99);
    queue.send(Uint8Array.of(3));
    queue.send(Uint8Array.of(4));
    expect(output.writableNeedDrain).toBe(true);
    expect(output.chunks).toEqual([[1, 2]]);
    let idle = false;
    const waiting = queue.stop().then(() => {
      idle = true;
    });
    await tick();
    expect(idle).toBe(false);
    output.complete();
    await tick();
    expect(output.chunks).toEqual([[1, 2], [3]]);
    output.complete();
    await tick();
    expect(idle).toBe(false);
    output.complete();
    await waiting;
    expect(output.chunks).toEqual([[1, 2], [3], [4]]);
    expect(failures).toEqual([]);
    expect(() => queue.send(Uint8Array.of(5))).toThrow('no longer accepting');
    output.end();
    await finished(output, { cleanup: true });
    queue.detach();
    expect(output.listenerCount('error')).toBe(0);
    expect(output.listenerCount('close')).toBe(0);
  });

  it('bounds both bytes and frame count including the in-flight write', async () => {
    for (const limits of [{ maxQueuedBytes: 2 }, { maxQueuedFrames: 1 }]) {
      const output = new SlowOutput();
      const failures: Error[] = [];
      const queue = new OutputQueue(output, (error) => failures.push(error), limits);
      queue.send(Uint8Array.of(1, 2));
      expect(() => queue.send(Uint8Array.of(3))).toThrow('queue limit');
      await expect(queue.idle()).rejects.toBe(failures[0]);
      expect(failures).toHaveLength(1);
      output.complete();
      await tick();
      output.end();
      await finished(output, { cleanup: true });
      queue.detach();
      expect(output.chunks).toEqual([[1, 2]]);
    }
  });

  it('rejects waiters on sink errors and never starts subsequent frames', async () => {
    const error = new Error('broken pipe');
    const output = new Writable({
      write(_chunk, _encoding, done) {
        done(error);
      },
    });
    const failures: Error[] = [];
    const queue = new OutputQueue(output, (error) => failures.push(error));
    const completed = finished(output, { cleanup: true });
    queue.send(Uint8Array.of(1));
    await expect(queue.idle()).rejects.toBe(error);
    await expect(completed).rejects.toBe(error);
    expect(failures).toEqual([error]);
    expect(() => queue.send(Uint8Array.of(2))).toThrow(error);
    queue.detach();
  });

  it('fails on premature close and rejects invalid queue limits', async () => {
    const output = new SlowOutput();
    const failures: Error[] = [];
    const queue = new OutputQueue(output, (error) => failures.push(error));
    queue.send(Uint8Array.of(1));
    const waiting = queue.idle();
    output.destroy();
    await expect(waiting).rejects.toThrow('closed before completion');
    expect(failures).toHaveLength(1);
    queue.detach();
    for (const size of [0, -1, NaN, Infinity, 1.5])
      expect(
        () =>
          new OutputQueue(new SlowOutput(), (error) => failures.push(error), {
            maxQueuedBytes: size,
          }),
      ).toThrow(RangeError);
  });
});
