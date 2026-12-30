/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it, vi } from 'vitest';
import { createValue, type PrivacyState } from '@kgx/desktop';
import type { PrivacyPorts } from '@kgx/desktop/programs';
import type { IpcMessage, IpcService, Plain } from '@kgx/yuzu-host';
import { appIdOf } from '../../src/programs/names.js';
import { borrowPrivacy, changePrivacy, offerPrivacy } from '../../src/services/privacy/shared.js';

const SUPPORTED = { supported: true } as const;
const SETTINGS = appIdOf('settings');

/** Programs that hear one another, each under its own name. */
function wire() {
  const heard = new Map<string, (message: IpcMessage) => void>();
  return (own: string): IpcService => ({
    support: SUPPORTED,
    send: async (to: string, topic: string, data: Plain) => {
      const listener = heard.get(to);
      listener?.({ from: own, topic, data });
      return listener !== undefined;
    },
    on: (_topic, listener) => {
      heard.set(own, listener);
      return () => heard.delete(own);
    },
  });
}

function shell() {
  const state = createValue<PrivacyState>({
    entries: [
      {
        service: 'camera',
        client: 'org.example.Meet',
        clientType: 'bundle_id',
        authValue: 'allowed',
        authReason: 'user_consent',
        indirectObject: '',
        lastModifiedAt: 1,
        expiresAt: null,
        appName: 'Meet',
      },
    ],
    pendingPrompt: null,
    indicatorsOnExternalDisplays: false,
  });
  const privacy: PrivacyPorts['privacy'] = {
    state: state.state,
    subscribe: state.subscribe,
    setPermission: vi.fn(),
    removePermission: vi.fn(),
    setIndicatorsOnExternalDisplays: vi.fn(),
  };
  const apps = {
    ...createValue({
      installed: [{ id: 'org.example.Meet', name: 'Meet', categories: ['Network'] }],
      running: ['org.example.Meet'],
    }),
    quit: vi.fn(),
    launch: vi.fn(),
  };
  return { state, privacy, apps };
}
const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

it('lends the permissions to Settings, and takes its changes', async () => {
  const at = wire();
  const { state, privacy, apps } = shell();
  const stop = offerPrivacy(at('shell'), privacy, apps, vi.fn());
  const { ports } = borrowPrivacy(at(SETTINGS), vi.fn());
  await settled();
  expect(ports.privacy.state().entries.map(({ client }) => client)).toEqual(['org.example.Meet']);
  expect(ports.apps.state()).toEqual({
    installed: [{ id: 'org.example.Meet', name: 'Meet' }],
    running: ['org.example.Meet'],
  });
  ports.privacy.setPermission({
    service: 'camera',
    client: 'org.example.Meet',
    authValue: 'denied',
  });
  ports.privacy.removePermission('camera', 'org.example.Meet');
  ports.apps.launch('org.example.Meet');
  await settled();
  expect(privacy.setPermission).toHaveBeenCalledWith(
    expect.objectContaining({ service: 'camera', authValue: 'denied', authReason: 'user_set' }),
  );
  expect(privacy.removePermission).toHaveBeenCalledWith('camera', 'org.example.Meet', undefined);
  expect(apps.quit).toHaveBeenCalledBefore(apps.launch);
  state.set((now) => ({ ...now, entries: [] }));
  await settled();
  expect(ports.privacy.state().entries).toEqual([]);
  stop();
});

it('hears no other program, and nothing that makes no sense', async () => {
  const at = wire();
  const { privacy, apps } = shell();
  offerPrivacy(at('shell'), privacy, apps, vi.fn());
  const { ports } = borrowPrivacy(at('org.example.Meet'), vi.fn());
  ports.privacy.setPermission({
    service: 'camera',
    client: 'org.example.Meet',
    authValue: 'allowed',
  });
  await settled();
  expect(ports.privacy.state().entries).toEqual([]);
  const set = { op: 'set', client: 'a' };
  changePrivacy(privacy, apps, { ...set, service: 'everything', authValue: 'allowed' });
  changePrivacy(privacy, apps, { ...set, service: 'camera', authValue: 'yes' });
  changePrivacy(privacy, apps, null);
  expect(privacy.setPermission).not.toHaveBeenCalled();
});
