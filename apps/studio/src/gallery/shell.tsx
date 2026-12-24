/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { GradientMaterial, pct, px, rgba } from '@kgx/ir';
import {
  BatteryIcon,
  BatteryPanel,
  BluetoothPanel,
  clockLabel,
  ControlPanel,
  Dock,
  FocusPanel,
  InputBadge,
  InputPanel,
  Launchpad,
  LevelDisplay,
  MenuBar,
  NotificationBanners,
  SoundPanel,
  Switcher,
  WifiIcon,
  WifiPanel,
  WindowFrame,
  YuzuLogo,
  type BluetoothState,
  type DockItem,
  type FrameRect,
  type LaunchpadPages,
  type SoundState,
  type WifiState,
} from '@kgx/shell';
import { Box, Button, Glass, KgxIcon, Row, Stack, Text } from '@kgx/ui';
import type { Category } from './types.js';

/** A piece of a screen to put the parts of a shell on. */
function Desk({
  height,
  children,
}: {
  readonly height: number;
  readonly children: React.ReactNode;
}) {
  return (
    <Box
      style={{
        layout: { position: 'relative', width: pct(100), height: px(height), overflow: 'hidden' },
        corners: { topLeft: 14, topRight: 14, bottomRight: 14, bottomLeft: 14, shape: 'round' },
        material: new GradientMaterial(
          [
            { offset: 0, color: rgba(24, 38, 92) },
            { offset: 0.55, color: rgba(122, 74, 158) },
            { offset: 1, color: rgba(238, 148, 110) },
          ],
          150,
        ),
      }}
    >
      {children}
    </Box>
  );
}

function Bottom({ children }: { readonly children: React.ReactNode }) {
  return (
    <Box
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(0), bottom: px(8) },
          width: pct(100),
          display: 'flex',
          direction: 'row',
          justifyContent: 'center',
        },
      }}
    >
      {children}
    </Box>
  );
}

const NAMES = ['Files', 'Mail', 'Music', 'Notes', 'Photos', 'Terminal', 'Calendar', 'Settings'];
const APPS = NAMES.map((name) => ({ id: name.toLowerCase(), name }));
const TILES: readonly DockItem[] = [
  ...APPS.map(({ id, name }, index) => ({
    id,
    label: name,
    movable: true,
    running: index < 3,
    ...(name === 'Mail' ? { badge: 4 } : {}),
  })),
  { id: 'line', kind: 'separator' as const, label: '' },
  { id: 'trash', label: 'Trash' },
];

function DockStory() {
  const [items, setItems] = React.useState(TILES);
  return (
    <Desk height={220}>
      <Bottom>
        <Dock
          items={items}
          onActivate={(id) =>
            setItems(items.map((item) => (item.id === id ? { ...item, running: true } : item)))
          }
          onReorder={(ids) =>
            setItems(ids.flatMap((id) => items.find((item) => item.id === id) ?? []))
          }
          onRemove={(id) => setItems(items.filter((item) => item.id !== id))}
          menu={(id) => [{ label: `Open ${id}` }, 'separator', { label: 'Quit' }]}
        />
      </Bottom>
    </Desk>
  );
}

const WIFI: WifiState = {
  available: true,
  enabled: true,
  networks: [
    { id: 'home', name: 'Home', strength: 82, known: true, secure: true, connected: true },
    { id: 'work', name: 'Workshop', strength: 48, known: true, secure: true },
    { id: 'cafe', name: 'Cafe', strength: 30 },
  ],
};
const BLUETOOTH: BluetoothState = {
  available: true,
  enabled: true,
  devices: [
    { id: 'phones', name: 'Headphones', kind: 'audio', connected: true, detail: '80%' },
    { id: 'keys', name: 'Keyboard', kind: 'keyboard' },
  ],
};
const SOUND: SoundState = {
  available: true,
  volume: 55,
  muted: false,
  outputs: [
    { id: 'speakers', name: 'Speakers', selected: true },
    { id: 'phones', name: 'Headphones' },
  ],
};

const nothing = (): void => undefined;

function BarStory() {
  const [open, setOpen] = React.useState<string | null>(null);
  const [wifi, setWifi] = React.useState(WIFI);
  return (
    <Desk height={420}>
      <MenuBar
        open={open}
        onOpenChange={setOpen}
        menus={[
          {
            id: 'system',
            label: 'YuzuOS',
            symbol: <YuzuLogo size={17} />,
            items: [
              { label: 'About This Computer' },
              'separator',
              { label: 'Sleep' },
              { label: 'Log Out…' },
            ],
          },
          {
            id: 'app',
            label: 'Files',
            strong: true,
            items: [{ label: 'About Files' }, { label: 'Quit Files', shortcut: '⌘Q' }],
          },
          {
            id: 'file',
            label: 'File',
            items: [
              { label: 'New Window', shortcut: '⌘N' },
              { label: 'Close', disabled: true },
            ],
          },
          { id: 'edit', label: 'Edit', items: [{ label: 'Undo', shortcut: '⌘Z' }] },
        ]}
        status={[
          {
            id: 'input',
            label: 'Input',
            symbol: <InputBadge>UA</InputBadge>,
            panel: (
              <InputPanel
                sources={[
                  { id: 'us', name: 'ABC', short: 'US' },
                  { id: 'ua', name: 'Ukrainian', short: 'UA', selected: true },
                ]}
                onSelect={nothing}
              />
            ),
          },
          {
            id: 'battery',
            label: 'Battery',
            symbol: <BatteryIcon level={64} />,
            panel: (
              <BatteryPanel
                state={{
                  available: true,
                  level: 64,
                  charging: false,
                  plugged: false,
                  lowPower: false,
                }}
              />
            ),
          },
          {
            id: 'wifi',
            label: 'Wi-Fi',
            symbol: <WifiIcon strength={82} size={18} />,
            panel: (
              <WifiPanel
                state={wifi}
                onToggle={(enabled) => setWifi({ ...wifi, enabled })}
                onSelect={nothing}
              />
            ),
          },
          {
            id: 'control',
            label: 'Control Center',
            symbol: <KgxIcon name="sliders" size={17} />,
            panel: (
              <ControlPanel
                wifi={wifi}
                bluetooth={BLUETOOTH}
                sound={SOUND}
                display={{ brightness: 70 }}
                focus={false}
                onWifi={() => setOpen('wifi')}
                onBluetooth={nothing}
                onFocus={nothing}
                onVolume={nothing}
                onBrightness={nothing}
              />
            ),
          },
          { id: 'clock', label: clockLabel(new Date(2026, 11, 24, 9, 41), 'en-US') },
        ]}
      />
    </Desk>
  );
}

function PanelsStory() {
  const [sound, setSound] = React.useState(SOUND);
  const [focus, setFocus] = React.useState(true);
  const panels = [
    <WifiPanel
      key="wifi"
      state={WIFI}
      onToggle={nothing}
      onSelect={nothing}
      onSettings={nothing}
    />,
    <BluetoothPanel
      key="bluetooth"
      state={BLUETOOTH}
      onToggle={nothing}
      onSelect={nothing}
      onSettings={nothing}
    />,
    <SoundPanel
      key="sound"
      state={sound}
      onVolume={(volume) => setSound({ ...sound, volume, muted: false })}
      onOutput={({ id }) =>
        setSound({
          ...sound,
          outputs: sound.outputs.map((one) => ({ ...one, selected: one.id === id })),
        })
      }
    />,
    <FocusPanel key="focus" enabled={focus} onToggle={setFocus} />,
  ];
  return (
    <Row wrap align="start" gapPx={16}>
      {panels.map((panel) => (
        <Glass key={panel.key} paddingPx={0} radiusPx={14}>
          {panel}
        </Glass>
      ))}
    </Row>
  );
}

function LaunchpadStory() {
  const [open, setOpen] = React.useState(true);
  const [pages, setPages] = React.useState<LaunchpadPages>([
    ['files', 'mail', { kind: 'folder', id: 'media', name: 'Media', apps: ['music', 'photos'] }],
    ['settings'],
  ]);
  return (
    <Desk height={520}>
      <Box style={{ layout: { position: 'absolute', inset: { left: px(16), top: px(16) } } }}>
        <Button onClick={() => setOpen(true)}>Open Launchpad</Button>
      </Box>
      <Launchpad
        open={open}
        width={660}
        height={520}
        columns={5}
        rows={3}
        apps={APPS}
        pages={pages}
        onPagesChange={setPages}
        onLaunch={() => setOpen(false)}
        onClose={() => setOpen(false)}
      />
    </Desk>
  );
}

function SwitcherStory() {
  const [selected, setSelected] = React.useState('mail');
  return (
    <Desk height={260}>
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            height: pct(100),
          },
        }}
      >
        <Switcher
          items={APPS.slice(0, 5)}
          selected={selected}
          width={720}
          onSelect={setSelected}
          onCommit={setSelected}
          onCancel={nothing}
        />
      </Box>
    </Desk>
  );
}

function NoticeStory() {
  const [volume, setVolume] = React.useState(40);
  return (
    <Desk height={260}>
      <Row align="start" justify="between" style={{ layout: { height: pct(100) } }} paddingPx={16}>
        <Stack gapPx={12}>
          <LevelDisplay kind="volume" value={volume} open />
          <Row>
            <Button onClick={() => setVolume(Math.max(0, volume - 10))}>Quieter</Button>
            <Button onClick={() => setVolume(Math.min(100, volume + 10))}>Louder</Button>
          </Row>
        </Stack>
        <NotificationBanners
          timeoutMs={600_000}
          notifications={[
            {
              id: 'one',
              appId: 'calendar',
              appName: 'Calendar',
              title: 'Dinner at seven',
              body: 'In half an hour, at the harbour.',
              time: 'now',
              actions: [{ id: 'later', label: 'Remind Me Later' }],
            },
          ]}
          onOpen={nothing}
          onDismiss={nothing}
          onAction={nothing}
          onTimeout={nothing}
        />
      </Row>
    </Desk>
  );
}

function FrameStory() {
  const [rect, setRect] = React.useState<FrameRect>({ x: 40, y: 30, width: 420, height: 240 });
  return (
    <Desk height={320}>
      <WindowFrame
        title="Letter"
        active
        rect={rect}
        area={{ x: 0, y: 0, width: 760, height: 320 }}
        onFocus={nothing}
        onRectChange={setRect}
        onClose={nothing}
        onMinimize={nothing}
        onZoom={nothing}
      >
        <Box paddingPx={16}>
          <Text tone="primary">Drag the title, or an edge.</Text>
        </Box>
      </WindowFrame>
    </Desk>
  );
}

/** The parts of a desktop shell. Studio shows them; the parity report compares the kit alone. */
export const shell: Category = {
  id: 'shell',
  title: 'Desktop Shell',
  specimens: [
    {
      name: 'Dock',
      description: 'Programs at the edge of the screen',
      wide: true,
      render: () => <DockStory />,
    },
    {
      name: 'MenuBar',
      description: 'Menus, status items and their panels',
      wide: true,
      render: () => <BarStory />,
    },
    {
      name: 'Panels',
      description: 'Wi-Fi, Bluetooth, sound and focus',
      wide: true,
      render: () => <PanelsStory />,
    },
    {
      name: 'Launchpad',
      description: 'All programs, with folders and a search',
      wide: true,
      render: () => <LaunchpadStory />,
    },
    {
      name: 'Switcher',
      description: 'Programs that run, latest first',
      wide: true,
      render: () => <SwitcherStory />,
    },
    {
      name: 'Notifications',
      description: 'Banners and the display of a level',
      wide: true,
      render: () => <NoticeStory />,
    },
    {
      name: 'WindowFrame',
      description: 'Moved by its title, resized by its edges',
      wide: true,
      render: () => <FrameStory />,
    },
  ],
};
