/* SPDX-License-Identifier: Apache-2.0. */
import { useState } from 'react';
import { Bell, Settings } from 'lucide-react';
import {
  AppLayout,
  Button,
  ConfirmationDialog,
  Disclosure,
  HelpLink,
  HStack,
  Inspector,
  KgxIcon,
  LabeledContent,
  List,
  ListRow,
  Menu,
  NavigationLink,
  NavigationSplitView,
  NavigationStack,
  Popover,
  Row,
  ShareLink,
  Sidebar,
  Tabs,
  TabView,
  Text,
  Toggle,
  VStack,
} from '@kgx/ui';
import type { Specimen } from '../types.js';

function SplitViewSpecimen() {
  const [selected, setSelected] = useState('inbox');
  return (
    <NavigationSplitView
      sidebar={
        <List listStyle="sidebar">
          {(['inbox', 'flagged', 'archive'] as const).map((item) => (
            <ListRow key={item} isSelected={selected === item} onSelect={() => setSelected(item)}>
              <Text size={13} weight={selected === item ? 600 : 400}>
                {item}
              </Text>
            </ListRow>
          ))}
        </List>
      }
      detail={
        <VStack spacing={6}>
          <Text size={15} weight={600}>{`Folder: ${selected}`}</Text>
          <Text size={13} tone="muted">
            Resize or collapse the leading column with the toolbar button.
          </Text>
        </VStack>
      }
    />
  );
}

function InspectorSpecimen() {
  const [notesOn, setNotesOn] = useState(true);
  return (
    <Inspector
      title="Properties"
      inspector={
        <VStack spacing={8}>
          <LabeledContent label="Format" value="RGBA8" />
          <LabeledContent label="FPS" value="120 Hz" />
          <Toggle label="Show annotations" isOn={notesOn} onChange={setNotesOn} />
        </VStack>
      }
    >
      <Text size={14} weight={500}>
        Primary workspace surface
      </Text>
      <Text size={13} tone="muted">
        Toggle the trailing inspector pane with the top-right Info action.
      </Text>
    </Inspector>
  );
}

function ConfirmationDialogSpecimen() {
  const [open, setOpen] = useState(false);
  return (
    <HStack spacing={10}>
      <Button size="sm" variant="danger-soft" onPress={() => setOpen(true)}>
        Show ConfirmationDialog
      </Button>
      <ConfirmationDialog
        title="Discard Unsaved Pipeline?"
        message="This reverts all local changes in the active branch."
        isPresented={open}
        onPresentedChange={setOpen}
        actions={[
          { id: 'discard', label: 'Discard Changes', role: 'destructive' },
          { id: 'cancel', label: 'Keep Editing', role: 'cancel' },
        ]}
      />
    </HStack>
  );
}

export const extraNavSpecimens: readonly Specimen[] = [
  {
    name: 'AppLayout',
    contract: 'sidebar',
    description: 'Coordinated shell pairing collapsible Sidebar, content stage, and toolbar.',
    wide: true,
    render: () => (
      <Sidebar.Provider>
        <AppLayout
          sidebar={
            <Sidebar>
              <Sidebar.Content>
                <Sidebar.Menu>
                  <Sidebar.MenuItem>
                    <Sidebar.MenuButton isActive>Dashboard</Sidebar.MenuButton>
                  </Sidebar.MenuItem>
                  <Sidebar.MenuItem>
                    <Sidebar.MenuButton>Notifications</Sidebar.MenuButton>
                  </Sidebar.MenuItem>
                </Sidebar.Menu>
              </Sidebar.Content>
            </Sidebar>
          }
        >
          <Row gapPx={8} align="center">
            <KgxIcon icon={Settings} size={15} />
            <Text size={13.5}>Main application workspace frame</Text>
          </Row>
        </AppLayout>
      </Sidebar.Provider>
    ),
  },
  {
    name: 'SidebarPages',
    description: 'Declarative page switcher paired seamlessly with Sidebar navigation.',
    wide: true,
    render: () => (
      <Sidebar.Pages defaultValue="alerts">
        <Sidebar.Page value="alerts">
          <Row gapPx={8} align="center">
            <KgxIcon icon={Bell} size={15} />
            <Text size={13.5} weight={600}>
              Active Page: System Alerts
            </Text>
          </Row>
        </Sidebar.Page>
        <Sidebar.Page value="general">
          <Text>General Settings</Text>
        </Sidebar.Page>
      </Sidebar.Pages>
    ),
  },
  {
    name: 'Disclosure (Compound)',
    description: 'Expandable reveal container preserving accessible ARIA expanded state.',
    render: () => (
      <Disclosure defaultExpanded>
        <Disclosure.Trigger>Inspect compatibility notes</Disclosure.Trigger>
        <Disclosure.Content>
          <Text size={13}>Works seamlessly across DOM and GPU targets.</Text>
        </Disclosure.Content>
      </Disclosure>
    ),
  },
  {
    name: 'Popover (Compound)',
    contract: 'popover',
    description: 'Trigger and anchored floating surface container.',
    render: () => (
      <Popover>
        <Popover.Trigger>
          <Button size="sm" variant="outline">
            Open Popover
          </Button>
        </Popover.Trigger>
        <Popover.Content>
          <Text size={13}>Anchored card surface.</Text>
        </Popover.Content>
      </Popover>
    ),
  },
  {
    name: 'Tabs (Compound)',
    contract: 'tabs',
    description: 'Compound tab list and panels with keyboard arrow selection.',
    render: () => (
      <Tabs defaultSelectedKey="dom">
        <Tabs.List>
          <Tabs.Tab id="dom">DOM</Tabs.Tab>
          <Tabs.Tab id="wasm">WASM Engine</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel id="dom">
          <Text size={13}>Direct CSS & Web Animations rendering.</Text>
        </Tabs.Panel>
        <Tabs.Panel id="wasm">
          <Text size={13}>Compiled Rust scene graph rendering.</Text>
        </Tabs.Panel>
      </Tabs>
    ),
  },
  {
    name: 'NavigationStack',
    description: 'Stack-driven drill-down navigation with automatic Back bar and title header.',
    wide: true,
    render: () => (
      <NavigationStack navigationTitle="Root Library">
        <NavigationLink
          title="Cluster Settings"
          destination={
            <Text size={13.5}>Drill-down destination rendered cleanly inside NavigationStack.</Text>
          }
        >
          Open Cluster Settings
        </NavigationLink>
      </NavigationStack>
    ),
  },
  {
    name: 'NavigationSplitView',
    description: 'Multi-column split interface with collapsible sidebar column and detail canvas.',
    wide: true,
    render: () => <SplitViewSpecimen />,
  },
  {
    name: 'TabView',
    description:
      'Tabbed, icon-badged, paged, or sidebar-adaptable multi-view navigator built over @kgx/ui Tabs.',
    wide: true,
    render: () => (
      <VStack spacing={12}>
        <TabView
          items={[
            {
              id: 'general',
              label: 'General',
              icon: 'settings',
              content: <Text size={13}>General application configuration.</Text>,
            },
            {
              id: 'advanced',
              label: 'Advanced',
              icon: 'sparkles',
              badge: 2,
              content: <Text size={13}>Diagnostics & shader caches.</Text>,
            },
          ]}
        />
        <TabView
          tabViewStyle="page"
          items={[
            {
              id: 'p1',
              label: 'Page 1',
              content: (
                <Text size={12.5} tone="secondary">
                  Page 1 — Overview
                </Text>
              ),
            },
            {
              id: 'p2',
              label: 'Page 2',
              content: (
                <Text size={12.5} tone="secondary">
                  Page 2 — Shaders
                </Text>
              ),
            },
            {
              id: 'p3',
              label: 'Page 3',
              content: (
                <Text size={12.5} tone="secondary">
                  Page 3 — Themes
                </Text>
              ),
            },
          ]}
        />
      </VStack>
    ),
  },
  {
    name: 'Inspector',
    description:
      'Collapsible trailing property inspector pane alongside primary workspace content.',
    wide: true,
    render: () => <InspectorSpecimen />,
  },
  {
    name: 'Menu',
    description:
      'Action menu trigger presenting keyboard-navigable commands with optional icons and destructive roles.',
    render: () => (
      <Menu
        label="Actions"
        icon="settings"
        items={[
          { id: 'copy', label: 'Duplicate', icon: 'copy' },
          { id: 'share', label: 'Export', icon: 'share' },
          { id: 'delete', label: 'Delete', icon: 'trash', destructive: true },
        ]}
      />
    ),
  },
  {
    name: 'ConfirmationDialog',
    description: 'Declarative modal confirmation sheet with destructive and cancel actions.',
    render: () => <ConfirmationDialogSpecimen />,
  },
  {
    name: 'ShareLink',
    description: 'One-click share trigger using Web Share API or clipboard fallback.',
    render: () => <ShareLink item="https://kazumigx.dev/docs" subject="KazumiGX Reference" />,
  },
  {
    name: 'HelpLink',
    description: 'Compact circular help trigger for dialog and inspector footers.',
    render: () => <HelpLink onPress={() => {}} />,
  },
];
