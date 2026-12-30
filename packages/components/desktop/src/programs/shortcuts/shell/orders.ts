/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DesktopShell } from '../../../core/shell.js';
import { appOfShortcut } from './apps.js';
import type { Switch } from '../host.js';

export const ARRANGEMENTS = [
  'fill',
  'left',
  'right',
  'top',
  'bottom',
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
  'center',
  'zoom',
  'back',
  'minimize',
  'full-screen',
] as const;
export type Arrangement = (typeof ARRANGEMENTS)[number];

/** What a shortcut asks of the shell. */
export type Order =
  | { readonly do: 'dark' | 'focus'; readonly to: Switch }
  | { readonly do: 'volume' | 'brightness'; readonly to: number }
  | { readonly do: 'mute' | 'voiceover'; readonly to: Switch }
  /** VoiceOver says it, and shows it in its panel. */
  | { readonly do: 'announce'; readonly text: string }
  | { readonly do: 'lock' }
  | { readonly do: 'screenshot' }
  | { readonly do: 'open'; readonly app: string; readonly what: readonly string[] }
  | { readonly do: 'quit'; readonly app: string }
  | { readonly do: 'arrange'; readonly as: Arrangement }
  | { readonly do: 'sound'; readonly output: string }
  | { readonly do: 'device'; readonly device: string; readonly on: boolean }
  | { readonly do: 'notify'; readonly title: string; readonly body: string }
  /** Puts the shortcut into the dock, or takes it out. */
  | { readonly do: 'dock'; readonly shortcut: string; readonly on: boolean }
  | { readonly do: 'battery' };

export type OrderProblem = 'missing' | 'unable' | 'refused';
/** The order was understood, and could not be carried out. */
export class OrderError extends Error {
  constructor(
    readonly problem: OrderProblem,
    /** The program, the device or the like that is not there. */
    readonly about = '',
  ) {
    super(problem);
    this.name = 'OrderError';
  }
}

const turned = (to: Switch, now: boolean): boolean => (to === 'toggle' ? !now : to === 'on');
/** Programs are named by their last word, whatever this system calls them in full. */
const appNamed = (shell: DesktopShell, wanted: string): string | undefined => {
  const { installed } = shell.ports.apps.state();
  const found =
    installed.find(({ id }) => id === wanted) ??
    installed.find(({ id }) => id.endsWith(`.${wanted}`));
  return found?.id;
};

/** Carries out an order, and says what came of it. */
export async function obey(shell: DesktopShell, order: Order): Promise<string> {
  const { ports } = shell;
  const self = ports.shortcuts?.app ?? 'shortcuts';
  switch (order.do) {
    case 'dark':
      shell.wish({ dark: turned(order.to, shell.state().wishes.dark) });
      return '';
    case 'focus':
      shell.wish({ quiet: turned(order.to, shell.state().wishes.quiet) });
      return '';
    case 'volume':
      shell.setVolume(order.to);
      return '';
    case 'mute':
      ports.sound.mute(turned(order.to, ports.sound.state().muted));
      return '';
    case 'brightness':
      if (ports.display.state().brightness === undefined) throw new OrderError('unable');
      ports.display.setBrightness(Math.max(0, Math.min(100, order.to)));
      return '';
    case 'voiceover':
    case 'announce': {
      const reader = ports.voiceover?.store;
      if (!reader) throw new OrderError('unable');
      const { on, controlled } = reader.state();
      // The person decides in the program for VoiceOver whether shortcuts may do this.
      if (!controlled) throw new OrderError('refused');
      if (order.do !== 'announce') reader.change({ on: turned(order.to, on) });
      else if (!reader.announce(order.text)) throw new OrderError('unable');
      return '';
    }
    case 'lock':
      shell.command('lock');
      return '';
    case 'screenshot': {
      const made = await shell.capture.captureEntireScreen();
      const reason = shell.capture.state().lastError;
      if (!made) throw reason ? new Error(reason) : new OrderError('unable');
      return JSON.stringify({ name: made.filename, data: made.dataUrl });
    }
    case 'open': {
      const app = appNamed(shell, order.app);
      if (app === undefined) throw new OrderError('missing', order.app);
      if (order.what.length > 0) shell.openWith(app, order.what);
      else shell.open(app);
      return '';
    }
    case 'quit':
      ports.apps.quit(appNamed(shell, order.app) ?? order.app);
      return '';
    case 'arrange': {
      const { desktop } = shell.state();
      // The window that the person works with, and not that of the shortcuts.
      const own = desktop.focused === null ? undefined : desktop.windows[desktop.focused]?.app;
      if (own === self || own === undefined) {
        const next = desktop.apps.find(
          (app) => app !== self && Object.values(desktop.windows).some((one) => one.app === app),
        );
        if (next === undefined) throw new OrderError('unable');
        shell.open(next);
      }
      shell.command(order.as);
      return '';
    }
    case 'sound': {
      const { outputs } = ports.sound.state();
      const found = outputs.find(({ id, name }) => id === order.output || name === order.output);
      if (!found) throw new OrderError('missing', order.output);
      ports.sound.select(found.id);
      return '';
    }
    case 'device': {
      const { devices } = ports.bluetooth.state();
      const found = devices.find(({ id, name }) => id === order.device || name === order.device);
      if (!found) throw new OrderError('missing', order.device);
      ports.bluetooth.connect(found.id, order.on);
      return '';
    }
    case 'notify':
      ports.notifications.post?.({
        appId: self,
        appName: 'Shortcuts',
        title: order.title,
        body: order.body,
        open: () => shell.open(self),
      });
      return '';
    case 'dock': {
      const app = appOfShortcut(order.shortcut);
      const { dock } = shell.state().wishes;
      const others = dock.apps.filter((one) => one !== app);
      shell.wish({ dock: { ...dock, apps: order.on ? [...others, app] : others } });
      return '';
    }
    case 'battery': {
      const { available, level } = ports.battery.state();
      if (!available) throw new OrderError('unable');
      return String(level);
    }
    default:
      throw new OrderError('unable');
  }
}

const text = (value: unknown): value is string => typeof value === 'string';
const amount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const SWITCHES: readonly unknown[] = ['on', 'off', 'toggle'] satisfies readonly Switch[];
const isSwitch = (value: unknown): value is Switch => SWITCHES.includes(value);

/** Takes an order that came from another process; null where it is none. */
export function readOrder(value: unknown): Order | null {
  if (typeof value !== 'object' || value === null) return null;
  const {
    do: what,
    to,
    app,
    what: links,
    as,
    output,
    device,
    shortcut,
    on,
    title,
    body,
    text: words,
  } = Object.fromEntries(Object.entries(value));
  switch (what) {
    case 'dark':
    case 'focus':
    case 'mute':
    case 'voiceover':
      return isSwitch(to) ? { do: what, to } : null;
    case 'volume':
    case 'brightness':
      return amount(to) ? { do: what, to } : null;
    case 'lock':
    case 'screenshot':
    case 'battery':
      return { do: what };
    case 'open':
      return text(app) && Array.isArray(links) && links.every(text)
        ? { do: what, app, what: links }
        : null;
    case 'quit':
      return text(app) ? { do: what, app } : null;
    case 'arrange': {
      const found = ARRANGEMENTS.find((one) => one === as);
      return found ? { do: what, as: found } : null;
    }
    case 'sound':
      return text(output) ? { do: what, output } : null;
    case 'announce':
      return text(words) ? { do: what, text: words } : null;
    case 'dock':
      return text(shortcut) && typeof on === 'boolean' ? { do: what, shortcut, on } : null;
    case 'device':
      return text(device) && typeof on === 'boolean' ? { do: what, device, on } : null;
    case 'notify':
      return text(title) && text(body) ? { do: what, title, body } : null;
    default:
      return null;
  }
}
