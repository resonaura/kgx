/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../core/ports.js';
import { createValue } from '../../core/value.js';
import type {
  PermissionPromptOutcome,
  PermissionPromptRequest,
  PrivacyPort,
  PrivacyState,
  SetPermissionInput,
} from '../ports.js';
import {
  effectiveAuthValue,
  isTccService,
  type PrivacyCategoryId,
  type TccAuthReason,
  type TccAuthValue,
  type TccClientType,
  type TccEntry,
  type TccService,
} from '../types.js';

interface PersistedTccState {
  readonly entries: readonly TccEntry[];
  readonly indicatorsOnExternalDisplays: boolean;
}

/**
 * Zero-trust default policy: NO application (including built-in YuzuOS system apps) receives
 * silent pre-granted permissions. Every app starts at `unknown` and triggers the native
 * Liquid Glass consent modal on first use.
 */
const ZERO_TRUST_SEED: readonly TccEntry[] = [];

function sameEntry(
  entry: TccEntry,
  service: TccService,
  client: string,
  indirectObject: string,
): boolean {
  return (
    entry.service === service && entry.client === client && entry.indirectObject === indirectObject
  );
}

function parseClientType(raw: unknown): TccClientType {
  if (raw === 'flatpak_id' || raw === 'executable_path' || raw === 'wine_prefix') return raw;
  return 'bundle_id';
}

function readPersisted(store: StorePort | undefined, seed: readonly TccEntry[]): PersistedTccState {
  if (!store) return { entries: seed, indicatorsOnExternalDisplays: true };
  try {
    const raw = store.load();
    if (!raw) return { entries: seed, indicatorsOnExternalDisplays: true };
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return { entries: seed, indicatorsOnExternalDisplays: true };
    }
    const obj = parsed as Record<string, unknown>;
    const rawEntries = Array.isArray(obj.entries) ? obj.entries : seed;
    const entries: TccEntry[] = [];
    for (const item of rawEntries) {
      if (typeof item !== 'object' || item === null) continue;
      const rec = item as Record<string, unknown>;
      if (typeof rec.service !== 'string' || !isTccService(rec.service)) continue;
      if (typeof rec.client !== 'string' || rec.client.length === 0) continue;
      const authValue: TccAuthValue =
        rec.authValue === 'denied' || rec.authValue === 'allowed' || rec.authValue === 'limited'
          ? rec.authValue
          : 'unknown';
      const authReason: TccAuthReason =
        rec.authReason === 'user_set' || rec.authReason === 'system_set'
          ? rec.authReason
          : 'user_consent';
      entries.push({
        service: rec.service,
        client: rec.client,
        clientType: parseClientType(rec.clientType),
        authValue,
        authReason,
        indirectObject: typeof rec.indirectObject === 'string' ? rec.indirectObject : '',
        lastModifiedAt: typeof rec.lastModifiedAt === 'number' ? rec.lastModifiedAt : Date.now(),
        expiresAt: typeof rec.expiresAt === 'number' ? rec.expiresAt : null,
        ...(typeof rec.appName === 'string' ? { appName: rec.appName } : {}),
      });
    }
    return {
      entries,
      indicatorsOnExternalDisplays:
        typeof obj.indicatorsOnExternalDisplays === 'boolean'
          ? obj.indicatorsOnExternalDisplays
          : true,
    };
  } catch {
    return { entries: seed, indicatorsOnExternalDisplays: true };
  }
}

export interface BrowserPrivacyOptions {
  readonly store?: StorePort;
  readonly seed?: readonly TccEntry[];
  readonly onRevoke?: (service: TccService, client: string) => void;
  readonly onOpenCategoryInSettings?: (category: PrivacyCategoryId, client?: string) => void;
  readonly authenticate?: (reason: string) => Promise<boolean>;
}

interface QueuedPrompt {
  readonly request: PermissionPromptRequest;
  readonly resolve: (outcome: PermissionPromptOutcome) => void;
}

/**
 * Browser Testbench zero-trust TCC permission provider (`MockTccProvider` / `PrivacyPort`).
 * Starts with zero pre-granted system apps so interactive first-run popups trigger for every app.
 */
export function createMockTccProvider(options: BrowserPrivacyOptions = {}): PrivacyPort {
  const {
    store,
    seed = ZERO_TRUST_SEED,
    onRevoke,
    onOpenCategoryInSettings,
    authenticate,
  } = options;
  const initial = readPersisted(store, seed);
  const state = createValue<PrivacyState>({
    entries: initial.entries,
    pendingPrompt: null,
    indicatorsOnExternalDisplays: initial.indicatorsOnExternalDisplays,
  });

  const queue: QueuedPrompt[] = [];
  let promptSeq = 0;

  const persist = (): void => {
    if (!store) return;
    const current = state.state();
    store.save(
      JSON.stringify({
        entries: current.entries,
        indicatorsOnExternalDisplays: current.indicatorsOnExternalDisplays,
      }),
    );
  };

  const pumpQueue = (): void => {
    const next = queue[0]?.request ?? null;
    if (state.state().pendingPrompt?.id !== next?.id) {
      state.set((prev) => ({ ...prev, pendingPrompt: next }));
    }
  };

  const upsert = (input: SetPermissionInput): void => {
    const indirect = input.indirectObject ?? '';
    const now = Date.now();
    state.set((prev) => {
      const existing = prev.entries.find((e) =>
        sameEntry(e, input.service, input.client, indirect),
      );
      const nextEntry: TccEntry = {
        service: input.service,
        client: input.client,
        clientType: input.clientType ?? existing?.clientType ?? 'bundle_id',
        authValue: input.authValue,
        authReason: input.authReason ?? 'user_set',
        indirectObject: indirect,
        lastModifiedAt: now,
        expiresAt: input.expiresAt !== undefined ? input.expiresAt : (existing?.expiresAt ?? null),
        ...((input.appName ?? existing?.appName)
          ? { appName: input.appName ?? existing?.appName }
          : {}),
      };
      const entries = existing
        ? prev.entries.map((e) =>
            sameEntry(e, input.service, input.client, indirect) ? nextEntry : e,
          )
        : [...prev.entries, nextEntry];
      return { ...prev, entries };
    });
    persist();
    if (input.authValue === 'denied' || input.authValue === 'unknown') {
      onRevoke?.(input.service, input.client);
    }
  };

  const check = (service: TccService, client: string, indirectObject = ''): TccAuthValue => {
    const entry = state.state().entries.find((e) => sameEntry(e, service, client, indirectObject));
    return effectiveAuthValue(entry);
  };

  const openCategoryInSettings = (category: PrivacyCategoryId, client?: string): void => {
    state.set((prev) => ({
      ...prev,
      focusTarget: { category, ...(client ? { client } : {}), at: Date.now() },
    }));
    onOpenCategoryInSettings?.(category, client);
  };

  const request = (req: Omit<PermissionPromptRequest, 'id'>): Promise<PermissionPromptOutcome> => {
    const existing = check(req.service, req.client, req.indirectObject ?? '');
    if (existing !== 'unknown') {
      return Promise.resolve({ authValue: existing });
    }
    promptSeq += 1;
    const full: PermissionPromptRequest = { ...req, id: `tcc-prompt-${promptSeq}` };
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
    upsert({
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

  const removePermission = (service: TccService, client: string, indirectObject = ''): void => {
    state.set((prev) => ({
      ...prev,
      entries: prev.entries.filter((e) => !sameEntry(e, service, client, indirectObject)),
    }));
    persist();
    onRevoke?.(service, client);
  };

  const reset = (service: TccService | 'all', client?: string): void => {
    const before = state.state().entries;
    const removed = before.filter(
      (e) =>
        (service === 'all' || e.service === service) &&
        (client === undefined || e.client === client),
    );
    state.set((prev) => ({
      ...prev,
      entries: prev.entries.filter((e) => !removed.includes(e)),
    }));
    persist();
    for (const entry of removed) onRevoke?.(entry.service, entry.client);
  };

  const setIndicatorsOnExternalDisplays = (enabled: boolean): void => {
    state.set((prev) => ({ ...prev, indicatorsOnExternalDisplays: enabled }));
    persist();
  };

  return {
    state: state.state,
    subscribe: state.subscribe,
    check,
    request,
    respond,
    setPermission: upsert,
    removePermission,
    reset,
    setIndicatorsOnExternalDisplays,
    openCategoryInSettings,
    ...(authenticate ? { authenticate } : {}),
  };
}

/** Alias retained for existing browser testbench & unit-test callers. */
export const createBrowserPrivacyPort = createMockTccProvider;
