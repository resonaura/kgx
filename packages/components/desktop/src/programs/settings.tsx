/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, pct, px } from '@kgx/ir';
import type { DesktopSettings } from '@kgx/spaces';
import {
  Box,
  Button,
  Form,
  LabeledContent,
  Picker,
  Row,
  Section,
  SidebarLayout,
  Slider,
  Text,
  TextInput,
  Toggle,
  WindowControls,
  WINDOW_HEADER_HEIGHT,
  WINDOW_LIGHTS_INSET,
} from '@kgx/ui';
import type { WidgetStyleMode } from '../widgets/sdk/types.js';
import type { SettingsPort, SettingsState } from '../core/settings.js';
import { createValue, type Value } from '../core/value.js';
import { BARE, useBackdrop } from './files.js';
import { SearchPage } from './finding.js';
import type { ProgramWindow, SettingsHost } from './host.js';
import { KeyboardPage } from './keyboard.js';
import { Appearance, CaretPage, GlassPage } from './looks.js';
import { WallpaperPage } from './wallpaper/index.js';

const PAGES = [
  { id: 'Appearance', label: 'Appearance', icon: 'palette' },
  { id: 'Wallpaper', label: 'Wallpaper', icon: 'image' },
  { id: 'Glass', label: 'Liquid Glass', icon: 'layers' },
  { id: 'Caret', label: 'Text Caret', icon: 'pencil' },
  { id: 'Keyboard', label: 'Keyboard', icon: 'keyboard' },
  { id: 'Dock', label: 'Desktop & Dock', icon: 'layout-grid' },
  { id: 'Windows', label: 'Desktops & Windows', icon: 'app-window' },
  { id: 'Notifications', label: 'Notifications', icon: 'info' },
  { id: 'Search', label: 'Search', icon: 'search' },
] as const;

export const FIRST_PAGE = 'Appearance';
const SIDEBAR = 210;

/** A page that whoever runs the shell adds to its settings. */
export interface SettingsPage {
  readonly id: string;
  readonly label: string;
  readonly icon: (typeof PAGES)[number]['icon'] | 'monitor';
  readonly content: React.ReactNode;
}

export interface PageProps {
  readonly state: SettingsState;
  readonly change: SettingsPort['change'];
}

function DockPage({ state, change }: PageProps) {
  const { dock, widgets } = state.wishes;
  const set = (next: Partial<typeof dock>): void =>
    change({ wishes: { dock: { ...dock, ...next } } });
  const setWidgets = (next: Partial<typeof widgets>): void =>
    change({ wishes: { widgets: { ...widgets, ...next } } });
  return (
    <>
      <Section header="Dock">
        <Slider
          label="Size"
          min={32}
          max={88}
          value={dock.tile}
          onChange={(tile) => set({ tile: Math.round(tile) })}
        />
        <Slider
          label="Magnification"
          min={1}
          max={2.4}
          step={0.1}
          value={dock.magnification}
          onChange={(magnification) => set({ magnification })}
        />
        <Toggle
          label="Automatically hide and show the Dock"
          isOn={dock.autoHide}
          onIsOnChange={(autoHide) => set({ autoHide })}
        />
      </Section>
      <Section
        header="Widgets"
        footer="In Automatic mode, desktop widgets fade into a wallpaper-tinted monochrome glass look while an app window is focused."
      >
        <Toggle
          label="Show Widgets on Desktop"
          isOn={widgets.showOnDesktop}
          onIsOnChange={(showOnDesktop) => setWidgets({ showOnDesktop })}
        />
        <Toggle
          label="Show Widgets in Stage Manager / Windowed Mode"
          isOn={widgets.showInWindowedMode}
          isDisabled={!widgets.showOnDesktop}
          onIsOnChange={(showInWindowedMode) => setWidgets({ showInWindowedMode })}
        />
        <Picker<WidgetStyleMode>
          label="Dim widgets on desktop"
          selection={widgets.style}
          options={[
            { value: 'automatic', label: 'Automatically' },
            { value: 'monochrome', label: 'Always' },
            { value: 'fullColor', label: 'Never' },
          ]}
          onSelectionChange={(style) => setWidgets({ style })}
        />
      </Section>
    </>
  );
}

function Windows({ state: { spaces: settings, desktop }, change }: PageProps) {
  const set = (next: Partial<DesktopSettings>): void => change({ spaces: next });
  return (
    <>
      <Section header="Windows">
        <Toggle
          label="Drag windows to the sides of the screen to arrange them"
          isOn={settings.edges}
          onIsOnChange={(edges) => set({ edges })}
        />
        <Toggle
          label="Windows stop at others and at the sides"
          isOn={settings.magnetic}
          onIsOnChange={(magnetic) => set({ magnetic })}
        />
        <Slider
          label="Margin of arranged windows"
          min={0}
          max={24}
          step={2}
          value={settings.gap}
          onChange={(gap) => set({ gap })}
        />
      </Section>
      <Section header="This Desktop">
        <Toggle
          label="Tile the windows"
          isOn={desktop.tiled}
          isDisabled={desktop.full}
          onIsOnChange={(tiled) => change({ desktop: { tiled } })}
        />
        <LabeledContent label="Name">
          <TextInput
            ariaLabel="Name of This Desktop"
            value={desktop.name}
            placeholder="Desktop"
            onChange={(name) => change({ desktop: { name } })}
            style={{ layout: { width: px(160) } }}
          />
        </LabeledContent>
      </Section>
      <Section header="Desktops">
        <Toggle
          label="Each screen has its own desktops"
          isOn={settings.separate}
          onIsOnChange={(separate) => set({ separate })}
        />
        <Toggle
          label="Go to the desktop of a program with its windows"
          isOn={settings.follow}
          onIsOnChange={(follow) => set({ follow })}
        />
      </Section>
    </>
  );
}

function Notifications({ state, change, notify }: PageProps & Pick<SettingsHost, 'notify'>) {
  return (
    <Section>
      <Toggle
        label="Focus"
        description="Notifications wait in the Notification Center."
        isOn={state.wishes.quiet}
        onIsOnChange={(quiet) => change({ wishes: { quiet } })}
      />
      <LabeledContent label="Try one">
        <Button size="sm" onClick={notify}>
          Send
        </Button>
      </LabeledContent>
    </Section>
  );
}

/** The settings of the shell. It may run in the shell's page or in a process of its own. */
export function SettingsApp({
  window,
  settings,
  notify,
  keepKey,
  wallpapers,
  more = [],
  page: shown,
}: SettingsHost & {
  readonly window: ProgramWindow;
  /** The page that is open, for one who can ask for another from outside. */
  readonly page?: Value<string>;
  readonly more?: readonly SettingsPage[];
}): React.ReactElement {
  const { controls } = window;
  useBackdrop(window, SIDEBAR);
  const state = React.useSyncExternalStore(settings.subscribe, settings.state, settings.state);
  const props: PageProps = { state, change: settings.change };
  const [own] = React.useState(() => createValue<string>(FIRST_PAGE));
  const at = shown ?? own;
  const wanted = React.useSyncExternalStore(at.subscribe, at.state, at.state);
  const pages = [...PAGES, ...more.map(({ id, label, icon }) => ({ id, label, icon }))];
  const page = pages.some(({ id }) => id === wanted) ? wanted : FIRST_PAGE;
  const title = pages.find((entry) => entry.id === page)?.label ?? page;
  return (
    <SidebarLayout
      style={BARE}
      sidebar={{
        width: SIDEBAR,
        backdrop: window.backdrop !== undefined,
        header: controls ? <WindowControls {...controls} /> : <Box />,
        sections: [{ items: pages }],
        selection: page,
        onSelectionChange: (next) => at.set(() => next),
      }}
      toolbar={(trigger) => (
        <Row
          gapPx={8}
          style={{
            layout: {
              height: px(WINDOW_HEADER_HEIGHT),
              padding: insets(0, 20, 0, WINDOW_LIGHTS_INSET),
              flexShrink: 0,
            },
          }}
        >
          {trigger && controls && <WindowControls {...controls} />}
          {trigger}
          <Text tone="primary" size={15} weight={600}>
            {title}
          </Text>
        </Row>
      )}
    >
      <Box
        style={{
          layout: {
            flexGrow: 1,
            minHeight: px(0),
            overflow: 'auto',
            padding: insets(0, 20, 20, 20),
          },
        }}
      >
        <Form formStyle="grouped" style={{ layout: { width: pct(100), gap: px(10) } }}>
          {page === 'Appearance' && (
            <Appearance {...props} onOpenPage={(next) => at.set(() => next)} />
          )}
          {page === 'Wallpaper' && <WallpaperPage {...props} wallpapers={wallpapers} />}
          {page === 'Glass' && <GlassPage {...props} />}
          {page === 'Caret' && <CaretPage {...props} />}
          {page === 'Keyboard' && <KeyboardPage {...props} />}
          {page === 'Dock' && <DockPage {...props} />}
          {page === 'Windows' && <Windows {...props} />}
          {page === 'Notifications' && <Notifications {...props} notify={notify} />}
          {page === 'Search' && <SearchPage {...props} keepKey={keepKey} />}
          {more.find((entry) => entry.id === page)?.content}
        </Form>
      </Box>
    </SidebarLayout>
  );
}
