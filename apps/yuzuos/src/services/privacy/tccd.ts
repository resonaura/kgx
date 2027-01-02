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
import type { UnixRpcClient } from '../continuity/ipc.js';
import { text } from '../bus.js';
import { applyFlatpakTccOverride } from './flatpak-override.js';
import { TCC_BUS_NAME, TCC_INTERFACE, TCC_OBJECT_PATH } from './names.js';
import { openTccDatabase, type TccDatabase, type TccDatabaseOptions } from './tcc-db.js';
import {
  createWirePlumberAccessController,
  type WirePlumberAccessController,
  type WirePlumberAccessOptions,
} from './wireplumber.js';

export { TCC_BUS_NAME, TCC_INTERFACE, TCC_OBJECT_PATH };

const PREF_EXTERNAL_INDICATORS = 'indicators_on_external_displays';

export interface TccDaemonOptions extends TccDatabaseOptions {
  readonly bus?: DBusConnection;
  /** Optional live connection to the native Rust `yuzu-tccd` daemon over `tccd.sock`. */
  readonly daemonRpc?: UnixRpcClient;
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
    void applyFlatpakTccOverride(
      input.service,
      input.client,
      input.clientType,
      input.authValue,
      report,
    );
    if (options.daemonRpc?.available()) {
      void options.daemonRpc.call('tcc.set', { ...input }).catch(() => undefined);
    }
    if (input.authValue === 'denied' || input.authValue === 'unknown') {
      handleRevoke(input.service, input.client);
    }
  };

  const removePermission = (service: TccService, client: string, indirectObject = ''): void => {
    db.remove(service, client, indirectObject);
    refresh();
    if (options.daemonRpc?.available()) {
      void options.daemonRpc
        .call('tcc.remove', { service, client, indirectObject })
        .catch(() => undefined);
    }
    handleRevoke(service, client);
  };

  const reset = (service: TccService | 'all', client?: string): void => {
    const removed = db.reset(service, client);
    refresh();
    if (options.daemonRpc?.available()) {
      void options.daemonRpc
        .call('tcc.reset', { service, ...(client ? { client } : {}) })
        .catch(() => undefined);
    }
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

  const daemonPromptIds = new Set<string>();
  const respond = (promptId: string, outcome: PermissionPromptOutcome): void => {
    const idx = queue.findIndex((item) => item.request.id === promptId);
    if (idx < 0) return;
    const [removed] = queue.splice(idx, 1);
    if (!removed) return;
    const { request: req, resolve } = removed;
    const isRemote = daemonPromptIds.delete(promptId);
    setPermission({
      service: req.service,
      client: req.client,
      clientType: req.clientType,
      authValue: outcome.authValue,
      authReason: 'user_consent',
      indirectObject: req.indirectObject ?? '',
      appName: req.appName,
    });
    if (isRemote && options.daemonRpc) {
      void options.daemonRpc
        .call('tcc.respond', {
          promptId,
          authValue: outcome.authValue,
          openSettings: outcome.openSettings ?? false,
        })
        .catch(() => undefined);
    }
    pumpQueue();
    resolve(outcome);
  };

  // Subscribe to native Rust `yuzu-tccd` first-use prompt requests (e.g. from yuzu-stored or yuzu-compatd).
  const unsubDaemon = options.daemonRpc?.subscribe((ev) => {
    if (ev.event === 'tcc.prompt' && typeof ev.prompt === 'object' && ev.prompt !== null) {
      const p = ev.prompt as Record<string, unknown>;
      const id = typeof p.id === 'string' ? p.id : '';
      const svc = typeof p.service === 'string' && isTccService(p.service) ? p.service : null;
      const client = typeof p.client === 'string' ? p.client : '';
      if (!id || !svc || !client || queue.some((q) => q.request.id === id)) return;
      const rawCt = typeof p.clientType === 'string' ? p.clientType : 'bundle_id';
      const clientType: TccClientType =
        rawCt === 'flatpak_id' || rawCt === 'executable_path' || rawCt === 'wine_prefix'
          ? rawCt
          : 'bundle_id';
      daemonPromptIds.add(id);
      queue.push({
        request: {
          id,
          service: svc,
          client,
          clientType,
          appName: typeof p.appName === 'string' ? p.appName : client,
          ...(typeof p.usageDescription === 'string'
            ? { usageDescription: p.usageDescription }
            : {}),
          ...(typeof p.indirectObject === 'string' ? { indirectObject: p.indirectObject } : {}),
          ...(typeof p.targetAppName === 'string' ? { targetAppName: p.targetAppName } : {}),
        },
        resolve: () => undefined,
      });
      pumpQueue();
    } else if (ev.event === 'tcc.changed') {
      refresh();
    }
  });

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
      unsubDaemon?.();
      unexport?.();
      db.close();
    },
  };
}
