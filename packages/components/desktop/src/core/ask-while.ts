/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  SystemPromptOptions,
  SystemPromptResult,
  SystemDialogsPort,
} from './system-dialogs.js';

/** A question that goes away with the thing that asks it. */
export async function askWhile(
  dialogs: SystemDialogsPort,
  question: SystemPromptOptions,
  signal: AbortSignal,
): Promise<SystemPromptResult> {
  signal.throwIfAborted();
  const before = new Set(dialogs.state().map(({ id }) => id));
  const answer = dialogs.present(question);
  const own = dialogs.state().find(({ id }) => !before.has(id));
  const stop = (): void => {
    if (own) dialogs.dismiss(own.id);
  };
  signal.addEventListener('abort', stop, { once: true });
  try {
    const given = await answer;
    signal.throwIfAborted();
    return given;
  } finally {
    signal.removeEventListener('abort', stop);
  }
}
