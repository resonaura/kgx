/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { SettingsPort } from '../core/settings.js';
import type { LockScreenController } from '../lock/controller.js';
import { bindKeyboard } from './keyboard.js';
import type { MockSystem } from './system.js';
import { speaksWithApple } from '../system/apple.js';
import type { LocatorSession } from '../programs/locator/index.js';
import type { ClockSession } from '../programs/clock/session.js';
export function useDesktopBindings(
  system: MockSystem,
  { clock, locator }: { readonly clock: ClockSession; readonly locator: LocatorSession },
  keyboard?: HTMLElement,
  webLock?: LockScreenController,
) {
  const root = React.useRef<unknown>(null);
  React.useEffect(() => {
    const node = keyboard ?? root.current;
    if (typeof HTMLElement === 'undefined' || !(node instanceof HTMLElement)) return undefined;
    return bindKeyboard(
      node,
      system.compositor,
      () => !webLock || webLock.state().phase === 'UNLOCKED',
    );
  }, [system, keyboard, webLock]);
  /** Scroll bars and other parts of the browser take the look of the desktop, not of the page. */
  const [look, setLook] = React.useState<SettingsPort | null>(null);
  React.useEffect(() => {
    const node = root.current;
    if (!look || typeof HTMLElement === 'undefined' || !(node instanceof HTMLElement)) return;
    const paint = (): void => {
      node.style.colorScheme = look.state().wishes.dark ? 'dark' : 'light';
    };
    paint();
    return look.subscribe(paint);
  }, [look]);
  React.useEffect(() => {
    if (!look) return;
    const sync = () => clock.syncTimeLocale(look.state().wishes.timeLocale);
    sync();
    return look.subscribe(sync);
  }, [clock, look]);
  React.useEffect(() => {
    if (!look) return;
    const sync = () => {
      const { apple } = look.state().wishes;
      system.ports.cast?.useAirPlay?.(speaksWithApple(apple, 'airplay'));
      locator.useApple(speaksWithApple(apple, 'findMy'));
    };
    sync();
    return look.subscribe(sync);
  }, [system, locator, look]);
  return { root, setLook };
}
