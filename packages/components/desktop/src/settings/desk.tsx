/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { ExtensionList } from '../programs/media/sharing/targets.js';
import { px } from '@kgx/ir';
import { Button, Picker, Row, Section, Slider, Toggle, LabeledContent } from '@kgx/ui';
import type { AppEntry } from '../core/ports.js';
import { useTranslation, type Message, useLocalize } from '../locale/i18n.js';
import type { PageProps } from '../programs/settings.js';
import { APPS_VIEWS, type AppsView } from '../system/apps.js';
import {
  CORNER_ACTIONS,
  CORNER_KEYS,
  CORNERS,
  type Corner,
  type CornerAction,
  type CornerKey,
  type CornerWish,
  type DeskWishes,
} from '../system/desk.js';

const PLACES: Readonly<Record<Corner, Message>> = {
  topLeft: 'cornerTopLeft',
  topRight: 'cornerTopRight',
  bottomLeft: 'cornerBottomLeft',
  bottomRight: 'cornerBottomRight',
};
const ACTIONS: Readonly<Record<CornerAction, Message>> = {
  none: 'cornerNone',
  overview: 'cornerOverview',
  'app-windows': 'cornerWindows',
  'show-desktop': 'cornerDesktop',
  notifications: 'cornerNotifications',
  launchpad: 'Apps',
  'quick-note': 'cornerNote',
  'screen-saver': 'cornerSaver',
  lock: 'cornerLock',
  'display-sleep': 'cornerSleep',
};
const VIEWS: Readonly<Record<AppsView, Message>> = {
  apps: 'appsPanel',
  launchpad: 'appsScreen',
};
const SIGNS = { super: '⌘', shift: '⇧', alt: '⌥', ctrl: '⌃' } as const;

const deskOf = ({ state, change }: PageProps) => ({
  desk: state.wishes.desk,
  set: (next: Partial<DeskWishes>): void =>
    change({ wishes: { desk: { ...state.wishes.desk, ...next } } }),
});

/** What a press on the wallpaper and the corners of the screen do. */
export function DeskGestures(props: PageProps) {
  const t = useTranslation();
  const { desk, set } = deskOf(props);
  const corner = (at: Corner, next: Partial<CornerWish>): void =>
    set({ corners: { ...desk.corners, [at]: { ...desk.corners[at], ...next } } });
  return (
    <>
      <Section header={t('Show on Desktop')}>
        <Toggle
          label={t('Files and folders')}
          isOn={desk.showFiles}
          onIsOnChange={(showFiles) => set({ showFiles })}
        />
        <Toggle
          label={t('Hard disks')}
          isOn={desk.showDrives}
          onIsOnChange={(showDrives) => set({ showDrives })}
        />
        <Toggle
          label={t('External disks')}
          isOn={desk.showExternal}
          onIsOnChange={(showExternal) => set({ showExternal })}
        />
        <Toggle
          label={t('Connected servers')}
          isOn={desk.showServers}
          onIsOnChange={(showServers) => set({ showServers })}
        />
        <Slider
          label={t('Icon size')}
          min={36}
          max={96}
          step={4}
          value={desk.iconSize}
          onChange={(iconSize) => set({ iconSize })}
        />
      </Section>
      <Section footer={t('appsHint')}>
        <Picker<AppsView>
          label={t('appsView')}
          selection={desk.appsView}
          options={APPS_VIEWS.map((value) => ({ value, label: t(VIEWS[value]) }))}
          onSelectionChange={(appsView) => set({ appsView })}
        />
      </Section>
      <Section>
        <Toggle
          label={t('revealDesktop')}
          isOn={desk.reveal}
          onIsOnChange={(reveal) => set({ reveal })}
        />
      </Section>
      <Section header={t('hotCorners')} footer={t('cornersHint')}>
        {CORNERS.map((at) => (
          <LabeledContent key={at} label={t(PLACES[at])}>
            <Row gapPx={8}>
              {desk.corners[at].action !== 'none' && (
                <Picker<CornerKey>
                  aria-label={`${t(PLACES[at])}: ${t('cornerKey')}`}
                  selection={desk.corners[at].key}
                  options={CORNER_KEYS.map((key) => ({
                    value: key,
                    label: key === 'none' ? t('keyNone') : SIGNS[key],
                  }))}
                  onSelectionChange={(key) => corner(at, { key })}
                  style={{ layout: { width: px(118) } }}
                />
              )}
              <Picker<CornerAction>
                aria-label={t(PLACES[at])}
                selection={desk.corners[at].action}
                options={CORNER_ACTIONS.map((action) => ({
                  value: action,
                  label: t(ACTIONS[action]),
                }))}
                onSelectionChange={(action) => corner(at, { action })}
                style={{ layout: { width: px(200) } }}
              />
            </Row>
          </LabeledContent>
        ))}
      </Section>
    </>
  );
}

/** The programs that open with the desktop. */
export function LoginItems({ apps, ...props }: PageProps & { readonly apps: readonly AppEntry[] }) {
  const localize = useLocalize();
  const t = useTranslation();
  const { desk, set } = deskOf(props);
  const [by, setBy] = React.useState<'app' | 'category'>('category');
  const [shown, show] = React.useState(false);
  return (
    <>
      <Section header={t('items')} footer={t('loginHint')}>
        {apps.map(({ id, name }) => (
          <Toggle
            key={id}
            label={localize(name)}
            isOn={desk.login.includes(id)}
            onIsOnChange={(on) =>
              set({ login: on ? [...desk.login, id] : desk.login.filter((other) => other !== id) })
            }
          />
        ))}
      </Section>
      <Section header={localize('Extensions')}>
        <Picker
          selection={by}
          options={[
            { value: 'app', label: localize('By App') },
            { value: 'category', label: localize('By Category') },
          ]}
          onSelectionChange={setBy}
        />
        {by === 'category' && (
          <LabeledContent label={localize('Sharing')}>
            <Button size="sm" onClick={() => show(!shown)}>
              {localize(shown ? 'Done' : 'Edit Extensions…')}
            </Button>
          </LabeledContent>
        )}
        {(shown || by === 'app') && (
          <ExtensionList
            byApp={by === 'app'}
            disabled={desk.disabledShares}
            change={(disabledShares) => set({ disabledShares })}
          />
        )}
      </Section>
    </>
  );
}
