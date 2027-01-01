/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { DBusConnection, Variant } from '@kgx/platform-desktop';
import { number, plain, Service, text } from '../../bus.js';

const NAME = 'org.freedesktop.Notifications';
const PATH = '/org/freedesktop/Notifications';

export interface Told {
  readonly title: string;
  readonly body: string;
  readonly actions: readonly { readonly id: string; readonly label: string }[];
  /** Keeps the notification banner on screen until the user explicitly dismisses or acts on it. */
  readonly persistent?: boolean;
  /** `default` when the person pressed the notification itself. */
  readonly act: (action: string) => void;
}

/** Tells the person of something in a notification of the desktop, whichever desktop it is. */
export class Teller {
  private line: Promise<Service> | null = null;
  private readonly told = new Map<number, Told['act']>();

  constructor(
    private readonly program: {
      readonly id: string;
      readonly name: string;
      readonly icon?: string;
    },
    private readonly connect: () => Promise<DBusConnection> = () => DBusConnection.session(),
  ) {}

  private async open(): Promise<Service> {
    const bus = await this.connect();
    const service = new Service(bus, NAME);
    const match = { interface: NAME, path: PATH };
    await bus.subscribe({ ...match, member: 'ActionInvoked' }, (body) => {
      const [id, action] = body.map(plain);
      this.told.get(number(id))?.(text(action));
    });
    await bus.subscribe({ ...match, member: 'NotificationClosed' }, ([id]) => {
      // What was pressed is told right before or right after this.
      setTimeout(() => this.told.delete(number(id)), 1000).unref();
    });
    return service;
  }
  async tell({ title, body, actions, persistent, act }: Told): Promise<void> {
    this.line ??= this.open();
    try {
      const service = await this.line;
      const words = ['default', '', ...actions.flatMap(({ id, label }) => [id, label])];
      const letters = body.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
      const hints = new Map<string, Variant>([['desktop-entry', new Variant('s', this.program.id)]]);
      if (persistent) {
        hints.set('urgency', new Variant('y', 2));
        hints.set('resident', new Variant('b', true));
      }
      const { name, icon = 'mail-unread' } = this.program;
      const given = [name, 0, icon, title, letters, words, hints, persistent ? 0 : -1];
      const [id] = await service.call(PATH, `${NAME}.Notify`, 'susssasa{sv}i', given);
      this.told.set(number(id), act);
    } catch (error) {
      // The next one tries again.
      this.line = null;
      throw error;
    }
  }
  async close(): Promise<void> {
    const line = await this.line?.catch(() => null);
    line?.bus.close();
    this.line = null;
  }
}
