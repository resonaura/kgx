/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { SettingsPort, Value } from '@kgx/desktop';

/** A change of settings from a program. The port itself checks every field. */
export const isChange = (value: unknown): value is Parameters<SettingsPort['change']>[0] =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Calls `listener` when a setting is another one, also of a shell that comes only later. */
export function followSettings(
  from: Pick<Value<SettingsPort | null>, 'state' | 'subscribe'>,
  listener: () => void,
): () => void {
  let port = from.state();
  let last = port?.state();
  // The shell calls for everything that moves on the screen, and most of it is no setting.
  const look = (): void => {
    if (port?.state() === last) return;
    last = port?.state();
    listener();
  };
  let leave = port?.subscribe(look);
  const stop = from.subscribe(() => {
    leave?.();
    port = from.state();
    leave = port?.subscribe(look);
    look();
  });
  return () => {
    stop();
    leave?.();
  };
}
