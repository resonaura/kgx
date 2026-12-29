/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Port } from './ports.js';
import { createValue } from './value.js';

export interface SystemPromptField {
  readonly id: string;
  readonly label?: string;
  readonly placeholder?: string;
  readonly kind?: 'text' | 'password';
  readonly defaultValue?: string;
}

export interface SystemPromptAction {
  readonly id: string;
  readonly label: string;
  readonly variant?: 'primary' | 'secondary' | 'destructive';
}

export interface SystemPromptOptions {
  readonly appId?: string;
  readonly title: string;
  readonly description?: string;
  readonly fields?: readonly SystemPromptField[];
  /** A list to choose one of. The answer has the `id` of it as the action. */
  readonly choices?: readonly { readonly id: string; readonly label: string }[];
  readonly actions?: readonly SystemPromptAction[];
  readonly dismissible?: boolean;
}

export interface SystemPromptResult {
  readonly action: string | null;
  readonly values: Readonly<Record<string, string>>;
}

export interface ActiveSystemPrompt extends SystemPromptOptions {
  readonly id: string;
}

/**
 * OS-level floating system dialog port (analogous to macOS NSAlert / SecurityAgent).
 * Any app — in-process or over `ShellLink` IPC — can ask the shell to present a floating
 * vibrancy dialog independently of app window bounds.
 */
export interface SystemDialogsPort extends Port<readonly ActiveSystemPrompt[]> {
  readonly present: (options: SystemPromptOptions) => Promise<SystemPromptResult>;
  readonly respond: (id: string, result: SystemPromptResult) => void;
  readonly dismiss: (id: string) => void;
}

interface PendingPrompt {
  readonly request: ActiveSystemPrompt;
  readonly resolve: (result: SystemPromptResult) => void;
}

const EMPTY_VALUES: Readonly<Record<string, string>> = {};

export function createSystemDialogs(): SystemDialogsPort {
  const active = createValue<readonly ActiveSystemPrompt[]>([]);
  const pending = new Map<string, PendingPrompt>();
  let sequence = 0;

  const publish = (): void => {
    active.set(() => [...pending.values()].map((entry) => entry.request));
  };

  const respond = (id: string, result: SystemPromptResult): void => {
    const entry = pending.get(id);
    if (!entry) return;
    pending.delete(id);
    publish();
    entry.resolve(result);
  };

  return {
    state: active.state,
    subscribe: active.subscribe,
    present: (options) =>
      new Promise<SystemPromptResult>((resolve) => {
        sequence += 1;
        const id = `sys-dialog-${sequence}`;
        pending.set(id, { request: { ...options, id }, resolve });
        publish();
      }),
    respond,
    dismiss: (id) => respond(id, { action: null, values: EMPTY_VALUES }),
  };
}
