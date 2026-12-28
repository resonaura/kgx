/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { Variant, type DBusConnection } from '@kgx/platform-desktop';
import type { BarMenu } from '@kgx/shell';
import type { MenuEntry } from '@kgx/ui';
import { keysOf } from '../../apps/menus.js';
import { fields, number, plain, text, type Properties } from '../bus.js';
import { stripMnemonic, tidyEntries, type LiveMenuSession } from './dbusmenu.js';

export const GTK_MENUS_INTERFACE = 'org.gtk.Menus';
export const GTK_ACTIONS_INTERFACE = 'org.gtk.Actions';

export interface GtkActionState {
  readonly enabled: boolean;
  readonly state: unknown;
  readonly hasState: boolean;
}

export type GtkMenuModel = ReadonlyMap<string, readonly Properties[]>;

const menuKey = (group: number, menu: number): string => `${group}:${menu}`;

/** Converts GTK accelerator syntax (`<Primary><Shift>n`, `<Alt>F4`) to shell key glyphs. */
export function formatGtkAccel(accel: string): string | undefined {
  if (accel.trim() === '') return undefined;
  const mods: string[] = [];
  const rest = accel
    .replace(/<([^>]+)>/g, (_, mod: string) => {
      const low = mod.toLowerCase();
      if (low === 'primary' || low === 'control' || low === 'ctrl') mods.push('Ctrl');
      else if (low === 'shift') mods.push('Shift');
      else if (low === 'alt' || low === 'mod1') mods.push('Alt');
      else if (low === 'super' || low === 'meta' || low === 'mod4') mods.push('Super');
      return '';
    })
    .trim();
  if (rest === '') return undefined;
  const key = rest.toLowerCase() === 'backspace' ? 'Backspace' : rest;
  return keysOf([...mods, key].join('+'));
}

function linkOf(item: Properties, key: ':submenu' | ':section'): readonly [number, number] | null {
  const raw = item[key];
  if (!Array.isArray(raw) || raw.length < 2) return null;
  return [number(raw[0]), number(raw[1])];
}

function decodeActions(raw: unknown, prefix: string, into: Map<string, GtkActionState>): void {
  const dict = fields(raw);
  for (const [name, desc] of Object.entries(dict)) {
    if (!Array.isArray(desc) || desc.length < 3) continue;
    const enabled = desc[0] === true;
    const stateList = Array.isArray(desc[2]) ? desc[2] : [];
    into.set(`${prefix}.${name}`, {
      enabled,
      hasState: stateList.length > 0,
      state: stateList[0],
    });
  }
}

function targetVariant(value: unknown): Variant | null {
  if (typeof value === 'string') return new Variant('s', value);
  if (typeof value === 'boolean') return new Variant('b', value);
  if (typeof value === 'number' && Number.isInteger(value)) return new Variant('i', value);
  return null;
}

function buildGtkEntries(
  model: GtkMenuModel,
  group: number,
  menu: number,
  actions: ReadonlyMap<string, GtkActionState>,
  onActivate: (action: string, target: unknown) => void,
  seen: ReadonlySet<string>,
): readonly MenuEntry[] {
  const key = menuKey(group, menu);
  if (seen.has(key)) return [];
  const nextSeen = new Set(seen);
  nextSeen.add(key);

  const items = model.get(key) ?? [];
  const out: MenuEntry[] = [];
  for (const item of items) {
    const section = linkOf(item, ':section');
    if (section) {
      const nested = buildGtkEntries(model, section[0], section[1], actions, onActivate, nextSeen);
      if (nested.length > 0) {
        if (out.length > 0) out.push('separator');
        out.push(...nested);
        out.push('separator');
      }
      continue;
    }
    const label = stripMnemonic(text(item.label));
    if (label === '') continue;
    const submenu = linkOf(item, ':submenu');
    if (submenu) {
      out.push({
        label,
        submenu: buildGtkEntries(model, submenu[0], submenu[1], actions, onActivate, nextSeen),
      });
      continue;
    }
    const actionName = text(item.action);
    const info = actionName !== '' ? actions.get(actionName) : undefined;
    const accel = formatGtkAccel(text(item.accel));
    const hasTarget = 'target' in item && item.target !== undefined;
    const checked =
      info?.hasState === true
        ? hasTarget
          ? info.state === item.target
          : info.state === true
        : undefined;
    out.push({
      label,
      disabled: info ? !info.enabled : actionName === '',
      ...(accel === undefined ? {} : { shortcut: accel }),
      ...(checked === undefined ? {} : { checked }),
      onSelect: () => {
        if (actionName !== '') onActivate(actionName, hasTarget ? item.target : undefined);
      },
    });
  }
  return tidyEntries(out);
}

/** Converts an `org.gtk.Menus` model + `org.gtk.Actions` state map into shell `BarMenu[]`. */
export function gtkMenusToBarMenus(
  model: GtkMenuModel,
  actions: ReadonlyMap<string, GtkActionState>,
  onActivate: (action: string, target: unknown) => void,
): readonly BarMenu[] {
  const rootItems = model.get(menuKey(0, 0)) ?? [];
  const menus: BarMenu[] = [];
  const collectTop = (items: readonly Properties[], visited: Set<string>): void => {
    for (const item of items) {
      const section = linkOf(item, ':section');
      if (section) {
        const key = menuKey(section[0], section[1]);
        if (!visited.has(key)) {
          visited.add(key);
          collectTop(model.get(key) ?? [], visited);
        }
        continue;
      }
      const submenu = linkOf(item, ':submenu');
      const label = stripMnemonic(text(item.label));
      if (!submenu || label === '') continue;
      menus.push({
        id: `gtkmenu-${submenu[0]}-${submenu[1]}`,
        label,
        items: buildGtkEntries(model, submenu[0], submenu[1], actions, onActivate, new Set()),
      });
    }
  };
  collectTop(rootItems, new Set([menuKey(0, 0)]));
  return menus;
}

/**
 * Connects to a remote GTK application's `org.gtk.Menus` + `org.gtk.Actions` interfaces,
 * subscribes to live changes, and dispatches action activations.
 */
export function openGtkMenuSession(options: {
  readonly bus: DBusConnection;
  readonly service: string;
  readonly path: string;
  readonly appPath?: string;
  readonly windowPath?: string;
  readonly onChange: () => void;
  readonly report?: (message: string) => void;
}): LiveMenuSession {
  const { bus, service, path, appPath, windowPath, onChange, report } = options;
  const model = new Map<string, readonly Properties[]>();
  const actions = new Map<string, GtkActionState>();
  const startedGroups = new Set<number>();
  let current: readonly BarMenu[] = [];
  let stopped = false;
  let unsubs: readonly (() => Promise<void>)[] = [];

  const activate = (fullAction: string, target: unknown): void => {
    const dot = fullAction.indexOf('.');
    const prefix = dot > 0 ? fullAction.slice(0, dot) : 'app';
    const name = dot > 0 ? fullAction.slice(dot + 1) : fullAction;
    const actionPath = prefix === 'win' ? (windowPath ?? appPath ?? path) : (appPath ?? path);
    const param = target === undefined ? null : targetVariant(target);
    void bus
      .call({
        destination: service,
        path: actionPath,
        interface: GTK_ACTIONS_INTERFACE,
        member: 'Activate',
        signature: 'sava{sv}',
        body: [name, param ? [param] : [], new Map()],
      })
      .catch((error: unknown) => report?.(`gtkmenu Activate(${fullAction}): ${String(error)}`));
  };

  const rebuild = (): void => {
    if (stopped) return;
    current = gtkMenusToBarMenus(model, actions, activate);
    onChange();
  };

  const startGroups = async (groups: readonly number[]): Promise<void> => {
    const todo = groups.filter((group) => !startedGroups.has(group));
    if (todo.length === 0 || stopped) return;
    for (const group of todo) startedGroups.add(group);
    const [raw] = await bus.call({
      destination: service,
      path,
      interface: GTK_MENUS_INTERFACE,
      member: 'Start',
      signature: 'au',
      body: [todo],
    });
    if (stopped) return;
    const entries = plain(raw);
    const discovered = new Set<number>();
    if (Array.isArray(entries)) {
      for (const entry of entries) {
        if (!Array.isArray(entry) || entry.length < 3) continue;
        const group = number(entry[0]);
        const menu = number(entry[1]);
        const items = Array.isArray(entry[2]) ? entry[2].map(fields) : [];
        model.set(menuKey(group, menu), items);
        for (const item of items) {
          const sub = linkOf(item, ':submenu');
          if (sub && !startedGroups.has(sub[0])) discovered.add(sub[0]);
          const sec = linkOf(item, ':section');
          if (sec && !startedGroups.has(sec[0])) discovered.add(sec[0]);
        }
      }
    }
    if (discovered.size > 0) await startGroups([...discovered]);
  };

  const loadActions = async (): Promise<void> => {
    actions.clear();
    const sources: readonly (readonly [string, string])[] = [
      ...(appPath ? ([['app', appPath]] as const) : []),
      ...(windowPath ? ([['win', windowPath]] as const) : []),
    ];
    await Promise.all(
      sources.map(async ([prefix, actionPath]) => {
        try {
          const [raw] = await bus.call({
            destination: service,
            path: actionPath,
            interface: GTK_ACTIONS_INTERFACE,
            member: 'DescribeAll',
            signature: '',
            body: [],
          });
          if (!stopped) decodeActions(plain(raw), prefix, actions);
        } catch {
          // Optional action path may not exist on all GTK windows.
        }
      }),
    );
  };

  void (async () => {
    try {
      const subs: (() => Promise<void>)[] = [];
      subs.push(
        await bus.subscribe(
          { sender: service, path, interface: GTK_MENUS_INTERFACE, member: 'Changed' },
          ([rawChanges]) => {
            const changes = plain(rawChanges);
            if (!Array.isArray(changes)) return;
            const extraGroups = new Set<number>();
            for (const change of changes) {
              if (!Array.isArray(change) || change.length < 5) continue;
              const group = number(change[0]);
              const menu = number(change[1]);
              const pos = number(change[2]);
              const remove = number(change[3]);
              const added = Array.isArray(change[4]) ? change[4].map(fields) : [];
              const existing = [...(model.get(menuKey(group, menu)) ?? [])];
              existing.splice(pos, remove, ...added);
              model.set(menuKey(group, menu), existing);
              for (const item of added) {
                const sub = linkOf(item, ':submenu');
                if (sub && !startedGroups.has(sub[0])) extraGroups.add(sub[0]);
                const sec = linkOf(item, ':section');
                if (sec && !startedGroups.has(sec[0])) extraGroups.add(sec[0]);
              }
            }
            if (extraGroups.size > 0) {
              void startGroups([...extraGroups])
                .then(rebuild)
                .catch(() => undefined);
            } else {
              rebuild();
            }
          },
        ),
      );
      for (const [prefix, actionPath] of [
        ...(appPath ? ([['app', appPath]] as const) : []),
        ...(windowPath ? ([['win', windowPath]] as const) : []),
      ]) {
        subs.push(
          await bus.subscribe(
            {
              sender: service,
              path: actionPath,
              interface: GTK_ACTIONS_INTERFACE,
              member: 'Changed',
            },
            ([removedRaw, enabledRaw, stateRaw, addedRaw]) => {
              const removed = plain(removedRaw);
              if (Array.isArray(removed)) {
                for (const name of removed) {
                  if (typeof name === 'string') actions.delete(`${prefix}.${name}`);
                }
              }
              for (const [name, enabled] of Object.entries(fields(plain(enabledRaw)))) {
                const key = `${prefix}.${name}`;
                const prev = actions.get(key);
                actions.set(key, {
                  enabled: enabled === true,
                  hasState: prev?.hasState ?? false,
                  state: prev?.state,
                });
              }
              for (const [name, value] of Object.entries(fields(plain(stateRaw)))) {
                const key = `${prefix}.${name}`;
                const prev = actions.get(key);
                actions.set(key, {
                  enabled: prev?.enabled ?? true,
                  hasState: true,
                  state: value,
                });
              }
              decodeActions(plain(addedRaw), prefix, actions);
              rebuild();
            },
          ),
        );
      }
      if (stopped) {
        await Promise.all(subs.map((stop) => stop()));
        return;
      }
      unsubs = subs;
      await Promise.all([startGroups([0]), loadActions()]);
      rebuild();
    } catch (error) {
      if (!stopped) report?.(`gtkmenu ${service}${path}: ${String(error)}`);
    }
  })();

  return {
    menus: () => current,
    stop: () => {
      stopped = true;
      const pending = unsubs;
      unsubs = [];
      void Promise.all(pending.map((stop) => stop())).catch(() => undefined);
      if (startedGroups.size > 0) {
        void bus
          .call({
            destination: service,
            path,
            interface: GTK_MENUS_INTERFACE,
            member: 'End',
            signature: 'au',
            body: [[...startedGroups]],
          })
          .catch(() => undefined);
        startedGroups.clear();
      }
    },
  };
}
