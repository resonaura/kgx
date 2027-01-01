/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  createValue,
  evaluateFocusFilter,
  INITIAL_CONTINUITY_STATE,
  INITIAL_FOCUS_STATE,
  type ContinuityPort,
  type ContinuityState,
  type FocusConfigPatch,
  type FocusModeId,
  type FocusPort,
  type FocusState,
} from '@kgx/desktop';
import type { IpcService, Plain } from '@kgx/yuzu-host';
import { appIdOf } from '../../programs/names.js';
import { fields, text } from '../bus.js';

const TOPIC = 'yuzu.continuity.v1';
const SHELL = 'shell';
type Report = (message: string) => void;
const plainOf = (value: unknown): Plain => JSON.parse(JSON.stringify(value));

/** Shares live `FocusPort` and `ContinuityPort` from the shell process to Settings and apps. */
export function offerContinuity(
  ipc: IpcService,
  focus: FocusPort,
  continuity: ContinuityPort,
  report: Report,
): () => void {
  const subscribers = new Set<string>();
  const allowed = new Set([appIdOf('settings'), appIdOf('messages'), appIdOf('locator')]);

  const pushTo = (target: string): void => {
    ipc
      .send(target, TOPIC, plainOf({ focus: focus.state(), continuity: continuity.state() }))
      .then((sent) => {
        if (!sent) subscribers.delete(target);
      })
      .catch((err: unknown) => report(`Continuity IPC: ${String(err)}`));
  };
  const pushAll = (): void => {
    for (const target of subscribers) pushTo(target);
  };

  const stops = [
    ipc.on(TOPIC, ({ from, data }) => {
      if (!allowed.has(from)) return;
      if (data === 'read') {
        subscribers.add(from);
        pushTo(from);
        return;
      }
      const msg = fields(data);
      const op = text(msg.op);
      if (op === 'focus.set' && typeof msg.mode === 'string') {
        focus.setMode(
          msg.mode as FocusModeId,
          typeof msg.active === 'boolean' ? msg.active : undefined,
        );
      } else if (op === 'focus.configure' && typeof msg.patch === 'object' && msg.patch !== null) {
        focus.configure(msg.patch as FocusConfigPatch);
      } else if (op === 'clipboard.enabled' && typeof msg.enabled === 'boolean') {
        continuity.setClipboardEnabled(msg.enabled);
      } else if (op === 'identity.import_rapport' && typeof msg.rapportJson === 'string') {
        void continuity
          .importRapport(
            msg.rapportJson,
            typeof msg.certificatePem === 'string' ? msg.certificatePem : undefined,
            typeof msg.keyPem === 'string' ? msg.keyPem : undefined,
          )
          .catch((err) => report(`Continuity importRapport: ${String(err)}`));
      } else if (op === 'identity.import_hardware' && typeof msg.code === 'string') {
        void continuity
          .importHardwareValidation(msg.code)
          .catch((err) => report(`Continuity importHardware: ${String(err)}`));
      } else if (
        op === 'identity.import_offline_key' &&
        typeof msg.entry === 'object' &&
        msg.entry !== null
      ) {
        void continuity
          .importOfflineKey(msg.entry as Parameters<ContinuityPort['importOfflineKey']>[0])
          .catch((err) => report(`Continuity importOfflineKey: ${String(err)}`));
      } else if (op === 'refresh') {
        void continuity.refresh().catch((err) => report(`Continuity refresh: ${String(err)}`));
      }
    }),
    focus.subscribe(pushAll),
    continuity.subscribe(pushAll),
  ];
  return () => stops.forEach((s) => s());
}

/** Borrows live `FocusPort` and `ContinuityPort` inside Settings / Messages / Locator processes. */
export function borrowContinuity(
  ipc: IpcService,
  report: Report,
  appleAuth?: ContinuityPort['appleAuth'],
): {
  readonly focus: FocusPort;
  readonly continuity: ContinuityPort;
  readonly stop: () => void;
} {
  const focusVal = createValue<FocusState>(INITIAL_FOCUS_STATE);
  const contVal = createValue<ContinuityState>(INITIAL_CONTINUITY_STATE);
  const send = (payload: unknown): void => {
    ipc
      .send(SHELL, TOPIC, plainOf(payload))
      .catch((err: unknown) => report(`Continuity IPC: ${String(err)}`));
  };

  const stop = ipc.on(TOPIC, ({ from, data }) => {
    if (from !== SHELL) return;
    const msg = fields(data);
    if (typeof msg.focus === 'object' && msg.focus !== null) {
      focusVal.set(() => msg.focus as FocusState);
    }
    if (typeof msg.continuity === 'object' && msg.continuity !== null) {
      contVal.set(() => msg.continuity as ContinuityState);
    }
  });
  send('read');

  return {
    focus: {
      state: focusVal.state,
      subscribe: focusVal.subscribe,
      setMode: (mode, active) => send({ op: 'focus.set', mode, active }),
      configure: (patch) => send({ op: 'focus.configure', patch }),
      shouldAllowNotification: (appId, sender, critical) =>
        evaluateFocusFilter(focusVal.state(), appId, sender, critical),
    },
    continuity: {
      state: contVal.state,
      subscribe: contVal.subscribe,
      ...(appleAuth ? { appleAuth } : {}),
      setClipboardEnabled: (enabled) => send({ op: 'clipboard.enabled', enabled }),
      importRapport: async (rapportJson, certificatePem, keyPem) => {
        send({ op: 'identity.import_rapport', rapportJson, certificatePem, keyPem });
      },
      importHardwareValidation: async (code) => {
        send({ op: 'identity.import_hardware', code });
      },
      importOfflineKey: async (entry) => {
        send({ op: 'identity.import_offline_key', entry });
      },
      refresh: async () => send({ op: 'refresh' }),
    },
    stop,
  };
}
