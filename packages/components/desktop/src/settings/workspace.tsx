/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DockSide } from '@kgx/shell';
import { DOCK_SIDES } from '../system/desk.js';
import { useTranslation, type Message } from '../locale/i18n.js';
import { px } from '@kgx/ir';
import * as React from 'react';
import { Section, Button, Toggle, Slider, Picker, LabeledContent, TextInput } from '@kgx/ui';
import type { DesktopSettings } from '@kgx/spaces';
import type { WidgetStyleMode } from '../widgets/sdk/types.js';
import type { SettingsHost } from '../programs/host.js';
import type { PageProps } from '../programs/settings.js';
const SIDES: Readonly<Record<DockSide, Message>> = {
  left: 'dockLeft',
  bottom: 'dockBottom',
  right: 'dockRight',
};

export function DockPage({ state, change }: PageProps) {
  const t = useTranslation();

  const { dock, widgets } = state.wishes;
  const set = (next: Partial<typeof dock>): void =>
    change({ wishes: { dock: { ...dock, ...next } } });
  const setWidgets = (next: Partial<typeof widgets>): void =>
    change({ wishes: { widgets: { ...widgets, ...next } } });
  return (
    <>
      <Section header={t('Dock')}>
        <Picker<DockSide>
          label={t('dockPosition')}
          selection={dock.side}
          options={DOCK_SIDES.map((side) => ({ value: side, label: t(SIDES[side]) }))}
          onSelectionChange={(side) => set({ side })}
        />
        <Slider
          label={t('Size')}
          min={32}
          max={88}
          value={dock.tile}
          onChange={(tile) => set({ tile: Math.round(tile) })}
        />
        <Slider
          label={t('Magnification')}
          min={1}
          max={2.4}
          step={0.1}
          value={dock.magnification}
          onChange={(magnification) => set({ magnification })}
        />
        <Toggle
          label={t('Automatically hide and show the Dock')}
          isOn={dock.autoHide}
          onIsOnChange={(autoHide) => set({ autoHide })}
        />
      </Section>
      <Section
        header={t('Widgets')}
        footer={t(
          'In Automatic mode, desktop widgets fade into a wallpaper-tinted monochrome glass look while an app window is focused.',
        )}
      >
        <Toggle
          label={t('Show Widgets on Desktop')}
          isOn={widgets.showOnDesktop}
          onIsOnChange={(showOnDesktop) => setWidgets({ showOnDesktop })}
        />
        <Toggle
          label={t('Show Widgets in Stage Manager / Windowed Mode')}
          isOn={widgets.showInWindowedMode}
          isDisabled={!widgets.showOnDesktop}
          onIsOnChange={(showInWindowedMode) => setWidgets({ showInWindowedMode })}
        />
        <Picker<WidgetStyleMode>
          label={t('Dim widgets on desktop')}
          selection={widgets.style}
          options={[
            { value: 'automatic', label: t('Automatically') },
            { value: 'monochrome', label: t('Always') },
            { value: 'fullColor', label: t('Never') },
          ]}
          onSelectionChange={(style) => setWidgets({ style })}
        />
      </Section>
    </>
  );
}

export function Windows({ state: { spaces: settings, desktop, wishes }, change }: PageProps) {
  const t = useTranslation();

  const set = (next: Partial<DesktopSettings>): void => change({ spaces: next });
  return (
    <>
      <Section
        header={t('Windows')}
        footer={t(
          'When enabled, third-party Linux applications use YuzuOS system title bars instead of client-drawn frames. Built-in YuzuOS apps always keep their unified header.',
        )}
      >
        <Toggle
          label={t('Use YuzuOS system frames for third-party apps')}
          isOn={wishes.windowDecorations === 'system'}
          onIsOnChange={(on) =>
            change({ wishes: { windowDecorations: on ? 'system' : 'automatic' } })
          }
        />
        <Toggle
          label={t('Drag windows to the sides of the screen to arrange them')}
          isOn={settings.edges}
          onIsOnChange={(edges) => set({ edges })}
        />
        <Toggle
          label={t('Drag windows to the menu bar to fill the screen')}
          isOn={settings.bar}
          onIsOnChange={(bar) => set({ bar })}
        />
        <Toggle
          label={t('Hold Option while dragging to choose a part of the screen')}
          isOn={settings.held}
          onIsOnChange={(held) => set({ held })}
        />
        <Toggle
          label={t('Windows stop at others and at the sides')}
          isOn={settings.magnetic}
          onIsOnChange={(magnetic) => set({ magnetic })}
        />
        <Slider
          label={t('Margin of arranged windows')}
          min={0}
          max={24}
          step={2}
          value={settings.gap}
          onChange={(gap) => set({ gap })}
        />
      </Section>
      <Section header={t('This Desktop')}>
        <Toggle
          label={t('Tile the windows')}
          isOn={desktop.tiled}
          isDisabled={desktop.full}
          onIsOnChange={(tiled) => change({ desktop: { tiled } })}
        />
        <LabeledContent label={t('Name')}>
          <TextInput
            ariaLabel={t('desktopName')}
            value={desktop.name}
            placeholder={t('Desktop')}
            onChange={(name) => change({ desktop: { name } })}
            style={{ layout: { width: px(160) } }}
          />
        </LabeledContent>
      </Section>
      <Section header={t('Desktops')}>
        <Toggle
          label={t('Each screen has its own desktops')}
          isOn={settings.separate}
          onIsOnChange={(separate) => set({ separate })}
        />
        <Toggle
          label={t('Go to the desktop of a program with its windows')}
          isOn={settings.follow}
          onIsOnChange={(follow) => set({ follow })}
        />
      </Section>
    </>
  );
}

export function Notifications({ state, change, notify }: PageProps & Pick<SettingsHost, 'notify'>) {
  const t = useTranslation();

  return (
    <Section>
      <Toggle
        label={t('Focus')}
        description={t('focusHint')}
        isOn={state.wishes.quiet}
        onIsOnChange={(quiet) => change({ wishes: { quiet } })}
      />
      <LabeledContent label={t('Try one')}>
        <Button size="sm" onClick={notify}>
          {t('Send')}
        </Button>
      </LabeledContent>
    </Section>
  );
}
