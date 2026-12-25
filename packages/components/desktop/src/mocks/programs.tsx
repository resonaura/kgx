/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { Rect } from '@kgx/spaces';
import type { FileSidebarSection, FileSystemAdapter } from '@kgx/ui';
import type { VolumesPort } from '../core/ports.js';
import { settingsOf } from '../core/settings.js';
import { createValue, type Value } from '../core/value.js';
import { CalendarApp, CalendarSession } from '../programs/calendar/index.js';
import { FilesSession } from '../programs/explorer/index.js';
import type { Secret } from '../programs/host.js';
import { FilesApp, type DragOut } from '../programs/files.js';
import { EditorApp, type EditorSession } from '../programs/editor/index.js';
import type { ProgramWindow } from '../programs/host.js';
import type { MediaBridge } from '../programs/media/types.js';
import { TerminalApp, TerminalSession, TerminalWindow } from '../programs/terminal/index.js';
import { SettingsApp, type SettingsPage } from '../programs/settings.js';
import { NotesApp, NotesSession } from '../programs/notes/index.js';
import { Calculator, Clock, NO_SUM, Photos, type Sum } from '../programs/small.js';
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
  return { width, height, controls, backdrop };
}

function Files({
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
    if (!openWith || !takers) return false;
    if (at === null) {
      able.current = undefined;
      tiles.over(null, () => false);
      return false;
    }
    const key = paths.join('\n');
    if (able.current?.key !== key) {
      const asked = { key, apps: [] as readonly string[] };
      able.current = asked;
      void takers(paths).then(
        (found) => (asked.apps = found),
        () => undefined,
      );
    }
    const app = tiles.over(at, (one) => able.current?.apps.includes(one) === true);
    if (app !== null && dropped) openWith(app, paths);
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
}

function Notes({ session, ...props }: Props & { readonly session: NotesSession }) {
  return <NotesApp window={useProgramWindow(props)} session={session} />;
}

function Editor({ session, ...props }: Props & { readonly session: EditorSession }) {
  return <EditorApp window={useProgramWindow(props)} session={session} />;
}

function Viewer({ session, ...props }: Props & { readonly session: ViewerSession }) {
  return <ViewerApp window={useProgramWindow(props)} session={session} />;
}

function Weather({ session, ...props }: Props & { readonly session: WeatherSession }) {
  return <WeatherApp window={useProgramWindow(props)} session={session} />;
}

function Calendar({ session, ...props }: Props & { readonly session: CalendarSession }) {
  return <CalendarApp window={useProgramWindow(props)} session={session} />;
}

function Settings({
  more,
  page,
  secret,
  ...props
}: Props & {
  readonly more?: readonly SettingsPage[];
  readonly page?: Value<string>;
  readonly secret?: Secret | undefined;
}) {
  const shell = useShell();
  const settings = React.useMemo(() => settingsOf(shell), [shell]);
  const notify = (): void =>
    void props.system.notify({
      appId: 'clock',
      title: 'Tea is ready',
      body: 'Four minutes have passed.',
      actions: [{ id: 'again', label: 'Once More' }],
    });
  return (
    <SettingsApp
      window={useProgramWindow(props)}
      settings={settings}
      notify={notify}
      more={more}
      page={page}
      keepKey={secret?.set}
    />
  );
}

function Terminal({ tabs, ...props }: Props & { readonly tabs: TerminalWindow }) {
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
}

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

/** The mock programs. What the person does in a window stays with the system it belongs to. */
export function createPrograms(
  {
    notes,
    calendar,
    editor,
    viewer,
    weather,
    page,
    secret,
  }: {
    readonly notes: NotesSession;
    readonly calendar: CalendarSession;
    readonly editor: EditorSession;
    readonly viewer: ViewerSession;
    readonly weather: WeatherSession;
    /** The page of the settings. */
    readonly page?: Value<string>;
    readonly secret?: Secret | undefined;
  },
  more: readonly SettingsPage[] | undefined,
  files: ProgramFiles,
  terminal: TerminalSession = new TerminalSession(createPageTerminal()),
): (id: number, app: string, system: MockSystem) => React.ReactNode {
  const sums = new Map<number, Value<Sum>>();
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
        return <Photos />;
      case 'clock':
        return <Clock />;
      case 'calendar':
        return <Calendar id={id} system={system} session={calendar} />;
      case 'calculator': {
        const value = sums.get(id) ?? createValue(NO_SUM);
        sums.set(id, value);
        return <Calculator value={value} />;
      }
      case 'terminal':
        return <Terminal id={id} system={system} tabs={tabsOf(id, system)} />;
      case 'settings':
        return <Settings id={id} system={system} more={more} page={page} secret={secret} />;
      case 'counter':
      case 'dice':
        return <Extra id={app} />;
      default:
        return null;
    }
  };
}
