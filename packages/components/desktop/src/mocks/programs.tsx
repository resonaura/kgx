/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { Rect } from '@kgx/spaces';
import type { FileSidebarSection, FileSystemAdapter } from '@kgx/ui';
import { settingsOf } from '../core/settings.js';
import { createValue, type Value } from '../core/value.js';
import { Calendar, firstEvents } from '../programs/calendar.js';
import { EditorApp, EditorSession } from '../programs/editor/index.js';
import { FilesApp } from '../programs/files.js';
import type { ProgramWindow } from '../programs/host.js';
import type { MediaBridge } from '../programs/media/types.js';
import { SettingsApp, type SettingsPage } from '../programs/settings.js';
import { NotesApp, NotesSession } from '../programs/notes/index.js';
import { Calculator, Clock, NO_SUM, Photos, type Sum } from '../programs/small.js';
import { ViewerApp, ViewerSession } from '../programs/viewer/index.js';
import { openWeather, WeatherApp, WeatherSession } from '../programs/weather/index.js';
import { useLiveWindow, useShell } from '../view/context.js';
import { useWindowControls } from '../view/controls.js';
import { createMockFiles } from './disk.js';
import type { MockSystem } from './system.js';

interface Props {
  readonly id: number;
  readonly system: MockSystem;
}

/** The window of a program that runs in the page of the shell. */
function useProgramWindow({ id, system: { compositor } }: Props): ProgramWindow {
  const controls = useWindowControls(id);
  const height = useLiveWindow(id, (window) => window?.rect.height ?? 0);
  const backdrop = React.useCallback(
    (parts: readonly Rect[]) => compositor.change(id, { backdrop: parts }),
    [compositor, id],
  );
  return { height, controls, backdrop };
}

function Files({ files, ...props }: Props & { readonly files: ProgramFiles }) {
  return <FilesApp window={useProgramWindow(props)} {...files} />;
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

function Settings({ more, ...props }: Props & { readonly more?: readonly SettingsPage[] }) {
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
    <SettingsApp window={useProgramWindow(props)} settings={settings} notify={notify} more={more} />
  );
}

/** A disk for the file manager, with the places at its side. */
export interface ProgramFiles {
  readonly disk: FileSystemAdapter;
  readonly media?: MediaBridge;
  readonly places?: readonly FileSidebarSection[];
  /** The place it opens at. */
  readonly first?: string;
}

/** The mock programs. What the person does in a window stays with the system it belongs to. */
export function createPrograms(
  notes: NotesSession,
  more?: readonly SettingsPage[],
  files: ProgramFiles = { disk: createMockFiles() },
  editor?: EditorSession,
  viewer?: ViewerSession,
  weather: WeatherSession = openWeather(),
): (id: number, app: string, system: MockSystem) => React.ReactNode {
  const sums = new Map<number, Value<Sum>>();
  const events = createValue(firstEvents());
  return (id, app, system) => {
    switch (app) {
      case 'files':
        return <Files id={id} files={files} system={system} />;
      case 'editor':
        return editor ? <Editor id={id} system={system} session={editor} /> : null;
      case 'notes':
        return <Notes id={id} system={system} session={notes} />;
      case 'viewer':
        return viewer ? <Viewer id={id} system={system} session={viewer} /> : null;
      case 'weather':
        return <Weather id={id} system={system} session={weather} />;
      case 'photos':
        return <Photos />;
      case 'clock':
        return <Clock />;
      case 'calendar':
        return <Calendar value={events} />;
      case 'calculator': {
        const value = sums.get(id) ?? createValue(NO_SUM);
        sums.set(id, value);
        return <Calculator value={value} />;
      }
      case 'settings':
        return <Settings id={id} system={system} more={more} />;
      default:
        return null;
    }
  };
}
