/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  createValue,
  isTccService,
  TCC_AUTH_VALUES,
  TCC_CLIENT_TYPES,
  type AppsState,
  type PrivacyState,
} from '@kgx/desktop';
import type { PrivacyApps, PrivacyPorts } from '@kgx/desktop/programs';
import type { IpcService, Plain } from '@kgx/yuzu-host';
import { appIdOf } from '../../programs/names.js';
import { fields, text } from '../bus.js';

const TOPIC = 'yuzu.privacy.v1';
const SHELL = 'shell';
type Report = (message: string) => void;
/** What the list needs to know of the programs. */
type Known = Pick<AppsState, 'installed' | 'running'>;

const plainOf = (value: unknown): Plain => JSON.parse(JSON.stringify(value));

/** Does what Settings asks for. Each part of it is checked. */
export function changePrivacy(
  privacy: PrivacyPorts['privacy'],
  apps: PrivacyApps,
  data: unknown,
): void {
  const { op, service, client, clientType, authValue, indirectObject, appName, on } = fields(data);
  const id = text(client);
  if (op === 'external' && typeof on === 'boolean') privacy.setIndicatorsOnExternalDisplays(on);
  if (op === 'reopen' && id !== '') {
    apps.quit(id);
    apps.launch(id);
  }
  if (typeof service !== 'string' || !isTccService(service) || id === '') return;
  const value = TCC_AUTH_VALUES.find((one) => one === authValue);
  const type = TCC_CLIENT_TYPES.find((one) => one === clientType);
  const target = typeof indirectObject === 'string' ? { indirectObject } : {};
  if (op === 'remove') privacy.removePermission(service, id, target.indirectObject);
  if (op === 'set' && value !== undefined)
    privacy.setPermission({
      service,
      client: id,
      authValue: value,
      authReason: 'user_set',
      ...(type === undefined ? {} : { clientType: type }),
      ...target,
      ...(typeof appName === 'string' ? { appName } : {}),
    });
}

/** Lets Settings, and no other program, see and change what the programs may do. */
export function offerPrivacy(
  ipc: IpcService,
  privacy: PrivacyPorts['privacy'],
  apps: PrivacyApps,
  report: Report,
): () => void {
  const settings = appIdOf('settings');
  let open = false;
  const tell = (): void => {
    if (!open) return;
    const { installed, running } = apps.state();
    const { entries, indicatorsOnExternalDisplays, focusTarget } = privacy.state();
    const known: Known = { installed: installed.map(({ id, name }) => ({ id, name })), running };
    ipc
      .send(
        settings,
        TOPIC,
        plainOf({ apps: known, privacy: { entries, indicatorsOnExternalDisplays, focusTarget } }),
      )
      .then((sent) => {
        open &&= sent;
      })
      .catch((error: unknown) => report(`Privacy: ${String(error)}`));
  };
  const stops = [
    ipc.on(TOPIC, ({ from, data }) => {
      if (from !== settings) return;
      if (data === 'read') {
        open = true;
        tell();
      } else changePrivacy(privacy, apps, data);
    }),
    privacy.subscribe(tell),
    apps.subscribe(tell),
  ];
  return () => stops.forEach((stop) => stop());
}

const isPrivacy = (value: unknown): value is Omit<PrivacyState, 'pendingPrompt'> =>
  Array.isArray(fields(value).entries);
const isKnown = (value: unknown): value is Known => {
  const { installed, running } = fields(value);
  return Array.isArray(installed) && Array.isArray(running);
};

/** The same in Settings. Nothing is there until the shell has answered. */
export function borrowPrivacy(
  ipc: IpcService,
  report: Report,
): { readonly ports: PrivacyPorts; readonly stop: () => void } {
  const state = createValue<PrivacyState>({
    entries: [],
    pendingPrompt: null,
    indicatorsOnExternalDisplays: false,
  });
  const known = createValue<Known>({ installed: [], running: [] });
  const send = (data: unknown): void => {
    ipc
      .send(SHELL, TOPIC, plainOf(data))
      .then((sent) => {
        if (!sent) report('Privacy: the shell does not answer');
      })
      .catch((error: unknown) => report(`Privacy: ${String(error)}`));
  };
  const stop = ipc.on(TOPIC, ({ from, data }) => {
    if (from !== SHELL) return;
    const { apps, privacy } = fields(data);
    if (isKnown(apps)) known.set(() => apps);
    if (isPrivacy(privacy)) state.set(() => ({ ...privacy, pendingPrompt: null }));
  });
  send('read');
  const reopen = (client: string): void => send({ op: 'reopen', client });
  return {
    ports: {
      apps: { ...known, quit: () => undefined, launch: reopen },
      privacy: {
        state: state.state,
        subscribe: state.subscribe,
        setPermission: (input) => send({ op: 'set', ...input }),
        removePermission: (service, client, indirectObject) =>
          send({ op: 'remove', service, client, indirectObject }),
        setIndicatorsOnExternalDisplays: (on) => send({ op: 'external', on }),
      },
    },
    stop,
  };
}
