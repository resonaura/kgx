/* SPDX-License-Identifier: Apache-2.0. */
import { finished, type Readable, type Writable } from 'node:stream';
import { OutputQueue, type OutputLimits } from './writer.js';

export interface ByteEndpoint {
  push(bytes: Uint8Array): void;
  /** Finish input, dispose subscriptions and drain in-flight calls before resolving. */
  end(): void | Promise<void>;
  /** Idempotent teardown, including when end or a stream failed. */
  dispose(): void | Promise<void>;
}
export interface StdioOptions extends OutputLimits {
  /** Bound an output drain or shutdown; waiting for input is not timed out. */
  readonly timeoutMs?: number;
}
function errorOf(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error), { cause: error });
}
async function deadline(task: Promise<void>, timeoutMs: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      task,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Stdio drain/shutdown timed out')), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Owns this input/output channel. Stdout carries bytes only; callers log diagnostics elsewhere. */
export async function serveStdio(
  input: Readable,
  output: Writable,
  create: (send: (bytes: Uint8Array) => void) => ByteEndpoint,
  options: StdioOptions = {},
): Promise<void> {
  const timeoutMs = options.timeoutMs ?? 30_000;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1)
    throw new RangeError('timeoutMs must be a positive safe integer');
  let failure: Error | undefined;
  const cleanupErrors: unknown[] = [];
  const fail = (error: unknown) => {
    failure ??= errorOf(error);
    queue.abort(failure);
    input.destroy();
    output.destroy();
  };
  const queue = new OutputQueue(output, fail, options);
  input.on('error', fail);
  // Register before any destruction: process.stdout resets destroyed/closed after emitting close.
  const monitors: (() => void)[] = [];
  const completed = (stream: Readable | Writable): Promise<void> =>
    new Promise((resolve) => {
      monitors.push(
        finished(stream, (error) => {
          if (error) failure ??= errorOf(error);
          resolve();
        }),
      );
    });
  const inputDone = completed(input);
  const outputDone = completed(output);
  let endpoint: ByteEndpoint | undefined;
  try {
    endpoint = create((bytes) => queue.send(bytes));
    for await (const chunk of input) {
      if (!(chunk instanceof Uint8Array))
        throw new Error('Stdio input must contain bytes, not decoded strings');
      endpoint.push(chunk);
      await deadline(queue.idle(), timeoutMs);
    }
    if (failure) throw failure;
    await deadline(Promise.resolve(endpoint.end()), timeoutMs);
    await deadline(queue.stop(), timeoutMs);
    output.end();
    await deadline(outputDone, timeoutMs);
  } catch (error) {
    fail(error);
  } finally {
    try {
      await deadline(Promise.resolve(endpoint?.dispose()), timeoutMs);
    } catch (error) {
      cleanupErrors.push(error);
      fail(error);
    }
    // Error/close listeners stay attached until both owned streams have reached a terminal state.
    if (!input.readableEnded && !input.destroyed) input.destroy();
    if (!output.writableFinished && !output.destroyed) output.destroy();
    try {
      await deadline(
        Promise.all([inputDone, outputDone]).then(() => undefined),
        timeoutMs,
      );
    } catch (error) {
      failure ??= errorOf(error);
    }
    for (const detach of monitors) detach();
    input.off('error', fail);
    queue.detach();
  }
  if (cleanupErrors.length && failure)
    throw new AggregateError(
      [failure, ...cleanupErrors.filter((error) => error !== failure)],
      `Stdio cleanup failed: ${failure.message}`,
    );
  if (failure) throw failure;
}
