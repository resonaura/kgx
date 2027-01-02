/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { AddDisplay, DemoNetwork } from '../cast/panels.js';
import { AirPlayReceiverPage } from '../cast/receiver.js';
import { NearbySettingsSection } from '../nearby/chrome.js';
import type { NearbyPort } from '../nearby/port.js';
import * as React from 'react';
import { insets, pct, px } from '@kgx/ir';
import { DockPage, Windows, Notifications } from '../settings/workspace.js';
import {
  Box,
  HistoryButtons,
  SearchField,
  Pressable,
  Stack,
  Modal,
  type SemanticIconName,
  Button,
  Form,
  Picker,
  Row,
  SidebarLayout,
  Text,
  WindowControls,
  WINDOW_HEADER_HEIGHT,
  WINDOW_LIGHTS_INSET,
} from '@kgx/ui';

import type { SettingsPort, SettingsState } from '../core/settings.js';
import { createValue, type Value } from '../core/value.js';
import { BARE, useBackdrop } from './files.js';
import { SearchPage } from './finding.js';
import type { ProgramWindow, SettingsHost } from './host.js';
import { LockScreenSettings } from '../lock/settings.js';
import { KeyboardPage } from './keyboard.js';
import { Appearance, CaretPage } from './looks.js';
import { WallpaperPage } from './wallpaper/index.js';

import { DateTime, LanguageRegion } from '../settings/time.js';
import {
  General,
  groups,
  isRoute,
  matches,
  nested,
  parent,
  routes,
  Tile,
} from '../settings/navigation.js';
import { MenuSettings, Sources } from '../settings/menu.js';
import { DeskGestures, LoginItems } from '../settings/desk.js';
import { ColorFilters, NightShift } from '../settings/sight.js';
import { DisplaysArrangement } from '../displays/page.js';
import { BluetoothPage } from '../bluetooth/page.js';
import { NetworkPage } from '../wireless/network.js';
import { WifiPage } from '../wireless/page.js';
import { Brightness, Other, SoundPage, type AudioPorts } from '../settings/devices.js';
import { MousePage, TrackpadPage } from '../settings/pointer.js';
import { WhisperSettingsSection } from '../settings/whisper.js';
import { PrivacySecurityPage, type PrivacyPorts } from '../settings/privacy/index.js';
import { SoftwareUpdatePage } from '../settings/software-update/page.js';
import type { SoftwareUpdatePort } from './app-store/types.js';
import { useTranslation, isMessage } from '../locale/i18n.js';
import { SystemTimeLocaleProvider } from '../locale/system.js';
import { ClockAppearanceCustomizer, useTimeLabel } from '../lock/settings.js';
import { TIMES } from '../lock/preferences.js';
import { UserAvatar } from '../lock/avatar.js';
import { AccountPage, PeoplePage } from '../settings/account/page.js';
import type { PeoplePort, PeopleState } from '../settings/account/people.js';
import { AppleIntegration } from '../settings/apple.js';
import { FocusPage } from '../settings/focus.js';
import { BatteryPage } from '../settings/battery.js';
import type { AppleAccount } from './sync/index.js';
import type { ContinuityPort, FocusPort } from '../continuity/types.js';
import { speaksWithApple } from '../system/apple.js';
import { usePort } from '../view/context.js';
import type { BatteryPort, DesktopPorts, DisplayPort } from '../core/ports.js';
export const FIRST_PAGE = 'General';
export interface SettingsPage {
  readonly id: string;
  readonly label: string;
  readonly icon: SemanticIconName;
  readonly content?: React.ReactNode;
  /** The page that has it stands for the people of the computer too. */
  readonly people?: PeoplePort;
}
export interface PageProps {
  readonly state: SettingsState;
  readonly change: SettingsPort['change'];
  readonly applyTimeLocale?: SettingsPort['applyTimeLocale'];
}

const NOBODY: PeoplePort = {
  ...createValue<PeopleState>({ me: { name: 'Yuzu', id: 'yuzu' }, others: [] }),
  rename: async () => undefined,
  setPicture: async () => undefined,
  changePassword: async () => undefined,
  verify: async () => false,
};
function Profile({ people, go }: { people?: PeoplePort; go: (id: string) => void }) {
  const t = useTranslation();
  const { me } = usePort(people ?? NOBODY);
  return (
    <Pressable
      ariaLabel={t('Account')}
      onActivate={() => go(people ? 'Account' : 'Users & Groups')}
      style={{ layout: { padding: insets(6, 5) } }}
    >
      <Row gapPx={8}>
        <UserAvatar account={me} size="profile" />
        <Stack gapPx={1} style={{ layout: { flexShrink: 1, minWidth: px(0) } }}>
          <Text weight={600} size={13} style={{ typography: { truncate: true } }}>
            {me.name}
          </Text>
          <Text tone="secondary" size={11}>
            {t('account')}
          </Text>
        </Stack>
      </Row>
    </Pressable>
  );
}

type HostProps = SettingsHost & {
  window: ProgramWindow;
  page?: Value<string>;
  more?: readonly SettingsPage[];
  ports?: DesktopPorts;
  audio?: AudioPorts;
  /** `null` where the computer has none, and nothing while that is not known. */
  battery?: BatteryPort | null;
  display?: DisplayPort;
  privacy?: PrivacyPorts;
  softwareUpdates?: SoftwareUpdatePort;
  people?: PeoplePort;
  nearby?: NearbyPort;
  focus?: FocusPort;
  continuity?: ContinuityPort;
  /** Left out where nothing reaches Apple. */
  appleAccount?: AppleAccount;
};
export function SettingsApp(props: HostProps) {
  const state = React.useSyncExternalStore(
    props.settings.subscribe,
    props.settings.state,
    props.settings.state,
  );
  return (
    <SystemTimeLocaleProvider value={state.wishes.timeLocale}>
      <SettingsWindow {...props} state={state} />
    </SystemTimeLocaleProvider>
  );
}
function SettingsWindow({
  window,
  appleAccount,
  settings,
  notify,
  keepKey,
  wallpapers,
  shortcuts,
  more = [],
  page: shown,
  ports,
  audio = ports,
  copy,
  wifi = ports?.wifi,
  bluetooth = ports?.bluetooth,
  displays = ports?.displays,
  battery = ports?.battery,
  display = ports?.display,
  privacy = ports?.privacy ? { ...ports, privacy: ports.privacy } : undefined,
  softwareUpdates = ports?.softwareUpdates,
  people = more.find((p) => p.people)?.people,
  nearby = ports?.nearby,
  focus = ports?.focus,
  continuity = ports?.continuity,
  state,
}: HostProps & { state: SettingsState }) {
  const t = useTranslation();
  const timeLabel = useTimeLabel();
  const { controls } = window;
  const { wishes: w } = state;
  const sidebar = w.options.sidebar === 'large' ? 249 : w.options.sidebar === 'small' ? 190 : 210;
  useBackdrop(window, sidebar);
  const props: PageProps = {
    state,
    change: settings.change,
    applyTimeLocale: settings.applyTimeLocale,
  };
  const [own] = React.useState(() => createValue<string>(FIRST_PAGE));
  const at = shown ?? own;
  const wanted = React.useSyncExternalStore(at.subscribe, at.state, at.state);
  const [query, search] = React.useState('');
  const [history, remember] = React.useState({ items: [wanted], index: 0 });
  const [sheet, show] = React.useState<string>();
  const go = (id: string) => {
    search('');
    show(nested.some((n) => n === id) ? id : undefined);
    at.set(() => id);
  };
  if (history.items[history.index] !== wanted)
    remember({
      items: [...history.items.slice(0, history.index + 1), wanted],
      index: history.index + 1,
    });
  const travel = (n: number) => {
    const index = history.index + n;
    const id = history.items[index];
    if (id) {
      remember({ ...history, index });
      go(id);
    }
  };
  const extra = more.find((p) => p.id === wanted);
  const page = isRoute(wanted) ? wanted : extra ? wanted : FIRST_PAGE;
  const active = parent(page);
  const title = (id: string) =>
    isMessage(id) ? t(id) : (more.find((p) => p.id === id)?.label ?? id);
  const all = [...routes, ...more.filter((p) => !isRoute(p.id)).map((p) => p.id)];
  const item = (id: string) => ({
    id,
    label: title(id),
    icon: isRoute(id) ? <Tile id={id} /> : more.find((p) => p.id === id)?.icon,
  });
  const results = all.filter((id) =>
    isRoute(id)
      ? matches(id, query, state.wishes.timeLocale.preferredLanguages)
      : title(id).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  const sections = query.trim()
    ? [{ items: results.map(item) }]
    : [
        ...groups.map((g) => ({ items: g.map(item) })),
        {
          items: ['Caret', 'Windows', ...more.filter((p) => !isRoute(p.id)).map((p) => p.id)].map(
            item,
          ),
        },
      ];
  const details = { ...props, go, page };
  const lock = w.lock;
  const update = (patch: Partial<typeof lock>) =>
    settings.change({ wishes: { lock: { ...lock, ...patch } } });
  const preview = state.canLock ? () => settings.change({ previewLock: true }) : undefined;
  return (
    <SidebarLayout
      style={BARE}
      sidebar={{
        width: sidebar,
        backdrop: window.backdrop !== undefined,
        ariaLabel: t('settings'),
        header: controls ? <WindowControls {...controls} /> : <Box />,
        beforeItems: (
          <Stack gapPx={6} style={{ layout: { margin: insets(6, 0, 12, 0), flexShrink: 0 } }}>
            <SearchField
              fullWidth
              aria-label={t('search')}
              value={query}
              placeholder={t('search')}
              onChange={search}
              onSubmit={() => {
                if (query.trim() && results[0]) go(results[0]);
              }}
            />
            {!query.trim() ? (
              <Profile people={people} go={go} />
            ) : !results.length ? (
              <Text tone="secondary">{t('noResults')}</Text>
            ) : null}
          </Stack>
        ),
        sections,
        selection: active,
        onSelectionChange: go,
      }}
      toolbar={(trigger) => (
        <Row
          gapPx={12}
          style={{
            layout: {
              height: px(WINDOW_HEADER_HEIGHT),
              padding: insets(0, 16, 0, WINDOW_LIGHTS_INSET),
              flexShrink: 0,
            },
          }}
        >
          {trigger && controls && <WindowControls {...controls} />}
          {trigger}
          <HistoryButtons
            backLabel={t('back')}
            forwardLabel={t('forward')}
            onBack={history.index > 0 ? () => travel(-1) : undefined}
            onForward={history.index < history.items.length - 1 ? () => travel(1) : undefined}
          />
          <Text weight={600} size={15}>
            {title(active === 'General' ? page : active)}
          </Text>
        </Row>
      )}
    >
      <Box
        key={page}
        dataKind="settings-pane"
        dataAttrs={{ 'data-page': page }}
        style={{
          layout: {
            flexGrow: 1,
            minHeight: px(0),
            overflow: 'auto',
            padding: insets(10, 20, 22, 20),
          },
        }}
      >
        <Form formStyle="grouped" style={{ layout: { width: pct(100), gap: px(10) } }}>
          {page === 'General' && <General go={go} />}
          {page === 'Software Update' && softwareUpdates && (
            <SoftwareUpdatePage
              port={softwareUpdates}
              copy={copy}
              onOpenAppStoreUpdates={
                ports?.apps ? () => ports.apps.launch('app-store') : undefined
              }
            />
          )}
          {page === 'Account' && people && <AccountPage people={people} go={go} />}
          {page === 'Users & Groups' && people && <PeoplePage people={people} go={go} />}
          {page === 'Apple Integration' && (
            <AppleIntegration
              account={appleAccount}
              continuity={continuity}
              apple={w.apple}
              change={settings.change}
              go={go}
            />
          )}
          {page === 'Nearby & Casting' && (
            <>
              <NearbySettingsSection nearby={nearby} />
              <AirPlayReceiverPage
                cast={audio?.cast}
                off={speaksWithApple(w.apple, 'airplay') ? undefined : go}
              />
            </>
          )}
          {page === 'Date & Time' && <DateTime {...props} />}
          {page === 'Language & Region' && <LanguageRegion {...props} />}
          {active === 'Menu Bar' && (
            <MenuSettings
              {...props}
              initial={page === 'clockOptions' || page === 'batteryOptions' ? page : undefined}
            />
          )}
          {active === 'Appearance' && <Appearance {...props} onOpenPage={go} />}
          {active === 'Wallpaper' && (
            <>
              <WallpaperPage
                {...props}
                wallpapers={wallpapers}
                actions={
                  <Row justify="end" gapPx={8}>
                    <Button size="sm" onClick={() => show('screenSaver')}>
                      {t('screenSaver')}
                    </Button>
                    <Button size="sm" onClick={() => show('clockAppearance')}>
                      {t('clockAppearance')}
                    </Button>
                  </Row>
                }
              />
              {sheet === 'clockAppearance' && (
                <ClockAppearanceCustomizer
                  prefs={lock}
                  set={update}
                  wallpaper={w.wallpaper}
                  close={() => show(undefined)}
                />
              )}
              {sheet === 'screenSaver' && (
                <Modal
                  open
                  title={t('screenSaver')}
                  onOpenChange={() => show(undefined)}
                  footer={<Button onClick={() => show(undefined)}>{t('done')}</Button>}
                >
                  <Picker
                    label={t('saver')}
                    selection={String(lock.saver)}
                    options={TIMES.map((v) => ({ value: String(v), label: timeLabel(v) }))}
                    onSelectionChange={(v) => update({ saver: Number(v) })}
                  />
                </Modal>
              )}
            </>
          )}

          {page === 'Lock Screen' && (
            <LockScreenSettings
              {...props}
              preview={preview}
              customize={() => go('clockAppearance')}
            />
          )}
          {page === 'Caret' && <CaretPage {...props} />}
          {active === 'Keyboard' && (
            <>
              <Sources {...props} />
              <KeyboardPage {...props} shortcuts={shortcuts} apps={ports?.apps.state().installed} />
            </>
          )}
          {page === 'Mouse' && <MousePage {...props} />}
          {page === 'Trackpad' && <TrackpadPage {...props} />}
          {page === 'Dock' && (
            <>
              <DockPage {...props} />
              <DeskGestures {...props} />
            </>
          )}
          {page === 'Displays' && audio?.cast && <AddDisplay cast={audio.cast} />}
          {page === 'Sound' && (
            <>
              {audio && <SoundPage ports={audio} />}
              <WhisperSettingsSection {...props} />
            </>
          )}
          {page === 'Battery' && battery !== undefined && <BatteryPage port={battery} />}
          {page === 'Displays' && display && <Brightness port={display} />}
          {page === 'Transfer or Reset' && ports?.cast && <DemoNetwork cast={ports.cast} />}
          {page === 'Displays' && displays && <DisplaysArrangement port={displays} />}
          {page === 'Displays' && <NightShift {...props} can={state.canColor === true} />}
          {page === 'Accessibility' && <ColorFilters {...props} can={state.canColor === true} />}
          {page === 'Login Items & Extensions' && (
            <LoginItems {...props} apps={state.apps ?? ports?.apps.state().installed ?? []} />
          )}
          {page === 'Windows' && <Windows {...props} />}
          {page === 'Notifications' && <Notifications {...props} notify={notify} />}
          {page === 'Focus' && focus && <FocusPage focus={focus} copy={copy} />}
          {page === 'Search' && <SearchPage {...props} keepKey={keepKey} />}
          {page === 'Privacy' && privacy && (
            <PrivacySecurityPage
              ports={{ verify: people?.verify, ...privacy }}
              bench={ports}
              go={go}
            />
          )}
          {page === 'Bluetooth' && bluetooth && <BluetoothPage port={bluetooth} alone={!ports} />}
          {page === 'Network' && wifi && <NetworkPage port={wifi} />}
          {page === 'Wi-Fi' && wifi && (
            <WifiPage {...props} port={wifi} copy={copy} alone={!ports} />
          )}
          {((page === 'Privacy' && !privacy) ||
            (page === 'Focus' && !focus) ||
            ['Appearance', 'Accessibility', 'Transfer or Reset'].includes(page) ||
            (!extra && ['About', 'Biometrics', 'Storage'].includes(page))) && (
            <Other {...details} />
          )}
          {extra?.content}
        </Form>
      </Box>
    </SidebarLayout>
  );
}
