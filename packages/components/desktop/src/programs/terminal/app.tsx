/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  parseColorInput,
  pct,
  px,
  rgba,
  SolidMaterial,
} from '@kgx/ir';
import { Console, type ConsoleHandle, type TerminalPalette } from '@kgx/console';
import {
  Box,
  ContextMenu,
  KgxIcon,
  KgxUiThemeScope,
  Pressable,
  Row,
  Text,
  useKeyStyle,
  useKgxUi,
  WindowControls,
} from '@kgx/ui';
import type { ProgramWindow } from '../host.js';
import { Tool, Tools } from '../notes/view/parts.js';
import { isDark, paletteOf } from './colours.js';
import { EndDialog, TerminalSettings, useTerminalWishes } from './dialogs.js';
import { screenMenu, windowKey, type TerminalActions } from './menus.js';
import { SearchBar } from './search.js';
import type { Shown, Tab, TerminalWindow } from './session.js';

const BAR = 42;
const CLEAR = rgba(0, 0, 0, 0);

const useTab = ({ state }: Tab) =>
  React.useSyncExternalStore(state.subscribe, state.state, state.state);

/** The last part of a folder, with the home of the person as `~`. */
function folderName(folder: string, home: string | undefined): string {
  if (folder === home) return '~';
  return folder.slice(folder.lastIndexOf('/') + 1) || '/';
}

function TabName({ tab, home }: { readonly tab: Tab; readonly home: string | undefined }) {
  const { title, folder, rang } = useTab(tab);
  const name = title || (folder === undefined ? 'Terminal' : folderName(folder, home));
  return (
    <Text size={12.5} style={{ typography: { truncate: true } }}>
      {rang ? `● ${name}` : name}
    </Text>
  );
}

function TabButton({
  tab,
  home,
  active,
  onChoose,
  onClose,
}: {
  readonly tab: Tab;
  readonly home: string | undefined;
  readonly active: boolean;
  readonly onChoose: () => void;
  readonly onClose: () => void;
}) {
  return (
    <Row
      gapPx={2}
      style={{
        layout: {
          flexGrow: 1,
          flexShrink: 1,
          minWidth: px(56),
          maxWidth: px(220),
          height: px(28),
          padding: insets(0, 4, 0, 10),
        },
        corners: corners(8),
        material: new SolidMaterial(active ? colorToken('textPrimary', 0.12) : CLEAR),
      }}
    >
      <Pressable
        role="tab"
        ariaSelected={active}
        onPress={onChoose}
        style={{ layout: { flexGrow: 1, flexShrink: 1, minWidth: px(0) } }}
      >
        <TabName tab={tab} home={home} />
      </Pressable>
      <Pressable
        ariaLabel="Close Tab"
        onPress={onClose}
        style={{
          layout: {
            width: px(20),
            height: px(20),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          },
          corners: corners(6),
          opacity: active ? 0.8 : 0.45,
        }}
      >
        <KgxIcon name="close" size={12} />
      </Pressable>
    </Row>
  );
}

function TabScreen({
  tab,
  window,
  actions,
  palette,
  handle,
}: {
  readonly tab: Tab;
  readonly window: TerminalWindow;
  readonly actions: TerminalActions;
  readonly palette: TerminalPalette;
  readonly handle: React.Ref<ConsoleHandle>;
}) {
  const { session } = window;
  const style = useKeyStyle();
  const wishes = useTerminalWishes(session);
  const { screen } = tab;
  const mouse = React.useSyncExternalStore(screen.subscribe, () => screen.state().mouse);
  // The menu has another look when a text is chosen.
  React.useSyncExternalStore(screen.subscribe, () => screen.state().chosen.some(Boolean));
  return (
    <ContextMenu
      aria-label="Terminal"
      disabled={mouse}
      items={screenMenu(window, style)}
      style={{ layout: { width: pct(100), height: pct(100) } }}
    >
      <Console
        screen={screen}
        palette={palette}
        label="Terminal"
        handle={handle}
        size={wishes.size}
        shape={wishes.caret}
        boldBright={wishes.boldBright}
        {...(wishes.altIsMeta === undefined ? {} : { altIsMeta: wishes.altIsMeta })}
        autoFocus
        onCopy={session.port.copy}
        {...(session.port.paste ? { onPaste: session.port.paste } : {})}
        onLink={session.port.link}
        onSearch={() => window.view?.show('search')}
        onKey={(event) => windowKey(event, style, window, actions)}
      />
    </ContextMenu>
  );
}

/** Shells in tabs. The tabs belong to `tabs`, so another picture of the window shows the same. */
export function TerminalApp({
  window,
  tabs: own,
  onNewWindow,
}: {
  readonly window: ProgramWindow;
  readonly tabs: TerminalWindow;
  readonly onNewWindow?: () => void;
}): React.ReactElement {
  const { session } = own;
  const wishes = useTerminalWishes(session);
  const deskDark = useKgxUi().theme.mode === 'dark';
  const { tabs, active } = React.useSyncExternalStore(
    own.state.subscribe,
    own.state.state,
    own.state.state,
  );
  const [shown, show] = React.useState<Shown | null>(null);
  const [ending, setEnding] = React.useState<{
    readonly names: readonly string[];
    readonly what: 'tab' | 'window';
    readonly act: () => void;
  } | null>(null);
  const console = React.useRef<ConsoleHandle>(null);
  const close = React.useRef<() => void>(() => undefined);
  React.useEffect(() => {
    const view = { console: () => console.current, show, close: () => close.current() };
    own.view = view;
    session.front = own;
    return () => {
      if (own.view === view) own.view = null;
      if (session.front === own) session.front = null;
    };
  }, [own, session]);
  // The keyboard comes back to the shell from what was over it.
  const over = shown === 'settings' || ending !== null;
  const was = React.useRef(false);
  React.useEffect(() => {
    if (was.current && !over) console.current?.focus();
    was.current = over;
  }, [over]);

  const ask = (what: 'tab' | 'window', ids: readonly number[] | undefined, act: () => void) => {
    if (!session.wishes.state().confirm) return act();
    void own.busy(ids).then((names) => {
      if (names.length === 0) act();
      else setEnding({ names, what, act });
    });
  };
  const closeTab = (id: number): void => ask('tab', [id], () => own.remove(id));
  const actions: TerminalActions = onNewWindow ? { newWindow: onNewWindow } : {};
  React.useEffect(() => {
    close.current = () => closeTab(active);
  });
  const { controls } = window;
  const tab = tabs.find(({ id }) => id === active);
  const palette = paletteOf(wishes.colours, deskDark);
  const { background, foreground } = palette;
  return (
    <KgxUiThemeScope mode={isDark(wishes.colours, deskDark) ? 'dark' : 'light'}>
      <Box
        onPointerDownEvent={() => {
          session.front = own;
        }}
        style={{
          layout: {
            width: pct(100),
            height: pct(100),
            display: 'flex',
            direction: 'column',
            position: 'relative',
          },
          material: new SolidMaterial(parseColorInput(background, CLEAR)),
          typography: { color: parseColorInput(foreground, CLEAR) },
        }}
      >
        <Row
          gapPx={8}
          style={{ layout: { height: px(BAR), padding: insets(0, 8, 0, 12), flexShrink: 0 } }}
        >
          {controls && (
            <WindowControls
              {...controls}
              onClose={() => ask('window', undefined, () => controls.onClose?.())}
            />
          )}
          <Row
            gapPx={4}
            role="tablist"
            justify={tabs.length === 1 ? 'center' : 'start'}
            style={{ layout: { flexGrow: 1, flexShrink: 1, minWidth: px(0) } }}
          >
            {tabs.length === 1 && tab ? (
              <TabName tab={tab} home={session.port.home} />
            ) : (
              tabs.map((one) => (
                <TabButton
                  key={one.id}
                  tab={one}
                  home={session.port.home}
                  active={one.id === active}
                  onChoose={() => own.choose(one.id)}
                  onClose={() => closeTab(one.id)}
                />
              ))
            )}
          </Row>
          <Tools>
            <Tool
              label="Find"
              icon="search"
              on={shown === 'search'}
              action={() => show((now) => (now === 'search' ? null : 'search'))}
            />
            <Tool label="New Tab" icon="plus" action={() => void own.addBeside()} />
          </Tools>
        </Row>
        {tab && shown === 'search' && (
          <SearchBar
            key={tab.id}
            screen={tab.screen}
            onClose={() => {
              show(null);
              console.current?.focus();
            }}
          />
        )}
        <Box style={{ layout: { flexGrow: 1, minHeight: px(0), position: 'relative' } }}>
          <Box style={{ layout: { position: 'absolute', inset: insets(0) } }}>
            {tab && (
              <TabScreen
                key={tab.id}
                tab={tab}
                window={own}
                actions={actions}
                palette={palette}
                handle={console}
              />
            )}
          </Box>
        </Box>
        {shown === 'settings' && <TerminalSettings session={session} onClose={() => show(null)} />}
        {ending && (
          <EndDialog
            names={ending.names}
            what={ending.what}
            onDone={(end) => {
              setEnding(null);
              if (end) ending.act();
            }}
          />
        )}
      </Box>
    </KgxUiThemeScope>
  );
}
