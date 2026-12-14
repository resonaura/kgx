/* SPDX-License-Identifier: Apache-2.0. */
import { PassThrough, Readable, Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { serveStdio } from '../src/node/stdio.js';

function capture() {
  const chunks: Buffer[] = [];
  const output = new Writable({
    write(chunk: Buffer, _encoding, done) {
      chunks.push(Buffer.from(chunk));
      done();
    },
  });
  return { output, text: () => Buffer.concat(chunks).toString('utf8') };
}

describe('owned stdio channel', () => {
  it('preserves bytes, waits for final asynchronous replies and cleans endpoint/listeners', async () => {
    const input = new PassThrough();
    const sink = capture();
    let release: (() => void) | undefined;
    let closing: (() => void) | undefined;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started = new Promise<void>((resolve) => {
      closing = resolve;
    });
    let disposed = 0;
    const served = serveStdio(input, sink.output, (send) => ({
      push: send,
      async end() {
        closing?.();
        await pending;
        send(Buffer.from('final'));
      },
      dispose() {
        disposed++;
      },
    }));
    input.write(Buffer.from('one'));
    input.end(Buffer.from('two'));
    await started;
    expect(sink.output.writableEnded).toBe(false);
    if (!release) throw new Error('Missing final reply release');
    release();
    await served;
    expect(sink.text()).toBe('onetwofinal');
    expect(disposed).toBe(1);
    expect(sink.output.listenerCount('error')).toBe(0);
    expect(sink.output.listenerCount('close')).toBe(0);
  });

  it('tears down on input and output failures and propagates the original cause', async () => {
    const brokenInput = new Error('input failed');
    let disposed = 0;
    const input = Readable.from(
      (async function* () {
        yield Buffer.from('first');
        throw brokenInput;
      })(),
    );
    const sink = capture();
    await expect(
      serveStdio(input, sink.output, (send) => ({
        push: send,
        end: () => {
          throw new Error('EOF was not clean');
        },
        dispose: () => {
          disposed++;
        },
      })),
    ).rejects.toBe(brokenInput);
    expect(disposed).toBe(1);
    expect(sink.output.destroyed).toBe(true);
    const brokenOutput = new Error('output failed');
    const source = Readable.from([Buffer.from('reply')]);
    const output = new Writable({
      write(_chunk, _encoding, done) {
        done(brokenOutput);
      },
    });
    await expect(
      serveStdio(source, output, (send) => ({
        push: send,
        end: () => undefined,
        dispose: () => {
          disposed++;
        },
      })),
    ).rejects.toBe(brokenOutput);
    expect(disposed).toBe(2);
    expect(source.destroyed).toBe(true);
    expect(output.listenerCount('error')).toBe(0);
  });

  it('does not hang on a stalled output or shutdown', async () => {
    let disposed = 0;
    const output = new Writable({
      write(_chunk, _encoding, _done) {
        /* The peer never consumes this write. */
      },
    });
    await expect(
      serveStdio(
        Readable.from([Buffer.from('blocked')]),
        output,
        (send) => ({
          push: send,
          end: () => undefined,
          dispose: () => {
            disposed++;
          },
        }),
        { timeoutMs: 20 },
      ),
    ).rejects.toThrow('timed out');
    expect(disposed).toBe(1);
    expect(output.destroyed).toBe(true);
    const sink = capture();
    await expect(
      serveStdio(
        Readable.from([]),
        sink.output,
        () => ({
          push: () => {
            throw new Error('Unexpected input');
          },
          end: () =>
            new Promise<void>(() => {
              /* A host operation never completes. */
            }),
          dispose: () => {
            disposed++;
          },
        }),
        { timeoutMs: 20 },
      ),
    ).rejects.toThrow('timed out');
    expect(disposed).toBe(2);
  });

  it('bounds teardown even when a destroyed sink suppresses close events', async () => {
    const output = new Writable({
      emitClose: false,
      write(_chunk, _encoding, _done) {
        /* Stalled custom sink. */
      },
    });
    let disposed = 0;
    await expect(
      serveStdio(
        Readable.from([Buffer.from('blocked')]),
        output,
        (send) => ({
          push: send,
          end: () => undefined,
          dispose: () => {
            disposed++;
          },
        }),
        { timeoutMs: 20 },
      ),
    ).rejects.toThrow('timed out');
    expect(disposed).toBe(1);
    expect(output.listenerCount('error')).toBe(0);
  });

  it('reports teardown failure alongside the original protocol error', async () => {
    const primary = new Error('malformed frame');
    const cleanup = new Error('cleanup failed');
    const sink = capture();
    const result = serveStdio(Readable.from([Buffer.from('bad')]), sink.output, () => ({
      push: () => {
        throw primary;
      },
      end: () => {
        throw new Error('Unexpected EOF');
      },
      dispose: () => {
        throw cleanup;
      },
    }));
    await expect(result).rejects.toMatchObject({ errors: [primary, cleanup] });
  });

  it('rejects string input and queue overflow rather than corrupting or dropping bytes', async () => {
    let disposed = 0;
    const sink = capture();
    await expect(
      serveStdio(Readable.from(['decoded text']), sink.output, (send) => ({
        push: send,
        end: () => undefined,
        dispose: () => {
          disposed++;
        },
      })),
    ).rejects.toThrow('must contain bytes');
    const second = capture();
    await expect(
      serveStdio(
        Readable.from([Buffer.from('input')]),
        second.output,
        (send) => ({
          push: () => {
            send(Uint8Array.of(1, 2, 3));
          },
          end: () => undefined,
          dispose: () => {
            disposed++;
          },
        }),
        { maxQueuedBytes: 2 },
      ),
    ).rejects.toThrow('queue limit');
    expect(disposed).toBe(2);
  });
});
