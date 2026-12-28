/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { FRAME, type BarMenu } from '@kgx/shell';
import { areaOf, reportRect, screenOf, type Rect } from '@kgx/spaces';
import type { FileSidebarSection, FileSystemAdapter } from '@kgx/ui';
import type { VolumesPort } from '../core/ports.js';
import { settingsOf } from '../core/settings.js';
import type { Value } from '../core/value.js';
import { CalculatorApp, type CalculatorSession } from '../programs/calculator/index.js';
import { CalendarApp, CalendarSession } from '../programs/calendar/index.js';
import { FilesSession } from '../programs/explorer/index.js';
import type { ProgramWindow, Secret, WallpaperHostPort } from '../programs/host.js';
import { FilesApp, type DragOut } from '../programs/files.js';
import { EditorApp, type EditorSession } from '../programs/editor/index.js';
import type { MediaBridge } from '../programs/media/types.js';
import { TerminalApp, TerminalSession, TerminalWindow } from '../programs/terminal/index.js';
import { FontsApp, type FontsSession } from '../programs/fonts/index.js';
import { SettingsApp, type SettingsPage } from '../programs/settings.js';
import { NotesApp, NotesSession } from '../programs/notes/index.js';
import { PhotosApp, type PhotosSession } from '../programs/photos/index.js';
import { ClockApp, type ClockSession } from '../programs/clock/index.js';
import { ViewerApp, type ViewerSession } from '../programs/viewer/index.js';
import { WeatherApp, type WeatherSession } from '../programs/weather/index.js';
import { useLiveWindow, useShell } from '../view/context.js';
import { useWindowControls } from '../view/controls.js';
import { Extra } from './extras.js';
import { createPageTerminal } from './shell/index.js';
import type { MockSystem } from './system.js';

interface Props {
  readonly id: number;
  readonly system: MockSystem;
}

/** The window of a program that runs in the page of the shell. */
function useProgramWindow({ id, system: { compositor } }: Props): ProgramWindow {
  const controls = useWindowControls(id);
  const width = useLiveWindow(id, (window) => window?.rect.width ?? 0);
  const height = useLiveWindow(id, (window) => window?.rect.height ?? 0);
  const backdrop = React.useCallback(
    (parts: readonly Rect[], look?: 'glass' | 'vibrancy') =>
      compositor.change(id, { backdrop: parts, ...(look ? { backdropLook: look } : {}) }),
    [compositor, id],
  );
  const shell = useShell();
  const resize = React.useCallback(
    (size: { readonly width: number; readonly height: number }) => {
      compositor.change(id, { minWidth: size.width, minHeight: size.height });
      const { desktop: before } = shell.state();
      const window = before.windows[id];
      if (!window) return;
      const area = areaOf(screenOf(before, window));
      const title = compositor.state().windows.find((one) => one.id === id)?.wantsFrame;
      const { rect } = window;
      const right = area.x + area.width - size.width - 8;
      shell.act((desktop) =>
        reportRect(desktop, id, {
          x: Math.max(area.x, Math.min(rect.x, right)),
          y: rect.y,
          width: size.width,
          height: size.height + (title ? FRAME.title : 0),
        }),
      );
    },
    [compositor, id, shell],
  );
  return React.useMemo(
    () => ({ width, height, controls, backdrop, resize }),
    [width, height, controls, backdrop, resize],
  );
}

const Files = React.memo(function Files({
  files,
  terminal,
  ...props
}: Props & { readonly files: ProgramFiles; readonly terminal: TerminalSession }) {
  const { apps } = props.system.ports;
  const { tiles } = useShell();
  const { takers, openWith, ...rest } = files;
  /** Who takes what is in the hand. It is asked once for each drag. */
  const able = React.useRef<{ readonly key: string; apps: readonly string[] }>(undefined);
  const onDragOut: DragOut = (paths, at, dropped) => {
    const canTrash = props.system.ports.trash?.drop !== undefined;
    if (!openWith && !canTrash) return false;
    if (at === null) {
      able.current = undefined;
      tiles.over(null, () => false);
      return false;
    }
    const key = paths.join('\n');
    if (able.current?.key !== key) {
      const asked = { key, apps: [] as readonly string[] };
      able.current = asked;
      if (takers) {
        void takers(paths).then(
          (found) => (asked.apps = found),
          () => undefined,
        );
      }
    }
    const app = tiles.over(
      at,
      (one) => (canTrash && one === 'trash') || able.current?.apps.includes(one) === true,
    );
    if (app !== null && dropped) {
      if (app === 'trash') void props.system.ports.trash?.drop?.(paths);
      else openWith?.(app, paths);
    }
    return app !== null;
  };
  return (
    <FilesApp
      window={useProgramWindow(props)}
      {...rest}
      onDragOut={onDragOut}
      onNewWindow={() => apps.launch('files')}
      onTerminal={(folder) => {
        terminal.folder = folder;
        apps.launch('terminal');
      }}
    />
  );
});

const Notes = React.memo(function Notes({
  session,
  ...props
}: Props & { readonly session: NotesSession }) {
  return <NotesApp window={useProgramWindow(props)} session={session} />;
});

const Editor = React.memo(function Editor({
  session,
  ...props
}: Props & { readonly session: EditorSession }) {
  return <EditorApp window={useProgramWindow(props)} session={session} />;
});

const Viewer = React.memo(function Viewer({
  session,
  ...props
}: Props & { readonly session: ViewerSession }) {
  return <ViewerApp window={useProgramWindow(props)} session={session} />;
});

const PhotosView = React.memo(function PhotosView({
  session,
  ...props
}: Props & { readonly session?: PhotosSession }) {
  return <PhotosApp window={useProgramWindow(props)} {...(session ? { session } : {})} />;
});

const Calculator = React.memo(function Calculator({
  session,
  ...props
}: Props & { readonly session: CalculatorSession }) {
  return <CalculatorApp window={useProgramWindow(props)} session={session} />;
});

const Weather = React.memo(function Weather({
  session,
  ...props
}: Props & { readonly session: WeatherSession }) {
  return <WeatherApp window={useProgramWindow(props)} session={session} />;
});

const Calendar = React.memo(function Calendar({
  session,
  ...props
}: Props & { readonly session: CalendarSession }) {
  return <CalendarApp window={useProgramWindow(props)} session={session} />;
});

const ClockView = React.memo(function ClockView({
  session,
  ...props
}: Props & { readonly session: ClockSession }) {
  return <ClockApp window={useProgramWindow(props)} session={session} />;
});

const Fonts = React.memo(function Fonts({
  session,
  ...props
}: Props & { readonly session: FontsSession }) {
  return <FontsApp window={useProgramWindow(props)} session={session} />;
});

const Settings = React.memo(function Settings({
  more,
  page,
  secret,
  wallpapers,
  ...props
}: Props & {
  readonly more?: readonly SettingsPage[];
  readonly page?: Value<string>;
  readonly secret?: Secret | undefined;
  readonly wallpapers?: WallpaperHostPort | undefined;
}) {
  const shell = useShell();
  const settings = React.useMemo(() => settingsOf(shell), [shell]);
  const notify = React.useCallback(
    (): void =>
      void props.system.notify({
        appId: 'clock',
        title: 'Tea is ready',
        body: 'Four minutes have passed.',
        actions: [{ id: 'again', label: 'Once More' }],
      }),
    [props.system],
  );
  return (
    <SettingsApp
      window={useProgramWindow(props)}
      settings={settings}
      ports={shell.ports}
      notify={notify}
      more={more}
      page={page}
      keepKey={secret?.set}
      wallpapers={wallpapers}
      shortcuts={shell.shortcuts}
    />
  );
});

const Terminal = React.memo(function Terminal({
  tabs,
  ...props
}: Props & { readonly tabs: TerminalWindow }) {
  const { compositor, ports } = props.system;
  React.useEffect(() => {
    tabs.onEmpty = () => compositor.close(props.id);
  }, [tabs, compositor, props.id]);
  return (
    <TerminalApp
      window={useProgramWindow(props)}
      tabs={tabs}
      onNewWindow={() => ports.apps.launch('terminal')}
    />
  );
});

/** A disk for the file manager, with the places at its side. */
export interface ProgramFiles {
  readonly disk: FileSystemAdapter;
  /** What is in the files, for their small pictures and for the viewer. */
  readonly media?: MediaBridge;
  readonly places?: readonly FileSidebarSection[];
  /** The place it opens at. */
  readonly first?: string;
  readonly volumes?: VolumesPort;
  /** What its windows share, its settings among it. */
  readonly session?: FilesSession;
  readonly onCopy?: (text: string) => void;
  /** The programs that take all of these files, for their icons in the dock. */
  readonly takers?: (paths: readonly string[]) => Promise<readonly string[]>;
  readonly openWith?: (app: string, paths: readonly string[]) => void;
}

/** Ensures an app menu bar exposes File -> New Window when not already present. */
export function withNewWindowMenu(
  list: readonly BarMenu[],
  onNewWindow: () => void,
): readonly BarMenu[] {
  const has = list.some(
    (m) =>
      m.id === 'file' &&
      m.items.some((it) => typeof it === 'object' && 'label' in it && it.label === 'New Window'),
  );
  if (has) return list;
  const fileIdx = list.findIndex((m) => m.id === 'file');
  const entry = { label: 'New Window', shortcut: '⌘N', onSelect: onNewWindow };
  if (fileIdx >= 0) {
    return list.map((m, i) =>
      i === fileIdx ? { ...m, items: [entry, 'separator' as const, ...m.items] } : m,
    );
  }
  return [{ id: 'file', label: 'File', items: [entry] }, ...list];
}

/** The mock programs. What the person does in a window stays with the system it belongs to. */
export function createPrograms(
  {
    notes,
    calendar,
    editor,
    viewer,
    photos,
    weather,
    calculator,
    clock,
    fonts,
    page,
    secret,
    wallpapers,
  }: {
    readonly notes: NotesSession;
    readonly calendar: CalendarSession;
    readonly editor: EditorSession;
    readonly viewer: ViewerSession;
    readonly photos?: PhotosSession;
    readonly weather: WeatherSession;
    readonly calculator: CalculatorSession;
    readonly clock: ClockSession;
    readonly fonts: FontsSession;
    /** The page of the settings. */
    readonly page?: Value<string>;
    readonly secret?: Secret | undefined;
    readonly wallpapers?: WallpaperHostPort | undefined;
  },
  more: readonly SettingsPage[] | undefined,
  files: ProgramFiles,
  terminal: TerminalSession = new TerminalSession(createPageTerminal()),
): (id: number, app: string, system: MockSystem) => React.ReactNode {
  const terminals = new Map<number, TerminalWindow>();
  /** The shells of a window end with it, and not when it is only not shown for a while. */
  const tabsOf = (id: number, { compositor }: MockSystem): TerminalWindow => {
    const known = terminals.get(id);
    if (known) return known;
    const made = new TerminalWindow(terminal);
    made.add(terminal.folder === undefined ? {} : { folder: terminal.folder });
    terminal.folder = undefined;
    terminals.set(id, made);
    const unsubscribe = compositor.subscribe(() => {
      if (compositor.state().windows.some((window) => window.id === id)) return;
      unsubscribe();
      terminals.delete(id);
      made.dispose();
    });
    return made;
  };
  return (id, app, system) => {
    switch (app) {
      case 'files':
        return <Files id={id} files={files} system={system} terminal={terminal} />;
      case 'notes':
        return <Notes id={id} system={system} session={notes} />;
      case 'editor':
        return <Editor id={id} system={system} session={editor} />;
      case 'viewer':
        return <Viewer id={id} system={system} session={viewer} />;
      case 'weather':
        return <Weather id={id} system={system} session={weather} />;
      case 'photos':
        return <PhotosView id={id} system={system} {...(photos ? { session: photos } : {})} />;
      case 'clock':
        return <ClockView id={id} system={system} session={clock} />;
      case 'calendar':
        return <Calendar id={id} system={system} session={calendar} />;
      case 'calculator':
        return <Calculator id={id} system={system} session={calculator} />;
      case 'fonts':
        return <Fonts id={id} system={system} session={fonts} />;
      case 'terminal':
        return <Terminal id={id} system={system} tabs={tabsOf(id, system)} />;
      case 'settings':
        return (
          <Settings
            id={id}
            system={system}
            more={more}
            page={page}
            secret={secret}
            wallpapers={wallpapers}
          />
        );
      case 'counter':
      case 'dice':
        return <Extra id={app} />;
      default:
        return null;
    }
  };
}
