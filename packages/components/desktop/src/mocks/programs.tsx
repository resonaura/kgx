/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { BarMenu } from '@kgx/shell';
import type { FileSidebarSection, FileSystemAdapter } from '@kgx/ui';
import type { VolumesPort } from '../core/ports.js';
import type { StoragePort } from '../core/storage.js';
import { settingsOf } from '../core/settings.js';
import type { Value } from '../core/value.js';
import {
  CalculatorApp,
  calculatorMenus,
  type CalculatorSession,
} from '../programs/calculator/index.js';
import { CalendarApp, calendarMenus, CalendarSession } from '../programs/calendar/index.js';
import { filesMenus, FilesSession } from '../programs/explorer/index.js';
import type { Secret, WallpaperHostPort } from '../programs/host.js';
import { FilesApp, type DragOut } from '../programs/files.js';
import { EditorApp, editorMenus, type EditorSession } from '../programs/editor/index.js';
import type { MediaBridge } from '../programs/media/types.js';
import {
  TerminalApp,
  terminalMenus,
  TerminalSession,
  TerminalWindow,
} from '../programs/terminal/index.js';
import { FontsApp, fontsMenus, type FontsSession } from '../programs/fonts/index.js';
import { pageApple } from './guests/apple.js';
import { SettingsApp, type SettingsPage } from '../programs/settings.js';
import { NotesApp, notesMenus, NotesSession } from '../programs/notes/index.js';
import { PhotosApp, photosMenus, type PhotosSession } from '../programs/photos/index.js';
import { actionsForFiles } from '../programs/shortcuts/files.js';
import { ClockApp, clockMenus, type ClockSession } from '../programs/clock/index.js';
import { ViewerApp, viewerMenus, type ViewerSession } from '../programs/viewer/index.js';
import { WeatherApp, weatherMenus, type WeatherSession } from '../programs/weather/index.js';
import { LocatorApp, locatorMenus, type LocatorSession } from '../programs/locator/index.js';
import { messagesMenus, type MessagesSession } from '../programs/messages/index.js';
import { moviesMenus, type MoviesSession } from '../programs/movies/index.js';
import { musicMenus, type MusicSession } from '../programs/music/index.js';
import { phoneMirrorMenus, type PhoneMirrorSession } from '../programs/phone-mirror/index.js';
import { appStoreMenus, type AppStoreSession } from '../programs/app-store/index.js';
import { MusicView, testbenchMusicSession } from './guests/music.js';
import { AppStoreView, testbenchAppStoreSession } from './guests/store.js';
import { AudioSetup } from '../audio/app.js';
import {
  MessagesView,
  MoviesView,
  liveMoviesSession,
  PhoneMirrorView,
  testbenchMirrorSession,
  testbenchMoviesSession,
} from './guests/comm.js';
import { usePort, useShell } from '../view/context.js';
import { pageMeter } from '../programs/monitor/page/meter.js';
import { monitorIn, MonitorView, type PageMonitor } from './monitor.js';
import type { FilesOver } from './guests.js';
import { useProgramWindow, type Props } from './window.js';
import { Extra } from './extras.js';
import { createPageHost } from './page.js';
import { createPageTerminal } from './shell/index.js';
import type { MockSystem } from './system.js';

function AudioUtility(props: Props) {
  const window = useProgramWindow(props);
  const { studio, battery } = props.system.ports;
  const low = usePort(battery).lowPower;
  return studio ? <AudioSetup window={window} studio={studio} low={low} /> : null;
}

const LocatorView = React.memo(function LocatorView({
  session,
  ...props
}: Props & { readonly session?: LocatorSession }) {
  return <LocatorApp window={useProgramWindow(props)} session={session} />;
});

const Files = React.memo(function Files({
  files,
  terminal,
  ...props
}: Props & { readonly files: ProgramFiles; readonly terminal: TerminalSession }) {
  const { apps } = props.system.ports;
  const shell = useShell();
  const { tiles, ports } = shell;
  const sharing = React.useMemo(() => ({ settings: settingsOf(shell) }), [shell]);
  const { shortcuts } = ports;
  const { takers, openWith, over, ...rest } = files;
  /** Who takes what is in the hand. It is asked once for each drag. */
  const able = React.useRef<{ readonly key: string; apps: readonly string[] }>(undefined);
  const onDragOut: DragOut = (paths, at, dropped) => {
    if (over?.(paths, at, dropped)) {
      tiles.over(null, () => false);
      return true;
    }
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
      {...(rest.media ? { media: { ...rest.media, sharing } } : {})}
      nearby={props.system.ports.nearby}
      {...(shortcuts
        ? {
            quick: {
              list: () => actionsForFiles(shortcuts.state().library),
              run: (id, paths) => shortcuts.run(id, { files: paths }),
            },
          }
        : {})}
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
      copy={PAGE_HOST.copy}
      wallpapers={wallpapers}
      shortcuts={shell.shortcuts}
      appleAccount={pageApple()}
    />
  );
});

const PAGE_HOST = createPageHost();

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
  /** All that is known of the disks, and what can be done to them. */
  readonly storage?: StoragePort;
  /** What its windows share, its settings among it. */
  readonly session?: FilesSession;
  readonly onCopy?: (text: string) => void;
  /** The programs that take all of these files, for their icons in the dock. */
  readonly takers?: (paths: readonly string[]) => Promise<readonly string[]>;
  readonly openWith?: (app: string, paths: readonly string[]) => void;
  /** Files that are pulled over the window of another program. */
  readonly over?: FilesOver;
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
  const taken = list.some(({ items }) =>
    items.some((it) => typeof it === 'object' && 'shortcut' in it && it.shortcut === '⌘N'),
  );
  const entry = {
    label: 'New Window',
    shortcut: taken ? '⌥⌘N' : '⌘N',
    onSelect: onNewWindow,
  };
  if (fileIdx >= 0) {
    return list.map((m, i) =>
      i === fileIdx ? { ...m, items: [entry, 'separator' as const, ...m.items] } : m,
    );
  }
  return [{ id: 'file', label: 'File', items: [entry] }, ...list];
}

/** Resolves the built-in menu bar items for a mock desktop program. */
export function resolveProgramMenus(
  app: string,
  launch: () => void,
  sessions: {
    readonly notes: NotesSession;
    readonly calendar: CalendarSession;
    readonly editor: EditorSession;
    readonly viewer: ViewerSession;
    readonly photos: PhotosSession;
    readonly weather: WeatherSession;
    readonly locator: LocatorSession;
    readonly messages?: MessagesSession;
    readonly movies?: MoviesSession;
    readonly music?: MusicSession;
    readonly appStore?: AppStoreSession;
    readonly phoneMirror?: PhoneMirrorSession;
    readonly calculator: CalculatorSession;
    readonly clock: ClockSession;
    readonly fonts: FontsSession;
    readonly monitor: PageMonitor;
    readonly terminal: TerminalSession;
    readonly files: ProgramFiles;
    readonly cleanStart?: boolean;
  },
): readonly BarMenu[] | undefined {
  const wrap = (list: readonly BarMenu[]) => withNewWindowMenu(list, launch);
  if (app === 'terminal') return terminalMenus(sessions.terminal, { newWindow: launch });
  if (app === 'fonts') return fontsMenus(sessions.fonts, launch);
  if (app === 'notes') return wrap(notesMenus(sessions.notes));
  if (app === 'calendar') return wrap(calendarMenus(sessions.calendar));
  if (app === 'editor') return wrap(editorMenus(sessions.editor));
  if (app === 'viewer') return wrap(viewerMenus(sessions.viewer));
  if (app === 'photos') return photosMenus(sessions.photos);
  if (app === 'weather') return wrap(weatherMenus(sessions.weather));
  if (app === 'locator') return wrap(locatorMenus(sessions.locator));
  if (app === 'messages' && sessions.messages) return wrap(messagesMenus(sessions.messages));
  if (app === 'cinema')
    return wrap(
      moviesMenus(
        sessions.movies ?? (sessions.cleanStart ? liveMoviesSession() : testbenchMoviesSession()),
      ),
    );
  if (app === 'music') return wrap(musicMenus(sessions.music ?? testbenchMusicSession()));
  if (app === 'app-store')
    return wrap(appStoreMenus(sessions.appStore ?? testbenchAppStoreSession()));
  if (app === 'phone-mirror')
    return phoneMirrorMenus(sessions.phoneMirror ?? testbenchMirrorSession());
  if (app === 'calculator') return wrap(calculatorMenus(sessions.calculator));
  if (app === 'clock') return wrap(clockMenus(sessions.clock));
  if (app === 'monitor') return monitorIn(sessions.monitor);
  return app === 'files' && sessions.files.session
    ? filesMenus(sessions.files.session, sessions.files.places ?? [], launch)
    : undefined;
}

const drawn: React.ProfilerOnRenderCallback = (app, _phase, ms) => pageMeter.claim(app, ms);

/** The mock programs. What the person does in a window stays with the system it belongs to. */
export function createPrograms(
  {
    notes,
    calendar,
    editor,
    viewer,
    photos,
    weather,
    locator,
    calculator,
    clock,
    fonts,
    monitor,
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
    readonly locator?: LocatorSession;
    readonly calculator: CalculatorSession;
    readonly clock: ClockSession;
    readonly fonts: FontsSession;
    readonly monitor: PageMonitor;
    /** The page of the settings. */
    readonly page?: Value<string>;
    readonly secret?: Secret | undefined;
    readonly wallpapers?: WallpaperHostPort | undefined;
  },
  more: readonly SettingsPage[] | undefined,
  files: ProgramFiles,
  terminal: TerminalSession = new TerminalSession(createPageTerminal()),
  cleanStart = false,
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
  const programOf = (id: number, app: string, system: MockSystem): React.ReactNode => {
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
      case 'locator':
        return <LocatorView id={id} system={system} session={locator} />;
      case 'messages':
        return <MessagesView id={id} system={system} cleanStart={cleanStart} />;
      case 'cinema':
        return <MoviesView id={id} system={system} cleanStart={cleanStart} />;
      case 'music':
        return <MusicView id={id} system={system} />;
      case 'app-store':
        return (
          <AppStoreView
            id={id}
            system={system}
            onOpenSettingsPage={(target) => page?.set(() => target)}
          />
        );
      case 'phone-mirror':
        return <PhoneMirrorView id={id} system={system} />;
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
      case 'audio':
        return <AudioUtility id={id} system={system} />;
      case 'monitor':
        return <MonitorView id={id} system={system} monitor={monitor} />;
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
  // The monitor tells how long each of them takes to draw itself.
  return (id, app, system) => (
    <React.Profiler id={app} onRender={drawn}>
      {programOf(id, app, system)}
    </React.Profiler>
  );
}
