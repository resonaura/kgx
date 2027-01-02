/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { DesktopShell, ScreenLayout, StorePort } from '@kgx/desktop';
import {
  MockDesktop,
  type HotProgramRegistry,
  type MockParts,
  type ProgramFiles,
  type SettingsPage,
} from '@kgx/desktop/mocks';
import type { SystemMonitorBackend, TerminalSession } from '@kgx/desktop/programs';
import type { UiContentHost } from '@kgx/host';
import { insets } from '@kgx/ir';
import { useWindowSize } from '@kgx/react';
import type { BatteryState } from '@kgx/shell';
import { mizu } from '@kgx/theme-mizu';
import { Box, KgxUiProvider } from '@kgx/ui';
import type { FsSandboxController } from '@kgx/yuzu-host/node';
import type { DevHotClient } from '../host/hot-client.js';
import type { StandPaths } from '../host/paths.js';
import type { VmHostControlsController } from '../host/vm-controls.js';
import { AccessibilityGuideModal } from './accessibility-guide.js';
import { VmHostControlsPill } from './host-controls.js';
import { HostSandboxSettings } from './settings-page.js';
import type { EditorDisk } from '@kgx/desktop/programs';
import type { Value } from '@kgx/desktop';

export interface NativeShellRootProps {
  readonly contentHost: UiContentHost;
  readonly paths: StandPaths;
  readonly appIconPath: string;
  readonly sandbox: FsSandboxController;
  readonly vm: VmHostControlsController;
  readonly dev: DevHotClient;
  readonly files: ProgramFiles;
  readonly editorDisk: EditorDisk;
  readonly terminal: TerminalSession;
  readonly monitorBackend: SystemMonitorBackend;
  readonly battery: Value<BatteryState>;
  readonly clipboard: {
    readonly copy: (text: string) => void;
    readonly paste: () => string | null;
  };
  readonly hotPrograms: HotProgramRegistry;
  readonly storeFor: (name: string) => StorePort;
  readonly onRevealSandbox: () => void;
  readonly onScreenshot: () => void;
  readonly onEnd: (how: string) => void;
  readonly onReady: (shell: DesktopShell, parts: MockParts) => void;
  readonly onRegisterFontBytes: (bytes: Uint8Array) => void;
}

/**
 * Hot-reloadable Native YuzuOS Desktop Stand React root.
 * Preserves native GPU window, sandbox, filesystem, PTY, and system monitor across atomic reloads!
 */
export function NativeShellRoot(props: NativeShellRootProps): React.ReactElement | null {
  const { width, height } = useWindowSize();
  const shellRef = React.useRef<DesktopShell | null>(null);

  const screens = React.useMemo<readonly ScreenLayout[]>(
    () => [{ id: 'main', frame: { x: 0, y: 0, width, height }, scale: 1 }],
    [width, height],
  );

  const pages = React.useMemo<readonly SettingsPage[]>(
    () => [
      {
        id: 'Host & Sandbox',
        label: 'Host & Sandbox',
        icon: 'shield-check',
        content: (
          <HostSandboxSettings
            paths={props.paths}
            appIconPath={props.appIconPath}
            sandbox={props.sandbox}
            vm={props.vm}
            dev={props.dev}
            onRevealSandbox={props.onRevealSandbox}
            onScreenshot={props.onScreenshot}
          />
        ),
      },
    ],
    [
      props.paths,
      props.appIconPath,
      props.sandbox,
      props.vm,
      props.dev,
      props.onRevealSandbox,
      props.onScreenshot,
    ],
  );

  const stores = React.useMemo(
    () => ({
      shell: props.storeFor('shell'),
      notes: props.storeFor('notes'),
      calendar: props.storeFor('calendar'),
      editor: props.storeFor('editor'),
      weather: props.storeFor('weather'),
      calculator: props.storeFor('calculator'),
      monitor: props.storeFor('monitor'),
      clock: props.storeFor('clock'),
      fonts: props.storeFor('fonts'),
      widgets: props.storeFor('widgets'),
      shortcuts: props.storeFor('shortcuts'),
      capture: props.storeFor('capture'),
      controls: props.storeFor('controls'),
    }),
    [props.storeFor],
  );

  const wallpaperPaths = React.useMemo<readonly string[]>(
    () => [`${props.paths.sandboxPosixRoot}/Pictures/Wallpapers`],
    [props.paths.sandboxPosixRoot],
  );
  const initialWishes = React.useMemo(
    () => ({
      dark: true,
      wallpaper: 'glide-ocean',
      wallpaperBehavior: 'automatic' as const,
    }),
    [],
  );
  const wallpapersHost = React.useMemo(() => ({ searchPaths: wallpaperPaths }), [wallpaperPaths]);
  const nativeHost = React.useMemo(
    () => ({
      monitorBackend: props.monitorBackend,
      clipboard: {
        copy: props.clipboard.copy,
        paste: () => Promise.resolve(props.clipboard.paste()),
      },
      battery: props.battery,
      hotPrograms: props.hotPrograms,
      cleanStart: true,
    }),
    [props.monitorBackend, props.clipboard, props.battery, props.hotPrograms],
  );
  const handleEnd = React.useCallback((how: string) => props.onEnd(how), [props.onEnd]);
  const handleReady = React.useCallback(
    (made: DesktopShell, _sys: unknown, all: MockParts) => {
      shellRef.current = made;
      props.onReady(made, all);
    },
    [props.onReady],
  );
  const openSettings = React.useCallback(() => shellRef.current?.open('settings'), []);

  if (width === 0 || height === 0) return null;

  return (
    <KgxUiProvider contentHost={props.contentHost} design={mizu} mode="dark">
      <Box style={{ layout: { position: 'absolute', inset: insets(0) } }}>
        <MockDesktop
          screens={screens}
          wishes={initialWishes}
          pages={pages}
          store={stores.shell}
          notes={stores.notes}
          calendar={stores.calendar}
          editor={stores.editor}
          weather={stores.weather}
          calculator={stores.calculator}
          monitor={stores.monitor}
          clock={stores.clock}
          fonts={stores.fonts}
          widgetsStore={stores.widgets}
          shortcutsStore={stores.shortcuts}
          captureStore={stores.capture}
          controlsStore={stores.controls}
          keep={props.storeFor}
          files={props.files}
          editorDisk={props.editorDisk}
          terminal={props.terminal}
          wallpapers={wallpapersHost}
          onRegisterFontBytes={props.onRegisterFontBytes}
          nativeHost={nativeHost}
          onEnd={handleEnd}
          onReady={handleReady}
        />
        <VmHostControlsPill
          vm={props.vm}
          sandbox={props.sandbox}
          dev={props.dev}
          onOpenSandboxSettings={openSettings}
        />
        {process.platform !== 'darwin' && (
          <AccessibilityGuideModal vm={props.vm} iconSrc={props.appIconPath} />
        )}
      </Box>
    </KgxUiProvider>
  );
}
