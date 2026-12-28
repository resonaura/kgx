/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  createValue,
  isTccService,
  type PermissionPromptOutcome,
  type PermissionPromptRequest,
  type PrivacyCategoryId,
  type PrivacyPort,
  type PrivacyState,
  type SetPermissionInput,
  type TccAuthReason,
  type TccAuthValue,
  type TccClientType,
  type TccService,
} from '@kgx/desktop';
import { Variant, type DBusConnection } from '@kgx/platform-desktop';
import { text } from '../bus.js';
import { openTccDatabase, type TccDatabase, type TccDatabaseOptions } from './tcc-db.js';
import {
  createWirePlumberAccessController,
  type WirePlumberAccessController,
  type WirePlumberAccessOptions,
} from './wireplumber.js';

export const TCC_BUS_NAME = 'org.yuzuos.Tcc1';
export const TCC_OBJECT_PATH = '/org/yuzuos/Tcc1';
export const TCC_INTERFACE = 'org.yuzuos.Tcc1';

const PREF_EXTERNAL_INDICATORS = 'indicators_on_external_displays';

export interface TccDaemonOptions extends TccDatabaseOptions {
  readonly bus?: DBusConnection;
  readonly wireplumber?: WirePlumberAccessOptions;
  readonly onRevoke?: (service: TccService, client: string) => void;
  readonly onOpenCategoryInSettings?: (category: PrivacyCategoryId, client?: string) => void;
  readonly authenticate?: (reason: string) => Promise<boolean>;
  readonly report?: (message: string) => void;
}

export interface TccDaemon {
  readonly port: PrivacyPort;
  readonly db: TccDatabase;
  readonly wireplumber: WirePlumberAccessController;
  readonly stop: () => void;
}

interface QueuedPrompt {
  readonly request: PermissionPromptRequest;
  readonly resolve: (outcome: PermissionPromptOutcome) => void;
}

/**
 * Starts the centralized Linux permission daemon (`yuzu-tccd`), backed by SQLite `tcc.db`,
 * WirePlumber access control, D-Bus `org.yuzuos.Tcc1`, and the shell's `PrivacyPort`.
 */
export async function openTccDaemon(options: TccDaemonOptions = {}): Promise<TccDaemon> {
  const report = options.report ?? (() => undefined);
  const db = openTccDatabase(options);
  const wireplumber = createWirePlumberAccessController({
    ...options.wireplumber,
    report,
  });

  const state = createValue<PrivacyState>({
    entries: db.list(),
    pendingPrompt: null,
    indicatorsOnExternalDisplays: db.getBooleanPref(PREF_EXTERNAL_INDICATORS, true),
  });

  wireplumber.syncPolicy(state.state().entries);

  const queue: QueuedPrompt[] = [];
  let promptSeq = 0;

  const refresh = (): void => {
    const entries = db.list();
    wireplumber.syncPolicy(entries);
    state.set((prev) => ({
      ...prev,
      entries,
      indicatorsOnExternalDisplays: db.getBooleanPref(PREF_EXTERNAL_INDICATORS, true),
    }));
  };

  const pumpQueue = (): void => {
    const next = queue[0]?.request ?? null;
    if (state.state().pendingPrompt?.id !== next?.id) {
      state.set((prev) => ({ ...prev, pendingPrompt: next }));
    }
  };

  const handleRevoke = (service: TccService, client: string): void => {
    options.onRevoke?.(service, client);
    void wireplumber.revokeActiveStreams(client, service).catch((err) => {
      report(`TCC revoke stream cutoff failed: ${String(err)}`);
    });
  };

  const check = (service: TccService, client: string, indirectObject = ''): TccAuthValue =>
    db.check(service, client, indirectObject);

  const setPermission = (input: SetPermissionInput): void => {
    db.upsert(input);
    refresh();
    if (input.authValue === 'denied' || input.authValue === 'unknown') {
      handleRevoke(input.service, input.client);
    }
  };

  const removePermission = (service: TccService, client: string, indirectObject = ''): void => {
    db.remove(service, client, indirectObject);
    refresh();
    handleRevoke(service, client);
  };

  const reset = (service: TccService | 'all', client?: string): void => {
    const removed = db.reset(service, client);
    refresh();
    for (const entry of removed) handleRevoke(entry.service, entry.client);
  };

  const request = (req: Omit<PermissionPromptRequest, 'id'>): Promise<PermissionPromptOutcome> => {
    const current = check(req.service, req.client, req.indirectObject ?? '');
    if (current !== 'unknown') return Promise.resolve({ authValue: current });
    promptSeq += 1;
    const full: PermissionPromptRequest = { ...req, id: `tccd-prompt-${promptSeq}` };
    return new Promise<PermissionPromptOutcome>((resolve) => {
      queue.push({ request: full, resolve });
      pumpQueue();
    });
  };

  const respond = (promptId: string, outcome: PermissionPromptOutcome): void => {
    const idx = queue.findIndex((item) => item.request.id === promptId);
    if (idx < 0) return;
    const [removed] = queue.splice(idx, 1);
    if (!removed) return;
    const { request: req, resolve } = removed;
    setPermission({
      service: req.service,
      client: req.client,
      clientType: req.clientType,
      authValue: outcome.authValue,
      authReason: 'user_consent',
      indirectObject: req.indirectObject ?? '',
      appName: req.appName,
    });
    pumpQueue();
    resolve(outcome);
  };

  const setIndicatorsOnExternalDisplays = (enabled: boolean): void => {
    db.setBooleanPref(PREF_EXTERNAL_INDICATORS, enabled);
    state.set((prev) => ({ ...prev, indicatorsOnExternalDisplays: enabled }));
  };

  const openCategoryInSettings = (category: PrivacyCategoryId, client?: string): void => {
    state.set((prev) => ({
      ...prev,
      focusTarget: { category, ...(client ? { client } : {}), at: Date.now() },
    }));
    options.onOpenCategoryInSettings?.(category, client);
  };

  let unexport: (() => void) | null = null;
  if (options.bus) {
    unexport = options.bus.export(TCC_OBJECT_PATH, {
      name: TCC_INTERFACE,
      methods: {
        Check: {
          in: 'sss',
          out: 's',
          call: ([rawService, rawClient, rawIndirect]) => {
            const service = text(rawService);
            if (!isTccService(service)) return ['unknown'];
            return [check(service, text(rawClient), text(rawIndirect))];
          },
        },
        Request: {
          in: 'ssssss',
          out: 's',
          call: async ([
            rawService,
            rawClient,
            rawClientType,
            rawAppName,
            rawUsage,
            rawIndirect,
          ]) => {
            const service = text(rawService);
            if (!isTccService(service)) return ['denied'];
            const ct = text(rawClientType);
            const clientType: TccClientType =
              ct === 'flatpak_id' || ct === 'executable_path' ? ct : 'bundle_id';
            const usage = text(rawUsage);
            const outcome = await request({
              service,
              client: text(rawClient),
              clientType,
              appName: text(rawAppName) || text(rawClient),
              ...(usage ? { usageDescription: usage } : {}),
              indirectObject: text(rawIndirect),
            });
            return [outcome.authValue];
          },
        },
        SetPermission: {
          in: 'ssssssx',
          out: 'b',
          call: ([
            rawService,
            rawClient,
            rawClientType,
            rawAuth,
            rawReason,
            rawIndirect,
            rawExp,
          ]) => {
            const service = text(rawService);
            if (!isTccService(service)) return [false];
            const ct = text(rawClientType);
            const clientType: TccClientType =
              ct === 'flatpak_id' || ct === 'executable_path' ? ct : 'bundle_id';
            const av = text(rawAuth);
            const authValue: TccAuthValue =
              av === 'allowed' || av === 'denied' || av === 'limited' ? av : 'unknown';
            const ar = text(rawReason);
            const authReason: TccAuthReason =
              ar === 'user_consent' || ar === 'system_set' ? ar : 'user_set';
            const expNum = Number(rawExp ?? 0);
            setPermission({
              service,
              client: text(rawClient),
              clientType,
              authValue,
              authReason,
              indirectObject: text(rawIndirect),
              expiresAt: expNum > 0 ? expNum : null,
            });
            return [true];
          },
        },
        Reset: {
          in: 'ss',
          out: 'u',
          call: ([rawService, rawClient]) => {
            const svc = text(rawService);
            const client = text(rawClient) || undefined;
            if (svc === 'all' || svc === '') {
              const before = db.list().length;
              reset('all', client);
              return [Math.max(0, before - db.list().length)];
            }
            if (!isTccService(svc)) return [0];
            const before = db.list(svc).length;
            reset(svc, client);
            return [Math.max(0, before - db.list(svc).length)];
          },
        },
        List: {
          in: 's',
          out: 'aa{sv}',
          call: ([rawService]) => {
            const svc = text(rawService);
            const entries = svc && isTccService(svc) ? db.list(svc) : db.list();
            return [
              entries.map(
                (entry) =>
                  new Map<string, Variant>([
                    ['service', new Variant('s', entry.service)],
                    ['client', new Variant('s', entry.client)],
                    ['client_type', new Variant('s', entry.clientType)],
                    ['auth_value', new Variant('s', entry.authValue)],
                    ['auth_reason', new Variant('s', entry.authReason)],
                    ['indirect_object', new Variant('s', entry.indirectObject)],
                    ['last_modified_at', new Variant('x', BigInt(entry.lastModifiedAt))],
                    ['expires_at', new Variant('x', BigInt(entry.expiresAt ?? 0))],
                  ]),
              ),
            ];
          },
        },
      },
    });
    const owned = await options.bus.requestName(TCC_BUS_NAME).catch(() => false);
    if (!owned) {
      report(`Could not claim ${TCC_BUS_NAME} on D-Bus; continuing in-process.`);
    }
  }

  return {
    db,
    wireplumber,
    port: {
      state: state.state,
      subscribe: state.subscribe,
      check,
      request,
      respond,
      setPermission,
      removePermission,
      reset,
      setIndicatorsOnExternalDisplays,
      openCategoryInSettings,
      ...(options.authenticate ? { authenticate: options.authenticate } : {}),
    },
    stop: () => {
      unexport?.();
      db.close();
    },
  };
}
