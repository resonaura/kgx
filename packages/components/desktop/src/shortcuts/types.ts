/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { SemanticIconName } from '@kgx/ui';

export type ShortcutCategoryId = 'system' | 'mission-control' | 'screenshots' | 'windows' | 'apps';

export type ShortcutTriggerKind = 'keydown' | 'chord';

export interface ShortcutCategoryMeta {
  readonly id: ShortcutCategoryId;
  readonly label: string;
  readonly icon: SemanticIconName;
}

export interface ShortcutDefinition {
  readonly id: string;
  readonly category: ShortcutCategoryId;
  readonly label: string;
  /** Primary canonical normalized accelerator (or space-separated chord sequence). */
  readonly defaultAccelerator: string;
  /** Optional alternate accelerators (e.g. control-layout or browser-safe aliases). */
  readonly alternateAccelerators?: readonly string[];
  readonly trigger?: ShortcutTriggerKind;
  /** Emergency shortcuts (Lock, Force Quit, Stop Recording) bypass passthrough/inhibit mode. */
  readonly emergency?: boolean;
  /** App ID when registered by a bundled or third-party app via `ShortcutCenter`. */
  readonly appId?: string;
  /** Global shortcuts fire anywhere; app shortcuts fire only when `appId` is focused (or `'*'`). */
  readonly scope?: 'global' | 'app';
}

export interface ShortcutOverride {
  readonly enabled?: boolean;
  /** `null` explicitly clears the shortcut; `undefined` inherits the default accelerator. */
  readonly accelerator?: string | null;
}

export interface AppShortcutRule {
  readonly id: string;
  /** Target application ID, or `'*'` for "All Applications". */
  readonly appId: string;
  /** Menu item / action identifier invoked when triggered. */
  readonly menuAction: string;
  readonly accelerator: string;
  readonly enabled: boolean;
}

export interface ShortcutConfig {
  readonly version: 1;
  readonly overrides: Readonly<Record<string, ShortcutOverride>>;
  readonly appShortcuts: readonly AppShortcutRule[];
}

export interface ResolvedShortcut {
  readonly id: string;
  readonly category: ShortcutCategoryId;
  readonly label: string;
  readonly enabled: boolean;
  readonly accelerator: string | null;
  readonly defaultAccelerator: string;
  readonly alternateAccelerators: readonly string[];
  readonly trigger: ShortcutTriggerKind;
  readonly emergency: boolean;
  readonly appId?: string;
  readonly scope: 'global' | 'app';
  readonly custom?: boolean;
  readonly menuAction?: string;
}

export interface ShortcutConflict {
  readonly accelerator: string;
  readonly ids: readonly string[];
  readonly labels: readonly string[];
}

export interface InhibitOptions {
  readonly appId?: string;
  /** When false (e.g. key-recorder pill active), even emergency shortcuts are paused. */
  readonly allowEmergency?: boolean;
}

export interface InhibitToken {
  readonly id: string;
  readonly reason: string;
  readonly appId?: string;
  readonly allowEmergency: boolean;
  release(): void;
}

export interface ShortcutDispatchContext {
  readonly focusedApp?: string;
  readonly nowMs?: number;
}

export interface ShortcutInvocation {
  readonly actionId: string;
  readonly accelerator: string;
  readonly focusedApp?: string;
  readonly appId?: string;
  readonly menuAction?: string;
}

export type ShortcutHandler = (invocation: ShortcutInvocation) => void;

export interface ShortcutRegistrationOptions {
  readonly label?: string;
  readonly category?: ShortcutCategoryId;
  readonly scope?: 'global' | 'app';
  readonly emergency?: boolean;
}

export interface ShortcutCenterApi {
  register(
    appId: string,
    actionId: string,
    defaultAccelerator: string,
    handler: ShortcutHandler,
    options?: ShortcutRegistrationOptions,
  ): () => void;
}

export interface ShortcutSnapshot {
  readonly items: readonly ResolvedShortcut[];
  readonly conflicts: ReadonlyMap<string, ShortcutConflict>;
  readonly appShortcuts: readonly AppShortcutRule[];
  readonly inhibited: boolean;
  readonly activeInhibitors: readonly { readonly id: string; readonly reason: string }[];
  readonly pendingChord: string | null;
}
