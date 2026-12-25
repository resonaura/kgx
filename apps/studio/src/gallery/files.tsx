/* SPDX-License-Identifier: Apache-2.0. */
import { useState } from 'react';
import { colorToken, corners, px, SolidMaterial } from '@kgx/ir';
import {
  Box,
  Button,
  FileChooser,
  FileManager,
  fileTagColors as colors,
  SidebarLayout,
  createMemoryFileSystem,
  FileSidebar,
  FolderIcon,
  KgxIcon,
  Stack,
  Row,
  Text,
  WindowControls,
  Window,
  WindowTitleBar,
  WindowDialog,
  type FileItem,
  type FileTag,
  type FileSidebarSection,
  type SemanticIconName,
} from '@kgx/ui';
import type { Specimen } from './types.js';

const tags: readonly FileTag[] = [
  ...Object.entries(colors).map(([name, color]) => ({ name, color })),
  { name: 'Personal' },
  { name: 'Important' },
];

const places: FileSidebarSection[] = [
  {
    items: [
      { id: 'Recents', label: 'Recents', icon: 'clock' },
      { id: 'Shared', label: 'Shared', icon: 'users' },
    ],
  },
  {
    title: 'Favourites',
    items: [
      { id: 'Applications', label: 'Applications', icon: 'app-window' },
      { id: 'Movies', label: 'Movies', icon: 'film' },
      { id: 'Music', label: 'Music', icon: 'music' },
      { id: 'Pictures', label: 'Pictures', icon: 'image' },
      {
        id: 'Desktop',
        label: 'Desktop',
        icon: 'monitor',
        trailing: <KgxIcon name="cloud" size={14} color={colorToken('textMuted')} />,
      },
      { id: 'Documents', label: 'Documents', icon: 'file' },
      { id: 'Downloads', label: 'Downloads', icon: 'download' },
    ],
  },
  {
    title: 'Locations',
    muted: true,
    items: [
      { id: 'Cloud Drive', label: 'Cloud Drive', icon: 'cloud' },
      { id: 'Home', label: 'Home', icon: 'home' },
      { id: 'Computer', label: 'Computer', icon: 'laptop' },
      { id: 'Local Disk', label: 'Local Disk', icon: 'hard-drive' },
      { id: 'Network', label: 'Network', icon: 'network' },
      { id: 'Trash', label: 'Trash', icon: 'trash' },
    ],
  },
  {
    title: 'Tags',
    items: tags.map(({ name: label, color }) => ({ id: label, label, color })),
  },
];
const modified = Date.UTC(2026, 10, 14, 19, 24);
const textFile = (name: string, id = name): FileItem => ({
  id,
  name,
  kind: 'Text document',
  size: 26112,
  modified,
  created: modified - 86400000,
});
const folder = (name: string, index: number): FileItem => ({
  name,
  id: name,
  modified: modified - 3134567890 * index,
  children:
    index === 3
      ? []
      : [
          textFile('Read Me.txt', name + '-read'),
          textFile('License.rtf', name + '-license'),
          { id: name + '-assets', name: 'Resources', children: [] },
        ],
  badge: name === 'Utilities' ? 'wrench' : undefined,
});
const appIcons: readonly SemanticIconName[] = [
  'book-open',
  'calculator',
  'calendar',
  'chart-column',
  'clock',
  'globe',
  'keyboard',
  'paintbrush',
  'radio',
  'settings',
  'terminal',
  'archive',
];
const apps = [
  'Books',
  'Calculator',
  'Calendar',
  'Charts',
  'Clock',
  'Globe',
  'Keyboard',
  'Paint',
  'Radio',
  'Settings',
  'Terminal',
  'Zip',
].map((name, i): FileItem => ({
  id: name + '.app',
  name: name + '.app',
  kind: 'Application',
  modified: modified - i * 1354500000,
  created: modified - 89900111111,
  size: (i + 1) * 3168000,
  info: { Version: '1.' + i },
  icon: (size) => (
    <Row
      justify="center"
      style={{
        layout: { width: px(size * 0.9), height: px(size * 0.9), flexShrink: 0 },
        corners: corners(size * 0.23, 'superellipse', 1.5),
        material: new SolidMaterial(colorToken('selectionHighlight')),
        border: { width: 0.5, style: 'solid', color: colorToken('materialEdge') },
      }}
    >
      <KgxIcon name={appIcons[i] ?? 'package'} size={size * 0.56} />
    </Row>
  ),
}));
const base: FileItem[] = [
  ...[
    'Audio Tools',
    'Carbon',
    'Chorus',
    'Demos',
    'Effects',
    'Instruments',
    'Loop Library',
    'Mixer',
    'Modular',
    'Native Audio',
    'Plugins',
    'Pulse',
    'Sound Banks',
    'Studio',
    'Utilities',
    'Waveforms',
  ].map(folder),
  ...apps,
];
const entries = places.slice(0, 3).flatMap((group) =>
  group.items
    .filter(({ id }) => id !== 'Shared' && id !== 'Recents')
    .map(({ id }, i): FileItem => ({
      id,
      name: id,
      children:
        id === 'Applications'
          ? base
          : id === 'Trash'
            ? []
            : id === 'Music'
              ? [
                  'Albums',
                  'Concerts',
                  'Demos 2026',
                  'Live',
                  'Mixes',
                  'Projects',
                  'Recordings',
                  'Samples',
                  'Scores',
                  'Sessions',
                  'Tracks',
                ].map(folder)
              : [folder(id + ' Archive', i), textFile('Notes.txt', id + '-notes')],
    })),
);
const createDisk = () =>
  createMemoryFileSystem(
    { id: 'volume', name: 'Local Storage', icon: 'hard-drive', children: entries },
    {
      pinned: entries.map((entry) => entry.id),
      trashId: 'Trash',
      tags,
      collections: {
        Shared: { name: 'Shared', filter: (item) => !!item.shared },
        Recents: {
          name: 'Recents',
          filter: (item) =>
            !!item.opened || (!!item.modified && item.modified > modified - 7 * 86400000),
        },
        ...Object.fromEntries(
          tags.map(({ name }) => [
            name,
            { name, filter: (item: FileItem) => item.tags?.includes(name) ?? false },
          ]),
        ),
      },
    },
  );

function FilesDemo() {
  const [state, changeState] = useState<'open' | 'closed' | 'minimized' | 'zoom'>('open');
  const [source] = useState(createDisk);
  if (state === 'closed' || state === 'minimized')
    return (
      <Button onPress={() => changeState('open')}>
        {state === 'closed' ? 'Reopen Files' : 'Restore Files'}
      </Button>
    );
  return (
    <FileManager
      fileSystem={source}
      locations={places}
      defaultLocation="Applications"
      height={state === 'zoom' ? 680 : 444}
      windowControls={{
        onClose: () => changeState('closed'),
        onMinimize: () => changeState('minimized'),
        onZoom: () => changeState(state === 'zoom' ? 'open' : 'zoom'),
        zoomed: state === 'zoom',
      }}
    />
  );
}

function ChooserDemo() {
  const [purpose, setPurpose] = useState<'open' | 'save'>('open');
  const [source] = useState(createDisk);
  const [answer, setAnswer] = useState('Nothing is chosen yet');
  return (
    <Stack gapPx={10}>
      <Row gapPx={8} align="center">
        <Button size="sm" onPress={() => setPurpose(purpose === 'open' ? 'save' : 'open')}>
          {purpose === 'open' ? 'Save instead' : 'Open instead'}
        </Button>
        <Text size={12} tone="secondary">
          {answer}
        </Text>
      </Row>
      <FileChooser
        key={purpose}
        fileSystem={source}
        locations={places}
        defaultLocation="Applications"
        purpose={purpose}
        multiple
        defaultName="Report.pdf"
        filters={[
          { name: 'All files', accepts: () => true },
          { name: 'Pictures', accepts: ({ name }) => /\.(png|jpe?g)$/i.test(name) },
        ]}
        height={440}
        onDone={(choice) =>
          setAnswer(
            choice
              ? (choice.name ?? choice.entries.map(({ name }) => name).join(', '))
              : 'Cancelled',
          )
        }
      />
    </Stack>
  );
}

function LayoutDemo() {
  const [page, setPage] = useState('General');
  return (
    <SidebarLayout
      height={370}
      sidebar={{
        sections: [
          {
            title: 'Settings',
            items: [
              { id: 'General', label: 'General', icon: 'settings' },
              { id: 'Appearance', label: 'Appearance', icon: 'palette' },
              { id: 'Network', label: 'Network', icon: 'network' },
            ],
          },
        ],
        selection: page,
        onSelectionChange: setPage,
        header: <Text weight={600}>Preferences</Text>,
      }}
      toolbar={(trigger) => (
        <Row paddingPx={12}>
          {trigger}
          <Text weight={600}>{page}</Text>
        </Row>
      )}
    >
      <Stack gapPx={10} paddingPx={16}>
        <Text tone="secondary">
          {page === 'Network'
            ? 'Connected'
            : page === 'General'
              ? 'System settings'
              : 'Theme and colors'}
        </Text>
      </Stack>
    </SidebarLayout>
  );
}
function LightsDemo() {
  const [status, setStatus] = useState('Active');
  const actions = {
    onClose: () => setStatus('Closed'),
    onMinimize: () => setStatus('Minimized'),
    onZoom: () => setStatus(status === 'Zoomed' ? 'Active' : 'Zoomed'),
    zoomed: status === 'Zoomed',
  };
  return (
    <Stack gapPx={12}>
      <Row gapPx={20} align="center">
        <WindowControls {...actions} />
        <Text size={13}>{status}</Text>
      </Row>
      <Row wrap gapPx={20} align="center">
        {(['glass', 'flat', 'aqua'] as const).map((style) => (
          <Row key={style} gapPx={8} align="center">
            <WindowControls {...actions} variant="traffic-lights" trafficLightStyle={style} />
            <Text size={11.5} tone="muted">
              {style}
            </Text>
          </Row>
        ))}
        <Row gapPx={8} align="center">
          <WindowControls {...actions} variant="classic" />
          <Text size={11.5} tone="muted">
            standard
          </Text>
        </Row>
      </Row>
    </Stack>
  );
}
function WindowDemo() {
  const [state, setState] = useState<'normal' | 'zoom' | 'minimized' | 'closed'>('normal');
  const [dialog, setDialog] = useState(false);
  const restore = () => setState('normal');
  if (state === 'closed' || state === 'minimized')
    return (
      <Button onClick={restore}>{state === 'closed' ? 'Open window' : 'Restore window'}</Button>
    );
  return (
    <Window
      title="Project files"
      height={state === 'zoom' ? 310 : 180}
      controls={{
        onMinimize: () => setState('minimized'),
        onClose: () => setState('closed'),
        onZoom: () => (state === 'normal' ? setState('zoom') : restore()),
        zoomed: state === 'zoom',
      }}
    >
      <Stack
        gapPx={16}
        style={{
          layout: { padding: { top: px(16), left: px(16), right: px(16), bottom: px(16) } },
        }}
      >
        <Row gapPx={12}>
          <FolderIcon size={52} filled />
          <Text>Workspace</Text>
        </Row>
        <Button size="sm" variant="filled" onClick={() => setDialog(true)}>
          Close project…
        </Button>
      </Stack>
      <WindowDialog
        title="Close project?"
        open={dialog}
        onOpenChange={setDialog}
        confirmLabel="Close project"
        onConfirm={() => setState('closed')}
      >
        <Text>You can reopen this project from the workspace.</Text>
      </WindowDialog>
    </Window>
  );
}
function ConfirmationDemo() {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState('Open dialog');
  return (
    <>
      <Button onClick={() => setOpen(true)}>{status}</Button>
      <WindowDialog
        title="Save changes?"
        open={open}
        onOpenChange={setOpen}
        confirmLabel="Save"
        onConfirm={() => setStatus('Saved · open again')}
        onCancel={() => setStatus('Cancelled · open again')}
      >
        <Text>Save the changes to your workspace before closing?</Text>
      </WindowDialog>
    </>
  );
}
export const fileSpecimens: Specimen[] = [
  { name: 'Window', wide: true, contract: 'window', render: () => <WindowDemo /> },
  {
    name: 'WindowTitleBar',
    wide: true,
    contract: 'window',
    render: () => <WindowTitleBar title="Project files" controls={{}} />,
  },
  { name: 'WindowDialog', contract: 'dialog', render: () => <ConfirmationDemo /> },
  { name: 'SidebarLayout', wide: true, render: () => <LayoutDemo /> },
  { name: 'FileManager', wide: true, render: () => <FilesDemo /> },
  { name: 'FileBrowser', wide: true, render: () => <FilesDemo /> },
  { name: 'FileChooser', wide: true, render: () => <ChooserDemo /> },
  {
    name: 'FolderIcon',
    render: () => (
      <Row wrap gapPx={16}>
        <FolderIcon size={80} label="Empty folder" />
        <FolderIcon filled size={80} label="Filled folder" />
        <FolderIcon filled color={colors.Blue} size={80} label="Music folder">
          <KgxIcon name="music" size={32} />
        </FolderIcon>
      </Row>
    ),
  },
  { name: 'WindowControls', render: () => <LightsDemo /> },
  {
    name: 'FileSidebar',
    contract: 'sidebar',
    render: () => (
      <Box style={{ layout: { height: px(420) } }}>
        <FileSidebar sections={places} />
      </Box>
    ),
  },
];
