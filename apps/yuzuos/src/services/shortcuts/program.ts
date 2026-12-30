/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readFile, rm } from 'node:fs/promises';
import type { SystemPromptOptions, SystemPromptResult } from '@kgx/desktop';
import { OrderError, type Order } from '@kgx/desktop/programs';
import type { IpcService } from '@kgx/yuzu-host';
import { fields } from '../bus.js';
import { NO_LISTS, plain, readLists, TOPIC, type Lists } from './talk.js';

const SHELL = 'shell';

interface Waiting {
  readonly done: (value: string) => void;
  readonly failed: (error: Error) => void;
}

/** The shell, as Shortcuts speaks to it from its own process. */
export class ShellTalk {
  private readonly waiting = new Map<number, Waiting>();
  private readonly unlisten: () => void;
  private count = 0;

  constructor(
    private readonly ipc: Pick<IpcService, 'on' | 'send'>,
    private readonly report: (error: unknown) => void,
    onStop: (shortcut: string) => void,
  ) {
    this.unlisten = ipc.on(TOPIC, ({ from, data }) => {
      if (from !== SHELL) return;
      const told = fields(data);
      if (typeof told.stopRun === 'string') onStop(told.stopRun);
      if (typeof told.answer === 'number') this.take(told.answer, told).catch(report);
    });
  }

  private async take(call: number, told: ReturnType<typeof fields>): Promise<void> {
    const waiting = this.waiting.get(call);
    if (!waiting) return;
    this.waiting.delete(call);
    const { value, path, problem, about } = told;
    if (typeof value === 'string') return waiting.done(value);
    if (typeof path === 'string') {
      try {
        waiting.done(await readFile(path, 'utf8'));
      } catch (error) {
        waiting.failed(error instanceof Error ? error : new Error(String(error)));
      }
      return rm(path, { force: true });
    }
    const words = typeof about === 'string' ? about : '';
    waiting.failed(
      problem === 'missing' || problem === 'unable' || problem === 'refused'
        ? new OrderError(problem, words)
        : new Error(words),
    );
  }

  private async call(what: Readonly<Record<string, unknown>>, signal?: AbortSignal) {
    signal?.throwIfAborted();
    this.count += 1;
    const call = this.count;
    const answer = Promise.withResolvers<string>();
    this.waiting.set(call, { done: answer.resolve, failed: answer.reject });
    const stop = (): void => {
      this.tell({ stop: call });
      this.waiting.delete(call);
      answer.reject(signal?.reason);
    };
    signal?.addEventListener('abort', stop, { once: true });
    try {
      if (!(await this.ipc.send(SHELL, TOPIC, plain({ call, ...what }))))
        throw new OrderError('unable');
      return await answer.promise;
    } finally {
      this.waiting.delete(call);
      signal?.removeEventListener('abort', stop);
    }
  }

  /** Tells the shell something that has no answer. */
  tell(what: Readonly<Record<string, unknown>>): void {
    this.ipc.send(SHELL, TOPIC, plain(what)).catch(this.report);
  }
  readonly order = (order: Order): Promise<string> => this.call({ order });
  readonly ask = async (
    question: SystemPromptOptions,
    signal: AbortSignal,
  ): Promise<SystemPromptResult> => {
    const { action, values } = fields(JSON.parse(await this.call({ ask: question }, signal)));
    return {
      action: typeof action === 'string' ? action : null,
      values: Object.fromEntries(
        Object.entries(fields(values)).flatMap(([id, value]) =>
          typeof value === 'string' ? [[id, value]] : [],
        ),
      ),
    };
  };
  readonly copy = async (text: string): Promise<void> => void (await this.call({ copy: text }));
  readonly paste = async (): Promise<string | null> => {
    const text: unknown = JSON.parse(await this.call({ paste: true }));
    return typeof text === 'string' ? text : null;
  };
  async lists(): Promise<Lists> {
    try {
      return readLists(JSON.parse(await this.call({ lists: true })));
    } catch (error) {
      this.report(error);
      return NO_LISTS;
    }
  }
  end(): void {
    this.unlisten();
  }
}
