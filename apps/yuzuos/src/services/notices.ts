/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue, type NotificationsPort, type OwnNotice } from '@kgx/desktop';
import type { ShellNotification } from '@kgx/shell';
import type { DBusConnection } from '@kgx/platform-desktop';
import { fields, number, plain, text, texts } from './bus.js';

const NAME = 'org.freedesktop.Notifications';
const PATH = '/org/freedesktop/Notifications';
const DEFAULT = 'default';
/** Why a notification has gone. */
const CLOSED = { byPerson: 2, byProgram: 3 } as const;
const MOST = 100;

/** Programs may send markup. The shell shows words: tags go, entities become letters. */
export function plainBody(body: string): string {
  const letters: Readonly<Record<string, string>> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
  };
  return body
    .replace(/<\/?(?:b|i|u|a|img)(?:\s[^<>]*)?\/?>/gi, '')
    .replace(/&(amp|lt|gt|quot|apos);/g, (whole, name: string) => letters[name] ?? whole);
}

export interface Notices {
  readonly port: NotificationsPort;
  /** A notice of the shell itself. */
  readonly tell: (notice: OwnNotice) => void;
  readonly stop: () => void;
}

/** This shell as the notification service of the session. */
export async function openNotices(
  bus: DBusConnection,
  ownerOf: (program: string) => string,
  clock: () => string,
): Promise<Notices> {
  const state = createValue<readonly ShellNotification[]>([]);
  let last = 0;
  /** What a press does on those of the shell. */
  const own = new Map<string, (action?: string) => void>();
  /** Inline quick-reply handler for shell notices (e.g. incoming Messages). */
  const ownReplies = new Map<string, (text: string) => void>();

  const signal = (member: string, signature: string, body: readonly unknown[]): void =>
    bus.emit({ path: PATH, interface: NAME, member, signature, body });
  const close = (id: string, reason: number): boolean => {
    if (!state.state().some((note) => note.id === id)) return false;
    state.set((notes) => notes.filter((note) => note.id !== id));
    ownReplies.delete(id);
    // No program waits to hear of those of the shell.
    if (!own.delete(id)) signal('NotificationClosed', 'uu', [Number(id), reason]);
    return true;
  };
  const act = (id: string, action: string): void => {
    if (!state.state().some((note) => note.id === id)) return;
    const open = own.get(id);
    if (open) open(action === DEFAULT ? undefined : action);
    else signal('ActionInvoked', 'us', [Number(id), action]);
    close(id, CLOSED.byPerson);
  };
  const reply = (id: string, text: string): void => {
    if (!state.state().some((note) => note.id === id)) return;
    const handler = ownReplies.get(id);
    if (handler) handler(text);
    close(id, CLOSED.byPerson);
  };

  const add = (note: ShellNotification): void => {
    state.set((notes) => [note, ...notes.filter((other) => other.id !== note.id)].slice(0, MOST));
    const shown = new Set(state.state().map(({ id }) => id));
    for (const id of own.keys()) if (!shown.has(id)) own.delete(id);
  };
  const notify = (args: readonly unknown[]): number => {
    const [program, replaces, , title, body, names, given, timeout] = args.map(plain);
    const hints = fields(given);
    const old = number(replaces);
    const known =
      old > 0 && !own.has(String(old)) && state.state().some((note) => note.id === String(old));
    if (!known) last += 1;
    const id = known ? old : last;
    // Pairs of a name for the program and a word for the person.
    const words = texts(names);
    const actions = words.flatMap((action, at) =>
      at % 2 === 0 && action !== DEFAULT ? [{ id: action, label: words[at + 1] ?? action }] : [],
    );
    const appName = text(program) || 'Notification';
    const critical = number(hints.urgency) === 2 || hints.resident === true || timeout === 0;
    const note: ShellNotification = {
      id: String(id),
      appId: ownerOf(text(hints['desktop-entry']) || appName),
      appName,
      title: text(title),
      body: plainBody(text(body)),
      time: clock(),
      ...(critical ? { critical: true } : {}),
      ...(actions.length > 0 ? { actions } : {}),
    };
    add(note);
    return id;
  };
  const tell = ({ open, onReply, ...notice }: OwnNotice): void => {
    last += 1;
    const id = String(last);
    own.set(id, open);
    if (onReply) ownReplies.set(id, onReply);
    add({ ...notice, id, time: clock() });
  };

  const unexport = bus.export(PATH, {
    name: NAME,
    methods: {
      Notify: { in: 'susssasa{sv}i', out: 'u', call: (args) => [notify(args)] },
      CloseNotification: {
        in: 'u',
        out: '',
        call: ([id]) => {
          close(String(number(id)), CLOSED.byProgram);
          return [];
        },
      },
      GetCapabilities: { in: '', out: 'as', call: () => [['actions', 'body', 'persistence']] },
      GetServerInformation: {
        in: '',
        out: 'ssss',
        call: () => ['YuzuOS', 'KazumiGX', '0.1', '1.2'],
      },
    },
    signals: { NotificationClosed: 'uu', ActionInvoked: 'us' },
  });
  if (!(await bus.requestName(NAME))) {
    unexport();
    throw new Error('Another program shows the notifications of this session.');
  }
  return {
    stop: unexport,
    tell,
    port: {
      post: tell,
      state: state.state,
      subscribe: state.subscribe,
      open: (id) => act(id, DEFAULT),
      act,
      reply,
      dismiss: (id) => void close(id, CLOSED.byPerson),
    },
  };
}
