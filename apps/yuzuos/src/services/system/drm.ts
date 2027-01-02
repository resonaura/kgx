/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  createValue,
  LAYOUTS,
  pointerInputConfig,
  type InputPort,
  type Layout,
  type SessionPort,
  type SettingsPort,
} from '@kgx/desktop';
import type { InputSource } from '@kgx/shell';
import type { Compositor } from '@kgx/spaces';
import type { PeoplePort } from '@kgx/desktop/programs';
import { openLocker } from '../../lock/session.js';
import { absent } from '../absent.js';

const LATIN: ReadonlySet<string> = new Set(['us', 'de']);
/** XKB holds no more in one keymap. */
const MOST_LAYOUTS = 4;

/** True when the compositor runs on the native bare-metal Linux DRM/KMS backend. */
export const isDrmBackend = (compositor: Pick<Compositor, 'state'>): boolean =>
  compositor.state().backend === 'drm';

/** Wayland socket the session lock client (`lock/guard`) should connect to. */
export const lockWaylandSocket = (
  compositor: Compositor,
  envWayland: string | undefined,
): string | undefined => (isDrmBackend(compositor) ? compositor.state().socket : envWayland);

/**
 * Starts the `ext-session-lock-v1` guard process against either `kgx_compositor`'s native DRM
 * socket or the host Wayland display under Sway.
 */
export async function openSessionLocker({
  compositor,
  ending,
  people,
  envWayland,
  nested,
  report,
}: {
  readonly compositor: Compositor;
  readonly ending: SessionPort | null | undefined;
  readonly people: PeoplePort | null | undefined;
  readonly envWayland: string | undefined;
  readonly nested: boolean | undefined;
  readonly report: (message: string) => void;
}) {
  const socket = lockWaylandSocket(compositor, envWayland);
  if (!ending || !people || nested || !socket || process.platform !== 'linux') return null;
  return openLocker(ending, people, report, isDrmBackend(compositor) ? socket : undefined);
}

/**
 * Resolves the session port with a Rust-level compositor lock gate fallback when running on DRM
 * without an active `ext-session-lock-v1` client.
 */
export function resolveSessionPort(
  locker: SessionPort | null | undefined,
  ending: SessionPort | null | undefined,
  compositor: Compositor,
  leave: () => void,
): SessionPort {
  if (locker) return locker;
  const base: SessionPort = ending ?? {
    can: ['log-out'],
    end: (how) => (how === 'log-out' ? leave() : undefined),
  };
  if (!isDrmBackend(compositor) || !compositor.lockSession || base.can.includes('lock')) {
    return base;
  }
  return {
    can: [...base.can, 'lock'],
    end: (how) => (how === 'lock' ? compositor.lockSession?.(true) : base.end(how)),
  };
}

/**
 * The layouts of the keyboard. The Latin one comes first for the compositor, whatever the person
 * has first: the keys of menus are read from it, also while another alphabet is typed.
 */
export function createInputPort(compositor: Compositor): InputPort {
  if (!isDrmBackend(compositor) || !compositor.configureInput) {
    return { ...absent([]), select: () => undefined };
  }
  const { state, set, subscribe } = createValue<readonly InputSource[]>([]);
  const use = (sources: readonly InputSource[]): void => {
    set(() => sources);
    const ids = sources.map(({ id }) => id);
    const latin = ids.find((id) => LATIN.has(id)) ?? 'us';
    const all = [latin, ...ids.filter((id) => id !== latin)].slice(0, MOST_LAYOUTS);
    const chosen = sources.find(({ selected }) => selected)?.id ?? latin;
    compositor.configureInput?.({
      keyboardLayout: all.join(','),
      keyboardGroup: Math.max(0, all.indexOf(chosen)),
    });
  };
  const list = (ids: readonly Layout[], chosen: string | undefined): readonly InputSource[] => {
    const now = ids.find((id) => id === chosen) ?? ids[0];
    return ids.map((id) => ({ id, name: id, short: LAYOUTS[id], selected: id === now }));
  };
  return {
    state,
    subscribe,
    configure: (ids) => {
      if (ids.length > 0) use(list(ids, state().find(({ selected }) => selected)?.id));
    },
    select: (id) => {
      if (state().some((source) => source.id === id))
        use(state().map((source) => ({ ...source, selected: source.id === id })));
    },
  };
}

/**
 * Keeps live DRM `libinput` mouse/trackpad configuration and effective keyboard style (`command`
 * vs `control`) synced with persisted settings. Applies initial preferences immediately on boot
 * and pushes every subsequent Settings change.
 */
export function followPointerSettings({
  port,
  compositor,
  env,
}: {
  readonly port: Pick<SettingsPort, 'state' | 'subscribe'>;
  readonly compositor: Pick<Compositor, 'state' | 'configureInput'>;
  readonly env?: Record<string, string | undefined>;
}): () => void {
  if (!isDrmBackend(compositor) || !compositor.configureInput) {
    return () => undefined;
  }
  const autoKeyStyle: 'command' | 'control' =
    (env?.KGX_KEY_STYLE ?? process.env.KGX_KEY_STYLE) === 'command' ? 'command' : 'control';
  let lastKey = '';
  const push = (): void => {
    const { mouse, trackpad, keyboard } = port.state().wishes;
    const keyStyle: 'command' | 'control' = keyboard === 'auto' ? autoKeyStyle : keyboard;
    const key = JSON.stringify([mouse, trackpad, keyStyle]);
    if (key === lastKey) return;
    lastKey = key;
    process.env.KGX_KEY_STYLE = keyStyle;
    if (env) env.KGX_KEY_STYLE = keyStyle;
    compositor.configureInput?.({
      ...pointerInputConfig(mouse, trackpad),
      keyStyle,
    });
  };
  push();
  return port.subscribe(push);
}
