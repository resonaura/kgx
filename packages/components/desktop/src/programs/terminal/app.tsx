/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { VolumeIcon } from '../media/art/volume.js';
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
  Button,
  ContextMenu,
  FolderIcon,
  KgxIcon,
  KgxUiThemeScope,
  Row,
  SegmentedControl,
  Text,
  useKeyStyle,
  useKgxUi,
  WindowControls,
} from '@kgx/ui';
import type { ProgramWindow } from '../host.js';
import { isDark, paletteOf } from './colours.js';
import { EndDialog, TerminalSettings, useTerminalWishes } from './dialogs.js';
import { screenMenu, windowKey, type TerminalActions } from './menus.js';
import { SearchBar } from './search.js';
import type { Shown, Tab, TerminalWindow } from './session.js';
import { useTranslation, useLocalize, localizeMenu } from '../../locale/i18n.js';

const TITLE = 40;
const CLEAR = rgba(0, 0, 0, 0);

const useTab = ({ state }: Tab) =>
  React.useSyncExternalStore(state.subscribe, state.state, state.state);

/** The last part of a folder, with the home of the person as `~`. */
function folderName(folder: string, home: string | undefined, volume = 'Yuzu HD'): string {
  if (folder === '/') return volume;
  if (folder === home) return '~';
  return folder.slice(folder.lastIndexOf('/') + 1) || '/';
}

function TabName({
  tab,
  home,
  volume,
}: {
  readonly volume: string;
  readonly tab: Tab;
  readonly home: string | undefined;
}) {
  const { title, folder, rang } = useTab(tab);
  const name = title || (folder === undefined ? 'Terminal' : folderName(folder, home, volume));
  return (
    <Text size={12.5} style={{ typography: { truncate: true } }}>
      {rang ? `● ${name}` : name}
    </Text>
  );
}

/** Where the shell is, what runs in it, and how many letters fit. */
function WindowTitle({
  tab,
  home,
  volume,
}: {
  readonly volume: string;
  readonly tab: Tab;
  readonly home: string | undefined;
}) {
  const { title, folder } = useTab(tab);
  const { screen } = tab;
  const size = React.useSyncExternalStore(
    screen.subscribe,
    () => `${screen.term.cols}×${screen.term.rows}`,
  );
  const place = folder === undefined ? undefined : folderName(folder, home, volume);
  const parts = [place, title === place ? undefined : title, size].filter(Boolean);
  return (
    <Row gapPx={5} style={{ layout: { flexGrow: 1, flexShrink: 1, minWidth: px(0) } }}>
      {folder === '/' ? <VolumeIcon design="system" size={17} /> : <FolderIcon size={17} filled />}
      <Text size={12.5} weight={600} tone="secondary" style={{ typography: { truncate: true } }}>
        {parts.join(' — ')}
      </Text>
    </Row>
  );
}

function TabScreen({
  tab,
  window,
  actions,
  palette,
  handle,
  active,
  free,
}: {
  readonly tab: Tab;
  readonly window: TerminalWindow;
  readonly actions: TerminalActions;
  readonly palette: TerminalPalette;
  readonly handle: React.Ref<ConsoleHandle>;
  /** The window is the one in use. */
  readonly active: boolean;
  /** Nothing else in the window wants the keys. */
  readonly free: boolean;
}) {
  const t = useTranslation();
  const localize = useLocalize();
  const { session } = window;
  const style = useKeyStyle();
  const wishes = useTerminalWishes(session);
  const { screen } = tab;
  const mouse = React.useSyncExternalStore(screen.subscribe, () => screen.state().mouse);
  // The menu has another look when a text is chosen.
  React.useSyncExternalStore(screen.subscribe, () => screen.state().chosen.some(Boolean));
  return (
    <ContextMenu
      aria-label={t('Terminal')}
      disabled={mouse}
      items={localizeMenu(screenMenu(window, style), localize)}
      style={{ layout: { width: pct(100), height: pct(100) } }}
    >
      <Console
        screen={screen}
        palette={palette}
        label={t('Terminal')}
        handle={handle}
        size={wishes.size}
        shape={wishes.caret}
        boldBright={wishes.boldBright}
        {...(wishes.altIsMeta === undefined ? {} : { altIsMeta: wishes.altIsMeta })}
        autoFocus={free}
        active={active}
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
  const t = useTranslation();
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
    session.tell = t;
    return () => {
      if (own.view === view) own.view = null;
      if (session.front === own) session.front = null;
    };
  }, [own, session, t]);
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
  const { backdrop, width, height } = window;
  const { ground: under, cover } = wishes;
  React.useLayoutEffect(() => {
    if (under === 'solid') backdrop?.([]);
    else backdrop?.([{ x: 0, y: 0, width, height }], under);
  }, [backdrop, width, height, under]);
  const through = backdrop !== undefined && under !== 'solid';
  const ground = parseColorInput(background, CLEAR);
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
          material: new SolidMaterial(
            through && ground.kind === 'rgba' ? { ...ground, a: cover } : ground,
          ),
          typography: { color: parseColorInput(foreground, CLEAR) },
        }}
      >
        <Box
          onPointerDownEvent={() => {
            // A press on the title leaves the keyboard with the shell.
            if (!over && shown === null) setTimeout(() => console.current?.focus(), 0);
          }}
          style={{
            layout: { flexShrink: 0, padding: insets(0, 8, 8, 8) },
            material: new SolidMaterial(colorToken('textPrimary', 0.09)),
          }}
        >
          <Row gapPx={12} style={{ layout: { height: px(TITLE), padding: insets(0, 5) } }}>
            {controls && (
              <WindowControls
                {...controls}
                onClose={() => ask('window', undefined, () => controls.onClose?.())}
              />
            )}
            {tab && (
              <WindowTitle
                tab={tab}
                home={session.port.home}
                volume={session.port.systemVolume ?? 'Yuzu HD'}
              />
            )}
          </Row>
          <Row gapPx={6}>
            <Box style={{ layout: { flexGrow: 1, flexShrink: 1, minWidth: px(0) } }}>
              <SegmentedControl
                aria-label={t('Tabs')}
                purpose="tabs"
                even
                size="sm"
                value={String(active)}
                onChange={(id) => own.choose(Number(id))}
                onDelete={(id) => closeTab(Number(id))}
                deleteLabel="Close Tab"
                items={tabs.map((one) => ({
                  value: String(one.id),
                  label: (
                    <TabName
                      tab={one}
                      home={session.port.home}
                      volume={session.port.systemVolume ?? 'Yuzu HD'}
                    />
                  ),
                }))}
              />
            </Box>
            <Button
              variant="glass"
              size="sm"
              icon={<KgxIcon name="plus" size={15} />}
              aria-label={t('New Tab')}
              title={t('New Tab')}
              onPress={() => void own.addBeside()}
              style={{ corners: corners(999, 'round') }}
            />
          </Row>
        </Box>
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
                active={controls?.active !== false}
                free={shown === null && ending === null}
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
