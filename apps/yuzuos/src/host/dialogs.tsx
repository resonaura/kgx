/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Themed, type SettingsPort } from '@kgx/desktop';
import type {
  HostBounds,
  HostKeyEvent,
  SystemDialogHost,
  SystemDialogSpec,
  UiContentHost,
} from '@kgx/host';
import { colorToken, px, SolidMaterial, transparentColor } from '@kgx/ir';
import type { OpenWindowOptions } from '@kgx/react';
import { mizu } from '@kgx/theme-mizu';
import { Box, KgxUiProvider } from '@kgx/ui';
import type { HostWindow } from './run.js';

/** Suffix appended to an app's Wayland `appId` so the compositor styles it as a floating dialog. */
export const DIALOG_APP_ID_SUFFIX = '.dialog';

export interface NativeWindowDialogHost extends SystemDialogHost {
  readonly closeAll: () => void;
}

export interface NativeDialogHostOptions<Window extends HostWindow> {
  readonly appId: string;
  readonly appName: string;
  readonly settings: SettingsPort;
  readonly contentHost: UiContentHost;
  readonly openWindow: (options: OpenWindowOptions) => Window;
  /** True inside the YuzuOS compositor where `WindowFrame` paints vibrancy, border, and shadow. */
  readonly compositorBackdrop: boolean;
}

interface DialogWindowEntry<Window extends HostWindow> {
  spec: SystemDialogSpec;
  readonly win: Window;
  removing: boolean;
  readonly listeners: Set<() => void>;
}

function NativeDialogRoot<Window extends HostWindow>({
  entry,
  settings,
  contentHost,
  initialWidth,
  initialHeight,
  compositorBackdrop,
}: {
  readonly entry: DialogWindowEntry<Window>;
  readonly settings: SettingsPort;
  readonly contentHost: UiContentHost;
  readonly initialWidth: number;
  readonly initialHeight: number;
  readonly compositorBackdrop: boolean;
}): React.ReactElement {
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
  const sizeRef = React.useRef({ width: initialWidth, height: initialHeight });
  const blurBacked = compositorBackdrop && entry.win.setBlurRegions !== undefined;

  React.useLayoutEffect(() => {
    if (blurBacked) {
      entry.win.setBlurRegions?.([
        { x: 0, y: 0, width: sizeRef.current.width, height: sizeRef.current.height },
      ]);
    }
  }, [blurBacked, entry.win]);

  const onBoundsChange = React.useCallback(
    (bounds: HostBounds) => {
      const nextW = Math.max(240, Math.ceil(bounds.width));
      const nextH = Math.max(96, Math.ceil(bounds.height));
      if (nextW === sizeRef.current.width && nextH === sizeRef.current.height) return;
      sizeRef.current = { width: nextW, height: nextH };
      entry.win.resize?.(nextW, nextH);
      if (blurBacked) {
        entry.win.setBlurRegions?.([{ x: 0, y: 0, width: nextW, height: nextH }]);
      }
    },
    [blurBacked, entry.win],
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

  const targetWidth = spec.maxWidth ?? initialWidth;
  return (
    <KgxUiProvider contentHost={contentHost} design={mizu} mode={wishes.dark ? 'dark' : 'light'}>
      <Themed wishes={wishes}>
        <Box
          tabIndex={-1}
          onKeyDown={onKeyDown}
          onBoundsChange={onBoundsChange}
          style={{
            layout: { width: px(targetWidth), overflow: 'hidden' },
            material: new SolidMaterial(transparentColor),
            typography: { fontFamily: 'sans', color: colorToken('textPrimary') },
          }}
        >
          {spec.render({
            independent: true,
            compositorBackdrop: blurBacked,
            ...(entry.win.startMove ? { startMove: () => entry.win.startMove?.() } : {}),
          })}
        </Box>
      </Themed>
    </KgxUiProvider>
  );
}

/**
 * Presents declarative `<AlertDialog>` / `<Modal>` instances from an out-of-process `.app` bundle
 * as independent, freely-movable, vibrancy-backed floating Wayland windows.
 */
export function createNativeWindowDialogHost<Window extends HostWindow>(
  options: NativeDialogHostOptions<Window>,
): NativeWindowDialogHost {
  const { appId, appName, settings, contentHost, openWindow, compositorBackdrop } = options;
  const entries = new Map<string, DialogWindowEntry<Window>>();

  const upsert = (spec: SystemDialogSpec): void => {
    const existing = entries.get(spec.id);
    if (existing) {
      existing.spec = spec;
      for (const listener of existing.listeners) listener();
      return;
    }
    const width = spec.maxWidth ?? (spec.kind === 'modal' ? 520 : 320);
    const height = spec.kind === 'modal' ? 380 : 220;
    const win = openWindow({
      title: spec.title ?? appName,
      appId: `${appId}${DIALOG_APP_ID_SUFFIX}`,
      width,
      height,
      resizable: false,
      decorations: 'client',
      titlebarTransparent: true,
      windowBackground: 'blurred',
    });
    const entry: DialogWindowEntry<Window> = {
      spec,
      win,
      removing: false,
      listeners: new Set(),
    };
    entries.set(spec.id, entry);
    win.onClose(() => {
      if (entries.get(spec.id) === entry) entries.delete(spec.id);
      if (!entry.removing) entry.spec.onClose();
    });
    win.render(
      <NativeDialogRoot
        entry={entry}
        settings={settings}
        contentHost={contentHost}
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
    entry.win.close();
  };

  const closeAll = (): void => {
    const open = [...entries.values()];
    entries.clear();
    for (const entry of open) {
      entry.removing = true;
      entry.win.close();
    }
  };

  return { upsert, remove, closeAll };
}
