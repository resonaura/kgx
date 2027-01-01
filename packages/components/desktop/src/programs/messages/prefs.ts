/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  ChatConversation,
  ChatMessage,
  ChatReaction,
  IMessageAccountConfig,
  MatrixAccountConfig,
  MessagesHost,
  MessagesState,
  TapbackKind,
} from './types.js';

export function mergeConversations(
  lists: readonly (readonly ChatConversation[])[],
  pinnedIds: ReadonlySet<string>,
  mutedIds: ReadonlySet<string>,
): readonly ChatConversation[] {
  return lists
    .flat()
    .map((c) => ({
      ...c,
      pinned: c.pinned || pinnedIds.has(c.id),
      muted: c.muted || mutedIds.has(c.id),
    }))
    .toSorted((a, b) => b.lastAt - a.lastAt);
}

export function initialMessagesState(): MessagesState {
  return {
    transports: [],
    conversations: [],
    selectedChatId: null,
    messages: [],
    loadingMessages: false,
    sending: false,
    search: '',
    filter: 'all',
    composing: false,
    composeTo: '',
    composeTransportId: 'imessage',
    accountsOpen: false,
    infoOpen: false,
    imessageConfig: { mode: 'bluebubbles', serverUrl: '' },
    matrixConfig: { homeserver: '' },
  };
}

export function sameOwnReaction(
  r: Pick<ChatReaction, 'fromMe' | 'kind' | 'emoji'>,
  kind: TapbackKind,
  emoji?: string,
): boolean {
  return r.fromMe && (emoji ? r.emoji === emoji : !r.emoji && r.kind === kind);
}

export function applyReactionToggle(
  messages: readonly ChatMessage[],
  messageId: string,
  kind: TapbackKind,
  has: boolean,
  emoji?: string,
): readonly ChatMessage[] {
  return messages.map((m) => {
    if (m.id !== messageId) return m;
    const rest = (m.reactions ?? []).filter((r) => !sameOwnReaction(r, kind, emoji));
    return {
      ...m,
      reactions: has
        ? rest
        : [...rest, { kind, sender: 'Me', fromMe: true, ...(emoji ? { emoji } : {}) }],
    };
  });
}

export interface PersistedPrefs {
  readonly pinnedIds?: readonly string[];
  readonly mutedIds?: readonly string[];
  readonly imessage?: IMessageAccountConfig;
  readonly matrix?: MatrixAccountConfig;
}

export interface PersistedSecrets {
  readonly imessagePassword?: string;
  readonly matrixToken?: string;
}

export function unrefTimer(timer: unknown): void {
  if (
    typeof timer === 'object' &&
    timer !== null &&
    'unref' in timer &&
    typeof timer.unref === 'function'
  ) {
    timer.unref();
  }
}

export function readMessagesPrefs(host: MessagesHost): PersistedPrefs | null {
  try {
    const raw = host.store?.load();
    return raw ? (JSON.parse(raw) as PersistedPrefs) : null;
  } catch {
    return null;
  }
}

export function writeMessagesPrefs(host: MessagesHost, prefs: PersistedPrefs): void {
  host.store?.save(JSON.stringify(prefs));
}

export async function readMessagesSecrets(host: MessagesHost): Promise<PersistedSecrets> {
  try {
    const raw = await host.secrets?.get();
    return raw ? (JSON.parse(raw) as PersistedSecrets) : {};
  } catch {
    return {};
  }
}

export async function writeMessagesSecrets(
  host: MessagesHost,
  secrets: PersistedSecrets,
): Promise<void> {
  await host.secrets?.set(JSON.stringify(secrets));
}
