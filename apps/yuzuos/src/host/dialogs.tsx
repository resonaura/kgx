/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Themed, type SettingsPort } from '@kgx/desktop';
import type {
  HostBounds,
  HostKeyEvent,
  SystemDialogHost,
  SystemDialogSpec,
  SystemMenuHost,
  UiContentHost,
} from '@kgx/host';
import type { HapticPort } from '@kgx/haptics';
import { colorToken, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { useWindowSize, type OpenWindowOptions } from '@kgx/react';
import { mizu } from '@kgx/theme-mizu';
import { Box, KgxUiProvider, SystemMenuHostProvider } from '@kgx/ui';
import type { HostWindow } from './run.js';

/** Suffix appended to an app's Wayland `appId` so the compositor styles it as a floating dialog. */
export const DIALOG_APP_ID_SUFFIX = '.dialog';

const MIN_DIALOG_WIDTH = 280;
const MIN_DIALOG_HEIGHT = 112;
const MAX_AUTO_DIALOG_HEIGHT = 760;
const USER_RESIZE_TOLERANCE = 3;

export interface NativeWindowDialogHost extends SystemDialogHost {
  readonly closeAll: () => void;
}

export interface NativeDialogHostOptions<Window extends HostWindow> {
  readonly appId: string;
  readonly appName: string;
  readonly settings: SettingsPort;
  readonly contentHost: UiContentHost;
  readonly openWindow: (options: OpenWindowOptions) => Window;
  readonly menus?: SystemMenuHost | null;
  readonly haptics?: HapticPort;
  /** True inside the YuzuOS compositor where `WindowFrame` paints vibrancy, border, and shadow. */
  readonly compositorBackdrop: boolean;
}

interface DialogWindowEntry<Window extends HostWindow> {
  spec: SystemDialogSpec;
  readonly win: Window;
  removing: boolean;
  closed: boolean;
  readonly listeners: Set<() => void>;
}

function safeCall(fn: (() => void) | undefined): void {
  if (!fn) return;
  try {
    fn();
  } catch {
    // Window may already be closing or destroyed; ignore late native calls.
  }
}

function NativeDialogRoot<Window extends HostWindow>({
  entry,
  settings,
  contentHost,
  menus,
  haptics,
  initialWidth,
  initialHeight,
  compositorBackdrop,
}: {
  readonly entry: DialogWindowEntry<Window>;
  readonly settings: SettingsPort;
  readonly contentHost: UiContentHost;
  readonly menus: SystemMenuHost | null;
  readonly haptics?: HapticPort;
  readonly initialWidth: number;
  readonly initialHeight: number;
  readonly compositorBackdrop: boolean;
}): React.ReactElement | null {
  const { wishes } = React.useSyncExternalStore(settings.subscribe, settings.state, settings.state);
  const spec = React.useSyncExternalStore(
    React.useCallback(
      (listener: () => void) => {
        entry.listeners.add(listener);
        return () => void entry.listeners.delete(listener);
      },
      [entry],
    ),
    () => entry.spec,
    () => entry.spec,
  );
  const windowSize = useWindowSize({ intervalMs: 50 });
  const requestedRef = React.useRef({ width: initialWidth, height: initialHeight });
  const seenInitialRef = React.useRef(false);
  const userResizedRef = React.useRef(false);
  const blurBacked = compositorBackdrop && entry.win.setBlurRegions !== undefined;

  React.useLayoutEffect(() => {
    if (entry.closed) return;
    const width = Math.max(1, Math.round(windowSize.width));
    const height = Math.max(1, Math.round(windowSize.height));
    if (blurBacked) {
      safeCall(() => entry.win.setBlurRegions?.([{ x: 0, y: 0, width, height }]));
    }
    const matchesRequested =
      Math.abs(width - requestedRef.current.width) <= USER_RESIZE_TOLERANCE &&
      Math.abs(height - requestedRef.current.height) <= USER_RESIZE_TOLERANCE;
    if (matchesRequested) {
      seenInitialRef.current = true;
    } else if (seenInitialRef.current) {
      // Once the user or compositor resizes the floating dialog window, stop auto-overriding it.
      userResizedRef.current = true;
    }
  }, [blurBacked, entry, windowSize.height, windowSize.width]);

  const onBoundsChange = React.useCallback(
    (bounds: HostBounds) => {
      if (entry.closed || userResizedRef.current) return;
      const measuredW = Math.max(MIN_DIALOG_WIDTH, Math.ceil(bounds.width));
      const measuredH = Math.min(
        MAX_AUTO_DIALOG_HEIGHT,
        Math.max(MIN_DIALOG_HEIGHT, Math.ceil(bounds.height)),
      );
      const nextW = Math.max(requestedRef.current.width, measuredW);
      const nextH = measuredH;
      if (
        Math.abs(nextW - requestedRef.current.width) <= 1 &&
        Math.abs(nextH - requestedRef.current.height) <= 1
      ) {
        return;
      }
      requestedRef.current = { width: nextW, height: nextH };
      safeCall(() => entry.win.resize?.(nextW, nextH));
      if (blurBacked) {
        safeCall(() => entry.win.setBlurRegions?.([{ x: 0, y: 0, width: nextW, height: nextH }]));
      }
    },
    [blurBacked, entry],
  );

  const onKeyDown = React.useCallback(
    (event: HostKeyEvent) => {
      if (event.key !== 'Escape' || !spec.dismissible) return;
      event.preventDefault();
      event.stopPropagation();
      spec.onClose();
    },
    [spec],
  );

  const handle = React.useMemo(
    () => ({
      independent: true,
      compositorBackdrop: blurBacked,
      ...(entry.win.startMove
        ? {
            startMove: () => {
              if (!entry.closed) safeCall(() => entry.win.startMove?.());
            },
          }
        : {}),
    }),
    [blurBacked, entry],
  );

  if (entry.closed) return null;

  return (
    <KgxUiProvider
      contentHost={contentHost}
      design={mizu}
      mode={wishes.dark ? 'dark' : 'light'}
      {...(haptics ? { haptics } : {})}
    >
      <Themed wishes={wishes}>
        <SystemMenuHostProvider host={menus}>
          <Box
          tabIndex={-1}
          onKeyDown={onKeyDown}
          style={{
            layout: {
              position: 'absolute',
              inset: insets(0),
              width: pct(100),
              height: pct(100),
              display: 'flex',
              direction: 'column',
              overflow: 'hidden',
            },
            material: new SolidMaterial(transparentColor),
            typography: { fontFamily: 'sans', color: colorToken('textPrimary') },
          }}
        >
          {spec.kind === 'alert' ? (
            <Box
              style={{
                layout: {
                  width: pct(100),
                  height: pct(100),
                  flexGrow: 1,
                  minHeight: px(0),
                  overflowY: 'auto',
                  display: 'flex',
                  direction: 'column',
                },
              }}
            >
              <Box
                onBoundsChange={onBoundsChange}
                style={{
                  layout: {
                    width: pct(100),
                    flexShrink: 0,
                    display: 'flex',
                    direction: 'column',
                  },
                }}
              >
                {spec.render(handle)}
              </Box>
            </Box>
          ) : (
            <Box
              style={{
                layout: {
                  width: pct(100),
                  height: pct(100),
                  flexGrow: 1,
                  minHeight: px(0),
                  display: 'flex',
                  direction: 'column',
                },
              }}
            >
              {spec.render(handle)}
            </Box>
          )}
          </Box>
        </SystemMenuHostProvider>
      </Themed>
    </KgxUiProvider>
  );
}

/**
 * Presents declarative `<AlertDialog>` / `<Modal>` instances from an out-of-process `.app` bundle
 * as independent, freely-movable, resizable, vibrancy-backed floating Wayland windows.
 */
export function createNativeWindowDialogHost<Window extends HostWindow>(
  options: NativeDialogHostOptions<Window>,
): NativeWindowDialogHost {
  const { appId, appName, settings, contentHost, openWindow, compositorBackdrop } = options;
  const menus = options.menus ?? null;
  const haptics = options.haptics;
  const entries = new Map<string, DialogWindowEntry<Window>>();

  const upsert = (spec: SystemDialogSpec): void => {
    const existing = entries.get(spec.id);
    if (existing && !existing.closed && !existing.removing) {
      existing.spec = spec;
      for (const listener of existing.listeners) listener();
      return;
    }
    const width = spec.maxWidth ?? (spec.kind === 'modal' ? 540 : 340);
    const height = spec.preferredHeight ?? (spec.kind === 'modal' ? 480 : 240);
    const win = openWindow({
      title: spec.title ?? appName,
      appId: `${appId}${DIALOG_APP_ID_SUFFIX}`,
      width,
      height,
      resizable: true,
      decorations: 'client',
      titlebarTransparent: true,
      windowBackground: 'blurred',
    });
    const entry: DialogWindowEntry<Window> = {
      spec,
      win,
      removing: false,
      closed: false,
      listeners: new Set(),
    };
    entries.set(spec.id, entry);
    win.onClose(() => {
      entry.closed = true;
      entry.listeners.clear();
      if (entries.get(spec.id) === entry) entries.delete(spec.id);
      if (!entry.removing) {
        try {
          entry.spec.onClose();
        } catch {
          // Never allow dialog cleanup to crash the parent app process.
        }
      }
    });
    win.render(
      <NativeDialogRoot
        entry={entry}
        settings={settings}
        contentHost={contentHost}
        menus={menus}
        {...(haptics ? { haptics } : {})}
        initialWidth={width}
        initialHeight={height}
        compositorBackdrop={compositorBackdrop}
      />,
    );
  };

  const remove = (id: string): void => {
    const entry = entries.get(id);
    if (!entry) return;
    entry.removing = true;
    entries.delete(id);
    if (!entry.closed) {
      entry.closed = true;
      for (const listener of entry.listeners) listener();
      entry.listeners.clear();
      // Close on the next macrotask so an active button `onPress` (e.g. "Done") inside the
      // dialog finishes cleanly before tearing down its native window & event channel.
      setTimeout(() => safeCall(() => entry.win.close()), 0);
    }
  };

  const closeAll = (): void => {
    const open = [...entries.values()];
    entries.clear();
    for (const entry of open) {
      entry.removing = true;
      if (!entry.closed) {
        entry.closed = true;
        safeCall(() => entry.win.close());
      }
    }
  };

  return { upsert, remove, closeAll };
}
