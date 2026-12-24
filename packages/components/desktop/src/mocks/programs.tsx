/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { Rect } from '@kgx/spaces';
import type { FileSystemAdapter } from '@kgx/ui';
import { settingsOf } from '../core/settings.js';
import { createValue, type Value } from '../core/value.js';
import { Calendar, firstEvents } from '../programs/calendar.js';
import { FilesApp } from '../programs/files.js';
import type { ProgramWindow } from '../programs/host.js';
import { SettingsApp, type SettingsPage } from '../programs/settings.js';
import { Calculator, Clock, NO_SUM, Notes, Photos, type Sum } from '../programs/small.js';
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

function Files({ disk, ...props }: Props & { readonly disk: FileSystemAdapter }) {
  return <FilesApp window={useProgramWindow(props)} disk={disk} />;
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

/** The mock programs. What the person does in a window stays with the system it belongs to. */
export function createPrograms(
  more?: readonly SettingsPage[],
): (id: number, app: string, system: MockSystem) => React.ReactNode {
  const texts = new Map<number, Value<string>>();
  const disk = createMockFiles();
  const sums = new Map<number, Value<Sum>>();
  const text = (id: number, first: string): Value<string> => {
    const value = texts.get(id) ?? createValue(first);
    texts.set(id, value);
    return value;
  };
  const events = createValue(firstEvents());
  return (id, app, system) => {
    switch (app) {
      case 'files':
        return <Files id={id} disk={disk} system={system} />;
      case 'notes':
        return <Notes value={text(id, 'Shopping\n\nYuzu, rice, green tea.\n')} />;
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
