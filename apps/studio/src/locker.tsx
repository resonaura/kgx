/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import {
  buildFontStacks,
  LockScreenController,
  LockSurfaceView,
  createValue,
  readLock,
  readTimeLocale,
  SystemTimeLocaleProvider,
  resolveDesktopWallpaper,
  type Account,
  type FontRoles,
  type LockPlatform,
  type Verdict,
  type PowerCommand,
} from '@kgx/desktop';
import { KgxUiProvider } from '@kgx/ui';
import { mizu } from '@kgx/theme-mizu';

interface Config {
  account: Account;
  primary: boolean;
  fingerprint: boolean;
  wallpaper: string;
  image?: string;
  dark: boolean;
  preferences: unknown;
  timeLocale?: unknown;
  fonts?: FontRoles;
}
declare global {
  interface Window {
    yuzuLock: Config;
    webkit: { messageHandlers: { guard: { postMessage: (value: string) => void } } };
    pamReply: (id: number, code: number) => void;
  }
}
const send = (text: string) => window.webkit.messageHandlers.guard.postMessage(text);

/** Only runs in the private view of the Wayland lock client, after compositor confirmation.
 * The client checks the real uid, owns PAM and releases the lock itself. No JS unlock command.
 */
class WaylandNativeLockAdapter implements LockPlatform {
  readonly env = 'native-wayland';
  readonly firstVisit = false;
  readonly passwordRequired = !window.yuzuLock.fingerprint;
  readonly profile = createValue(window.yuzuLock.account);
  readonly power = { perform: (command: PowerCommand) => send(command) };
  readonly surface = {
    lock: async () => {
      if (!window.yuzuLock) throw new Error('Missing session lock');
    },
    unlock: async () => {
      send('transition-ended');
    },
  };
  private serial = 0;
  private pending = new Map<number, (code: number) => void>();
  constructor() {
    window.pamReply = (id, code) => this.pending.get(id)?.(code);
  }
  private check(signal: AbortSignal, password?: string): Promise<Verdict> {
    signal.throwIfAborted();
    const id = ++this.serial;
    return new Promise((resolve) => {
      const cancel = () => {
        this.pending.delete(id);
        send('cancel ' + id);
        resolve({ ok: false, unavailable: true });
      };
      signal.addEventListener('abort', cancel, { once: true });
      this.pending.set(id, (code) => {
        this.pending.delete(id);
        signal.removeEventListener('abort', cancel);
        if (code === 0) resolve({ ok: true });
        else if (password === undefined)
          resolve({
            ok: false,
            reason: code === 3 ? 'Fingerprint unavailable' : 'Try again',
            unavailable: code === 3,
          });
        else if (code === 2) resolve({ ok: false, retryMs: 60000, reason: 'Too many attempts' });
        else resolve({ ok: false, reason: code === 3 ? 'Access denied' : 'Authentication failed' });
      });
      send(password === undefined ? 'finger ' + id : 'verify ' + id + ' ' + password);
    });
  }
  readonly auth = {
    verify: async (user: string, password: string, signal: AbortSignal): Promise<Verdict> => {
      if (user !== this.profile.state().id || password.includes('\0')) return { ok: false };
      return this.check(signal, password);
    },
  };
  biometrics() {
    return window.yuzuLock.primary && !this.passwordRequired
      ? [
          {
            factor: 'fingerprint' as const,
            automatic: true,
            scan: (signal: AbortSignal, feedback: (text: string, camera: boolean) => void) => {
              feedback('Touch the fingerprint sensor', false);
              return this.check(signal);
            },
          },
        ]
      : [];
  }
}

const config = window.yuzuLock;
const controller = new LockScreenController(new WaylandNativeLockAdapter());
controller.lock();
const p = readLock(config.preferences);
const base = resolveDesktopWallpaper(config.wallpaper, { dark: config.dark });
const wallpaper = {
  ...base,
  primaryImage: config.image ? { src: config.image, opacity: 1 } : undefined,
  secondaryImage: undefined,
};
const fontFamilies = buildFontStacks(config.fonts);

function readViewport(): { readonly width: number; readonly height: number } {
  const vv = window.visualViewport;
  const width = Math.round(vv?.width || document.documentElement.clientWidth || window.innerWidth);
  const height = Math.round(
    vv?.height || document.documentElement.clientHeight || window.innerHeight,
  );
  return { width, height };
}

function Locker() {
  const state = React.useSyncExternalStore(controller.subscribe, controller.state);
  const [size, setSize] = React.useState(readViewport);
  React.useEffect(() => {
    const stop = controller.start();
    const sync = () => {
      const next = readViewport();
      setSize((prev) =>
        prev.width === next.width && prev.height === next.height ? prev : next,
      );
    };
    sync();
    const raf = requestAnimationFrame(sync);
    const settle = window.setTimeout(sync, 120);
    window.addEventListener('resize', sync);
    window.visualViewport?.addEventListener('resize', sync);
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(sync) : undefined;
    observer?.observe(document.documentElement);
    let dprQuery: MediaQueryList | null = null;
    const watchDpr = () => {
      dprQuery?.removeEventListener('change', onDprChange);
      if (typeof window.matchMedia === 'function') {
        dprQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
        dprQuery.addEventListener('change', onDprChange);
      }
    };
    const onDprChange = () => {
      sync();
      watchDpr();
    };
    watchDpr();
    return () => {
      stop();
      cancelAnimationFrame(raf);
      window.clearTimeout(settle);
      window.removeEventListener('resize', sync);
      window.visualViewport?.removeEventListener('resize', sync);
      observer?.disconnect();
      dprQuery?.removeEventListener('change', onDprChange);
    };
  }, []);
  if (size.width <= 0 || size.height <= 0) return null;
  return (
    <KgxUiProvider
      design={mizu}
      mode="dark"
      fontFamilies={fontFamilies}
      viewportWidth={size.width}
      viewportHeight={size.height}
    >
      <SystemTimeLocaleProvider value={readTimeLocale(config.timeLocale)}>
        <LockSurfaceView
          controller={controller}
          state={state}
          prefs={p}
          wallpaper={wallpaper}
          primary={config.primary}
          frame={{ x: 0, y: 0, width: size.width, height: size.height }}
        />
      </SystemTimeLocaleProvider>
    </KgxUiProvider>
  );
}
createRoot(document.body).render(<Locker />);
