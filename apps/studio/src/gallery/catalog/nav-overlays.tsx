/* SPDX-License-Identifier: Apache-2.0. */
import { useState } from 'react';
import {
  Check,
  Command as CommandIcon,
  LayoutDashboard,
  Moon,
  Palette,
  Plus,
  Terminal,
} from 'lucide-react';
import {
  Accordion,
  Autocomplete,
  Breadcrumbs,
  Button,
  ComboBox,
  Command,
  Drawer,
  Dropdown,
  KgxIcon,
  Link,
  ListBox,
  Modal,
  Navbar,
  Pagination,
  Resizable,
  Row,
  Segment,
  SegmentItem,
  Select,
  Sheet,
  Stepper,
  Table,
  Tag,
  TagGroup,
  Text,
  Tooltip,
} from '@kgx/ui';
import type { Category } from '../types.js';
import { extraNavSpecimens } from './nav-extra.js';

function ModalSpecimen() {
  const [open, setOpen] = useState(false);
  return (
    <Row gapPx={12}>
      <Button size="sm" variant="secondary" onPress={() => setOpen(true)}>
        Open compound modal
      </Button>
      <Modal isOpen={open} onOpenChange={setOpen}>
        <Modal.Backdrop>
          <Modal.Container>
            <Modal.Header>Workspace Checkpoint</Modal.Header>
            <Modal.Body>
              <Text size={13.5}>
                All tokens compile deterministically across DOM and GPU targets.
              </Text>
            </Modal.Body>
            <Modal.Footer>
              <Button size="sm" variant="ghost" onPress={() => setOpen(false)}>
                Cancel
              </Button>
              <Button size="sm" variant="primary" onPress={() => setOpen(false)}>
                Confirm
              </Button>
            </Modal.Footer>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </Row>
  );
}

function DrawerSpecimen() {
  const [open, setOpen] = useState(false);
  return (
    <Row gapPx={12}>
      <Button size="sm" variant="secondary" onPress={() => setOpen(true)}>
        Open inspector drawer
      </Button>
      <Drawer isOpen={open} onOpenChange={setOpen} placement="right">
        <Drawer.Backdrop>
          <Drawer.Content>
            <Drawer.Header>
              <Drawer.Heading>Theme Inspector</Drawer.Heading>
            </Drawer.Header>
            <Drawer.Body>
              <Text size={13.5}>Inspect live palette tokens and slot resolution.</Text>
            </Drawer.Body>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>
    </Row>
  );
}

function SheetSpecimen() {
  const [open, setOpen] = useState(false);
  return (
    <Row gapPx={12}>
      <Button size="sm" variant="secondary" onPress={() => setOpen(true)}>
        Open bottom sheet
      </Button>
      <Sheet isOpen={open} onOpenChange={setOpen}>
        <Sheet.Content>
          <Text size={13.5}>Quick configuration sheet content.</Text>
        </Sheet.Content>
      </Sheet>
    </Row>
  );
}

export const navOverlaysCategory: Category = {
  id: 'nav-overlays',
  title: 'Navigation & Overlays',
  specimens: [
    {
      name: 'Accordion',
      description: 'Expandable section list supporting single or multiple active panels.',
      wide: true,
      render: () => (
        <Accordion defaultExpandedKeys={['tokens']}>
          <Accordion.Item id="tokens">
            <Accordion.Trigger>Token Resolution</Accordion.Trigger>
            <Accordion.Panel>
              <Text size={13}>
                Semantic color tokens adjust dynamically for light and dark surfaces.
              </Text>
            </Accordion.Panel>
          </Accordion.Item>
          <Accordion.Item id="renderers">
            <Accordion.Trigger>Multi-Renderer Output</Accordion.Trigger>
            <Accordion.Panel>
              <Text size={13}>
                One IR scene graph compiles to DOM, Canvas, Native GPU, and Mobile.
              </Text>
            </Accordion.Panel>
          </Accordion.Item>
        </Accordion>
      ),
    },
    {
      name: 'Breadcrumbs',
      description: 'Hierarchical path trail indicating current location within nested pages.',
      render: () => (
        <Breadcrumbs>
          <Breadcrumbs.Item href="#">KazumiGX</Breadcrumbs.Item>
          <Breadcrumbs.Item href="#">Components</Breadcrumbs.Item>
          <Breadcrumbs.Item isCurrent>Breadcrumbs</Breadcrumbs.Item>
        </Breadcrumbs>
      ),
    },
    {
      name: 'Link',
      description:
        'Accessible navigation link inheriting focus ring and optional trailing external icon.',
      render: () => (
        <Row gapPx={16}>
          <Link href="#">Documentation</Link>
          <Link href="#">External Resource</Link>
        </Row>
      ),
    },
    {
      name: 'Pagination',
      description: 'Page stepper with sibling windows, boundary links, and keyboard controls.',
      render: () => <Pagination total={12} defaultPage={4} />,
    },
    {
      name: 'Dropdown',
      contract: 'menu',
      description: 'Triggered action menu supporting icons, sections, and selection checkmarks.',
      render: () => (
        <Dropdown>
          <Dropdown.Trigger>
            <Button size="sm" variant="outline">
              Actions Menu
            </Button>
          </Dropdown.Trigger>
          <Dropdown.Popover>
            <Dropdown.Menu>
              <Dropdown.Item id="edit">Edit component</Dropdown.Item>
              <Dropdown.Item id="copy">Duplicate spec</Dropdown.Item>
              <Dropdown.Item id="delete">Delete draft</Dropdown.Item>
            </Dropdown.Menu>
          </Dropdown.Popover>
        </Dropdown>
      ),
    },
    {
      name: 'ListBox',
      contract: 'popover',
      description: 'Keyboard-navigable selectable collection supporting single and multiple modes.',
      render: () => (
        <ListBox
          selectionMode="single"
          defaultSelectedKeys={['mizu']}
          items={[
            { id: 'mizu', label: 'Mizu · Frosted Glass' },
            { id: 'luna', label: 'Luna · Classic Gradient' },
            { id: 'aero', label: 'Aero · Glossy Bevel' },
          ]}
        />
      ),
    },
    {
      name: 'Select (Compound)',
      contract: 'select',
      description: 'Dropdown selection trigger with custom item rendering and clear button.',
      render: () => (
        <Select
          defaultValue="mizu"
          items={[
            { value: 'mizu', label: 'Mizu Theme' },
            { value: 'luna', label: 'Luna Theme' },
            { value: 'aero', label: 'Aero Theme' },
          ]}
        />
      ),
    },
    {
      name: 'ComboBox',
      contract: 'input',
      description: 'Filterable input paired with an interactive ListBox suggestion popover.',
      render: () => (
        <ComboBox>
          <ComboBox.InputGroup>
            <ComboBox.Input placeholder="Filter runtime..." />
          </ComboBox.InputGroup>
          <ComboBox.Popover>
            <ListBox
              items={[
                { id: 'ts', label: 'TypeScript ESM' },
                { id: 'rust', label: 'Rust Native' },
                { id: 'py', label: 'Python SDK' },
              ]}
            />
          </ComboBox.Popover>
        </ComboBox>
      ),
    },
    {
      name: 'Autocomplete',
      contract: 'input',
      description: 'Searchable trigger opening an embedded filterable ListBox panel.',
      render: () => (
        <Autocomplete placeholder="Select target OS...">
          <Autocomplete.Trigger>
            <Autocomplete.Value />
            <Autocomplete.Indicator />
          </Autocomplete.Trigger>
          <Autocomplete.Popover>
            <Autocomplete.Filter placeholder="Search targets...">
              <ListBox
                items={[
                  { id: 'macos', label: 'macOS Apple Silicon' },
                  { id: 'win', label: 'Windows 11' },
                  { id: 'linux', label: 'Linux Wayland' },
                ]}
              />
            </Autocomplete.Filter>
          </Autocomplete.Popover>
        </Autocomplete>
      ),
    },
    {
      name: 'TagGroup',
      description: 'Removable and selectable filter tag chips for tables and search bars.',
      render: () => (
        <TagGroup
          aria-label="Packages"
          selectionMode="multiple"
          defaultSelectedKeys={['ui', 'charts']}
        >
          <Tag id="ui">@kgx/ui</Tag>
          <Tag id="charts">@kgx/charts</Tag>
          <Tag id="ir">@kgx/ir</Tag>
          <Tag id="theme">@kgx/theme</Tag>
        </TagGroup>
      ),
    },
    {
      name: 'Table',
      description: 'Compound semantic data table with sortable columns and row selection.',
      wide: true,
      render: () => (
        <Table aria-label="Services" selectionMode="multiple" defaultSelectedKeys={['hub']}>
          <Table.Header>
            <Table.Column isRowHeader>Service</Table.Column>
            <Table.Column>Transport</Table.Column>
            <Table.Column align="right">Status</Table.Column>
          </Table.Header>
          <Table.Body>
            <Table.Row id="hub">
              <Table.Cell>Core Hub</Table.Cell>
              <Table.Cell>WebGPU</Table.Cell>
              <Table.Cell align="right">Healthy</Table.Cell>
            </Table.Row>
            <Table.Row id="gateway">
              <Table.Cell>Matter Bridge</Table.Cell>
              <Table.Cell>Thread</Table.Cell>
              <Table.Cell align="right">Online</Table.Cell>
            </Table.Row>
          </Table.Body>
        </Table>
      ),
    },
    {
      name: 'Modal (Compound)',
      contract: 'dialog',
      description: 'Layered backdrop, header, body, and footer dialog composition.',
      render: () => <ModalSpecimen />,
    },
    {
      name: 'Drawer',
      contract: 'sheet',
      description: 'Edge-anchored slide-over panel for inspectors, filters, and settings.',
      render: () => <DrawerSpecimen />,
    },
    {
      name: 'Sheet (Compound)',
      contract: 'sheet',
      description: 'Compact modal sheet presentation for contextual tasks.',
      render: () => <SheetSpecimen />,
    },
    {
      name: 'Tooltip',
      contract: 'popover',
      description: 'Hover and focus hint surface positioned around any trigger element.',
      render: () => (
        <Tooltip>
          <Tooltip.Trigger>
            <Button size="sm" variant="outline">
              Hover for hint
            </Button>
          </Tooltip.Trigger>
          <Tooltip.Content>Synchronized across all themes</Tooltip.Content>
        </Tooltip>
      ),
    },
    {
      name: 'Command',
      contract: 'popover',
      description:
        'Keyboard-driven command palette with instant search filtering and grouped actions.',
      wide: true,
      render: () => (
        <Command defaultOpen={false}>
          <Command.InputGroup>
            <Command.InputGroup.Prefix>
              <KgxIcon icon={CommandIcon} size={14} />
            </Command.InputGroup.Prefix>
            <Command.InputGroup.Input placeholder="Search commands..." />
          </Command.InputGroup>
          <Command.List>
            <Command.Group heading="Appearance">
              <Command.Item id="theme">
                <KgxIcon icon={Palette} size={14} />
                Switch Theme Family
              </Command.Item>
              <Command.Item id="dark">
                <KgxIcon icon={Moon} size={14} />
                Toggle Dark Mode
              </Command.Item>
            </Command.Group>
            <Command.Group heading="Developer">
              <Command.Item id="logs">
                <KgxIcon icon={Terminal} size={14} />
                Open Runtime Logs
              </Command.Item>
            </Command.Group>
          </Command.List>
        </Command>
      ),
    },
    {
      name: 'Navbar',
      description: 'Responsive top navigation bar with brand, active routes, and action tray.',
      wide: true,
      render: () => (
        <Navbar>
          <Navbar.Brand>
            <Row gapPx={8} align="center">
              <KgxIcon icon={LayoutDashboard} size={16} />
              <Text weight={700}>KazumiGX</Text>
            </Row>
          </Navbar.Brand>
          <Navbar.Content>
            <Navbar.Item isCurrent>
              <Navbar.Label>Overview</Navbar.Label>
            </Navbar.Item>
            <Navbar.Item>
              <Navbar.Label>Telemetry</Navbar.Label>
            </Navbar.Item>
            <Navbar.Item>
              <Navbar.Label>Docs</Navbar.Label>
            </Navbar.Item>
          </Navbar.Content>
          <Navbar.Content justify="end">
            <Button size="sm" variant="primary" icon={<KgxIcon icon={Plus} size={14} />}>
              New View
            </Button>
          </Navbar.Content>
        </Navbar>
      ),
    },
    {
      name: 'Segment',
      contract: 'segmented',
      description:
        'Compound segmented control delegating smoothly to the theme-skinned SegmentedControl.',
      render: () => (
        <Segment defaultSelectedKey="overview">
          <SegmentItem id="overview">Overview</SegmentItem>
          <SegmentItem id="metrics">Metrics</SegmentItem>
          <SegmentItem id="events">Events</SegmentItem>
        </Segment>
      ),
    },
    {
      name: 'Stepper',
      contract: 'stepper',
      description: 'Multi-step wizard header indicating completed, active, and upcoming stages.',
      wide: true,
      render: () => (
        <Stepper defaultStep={1}>
          <Stepper.Step>
            <Stepper.Indicator>
              <KgxIcon icon={Check} size={12} />
            </Stepper.Indicator>
            <Stepper.Title>Select Theme</Stepper.Title>
          </Stepper.Step>
          <Stepper.Step>
            <Stepper.Indicator>2</Stepper.Indicator>
            <Stepper.Title>Configure Contracts</Stepper.Title>
          </Stepper.Step>
          <Stepper.Step>
            <Stepper.Indicator>3</Stepper.Indicator>
            <Stepper.Title>Verify Targets</Stepper.Title>
          </Stepper.Step>
        </Stepper>
      ),
    },
    {
      name: 'Resizable',
      description: 'Split workspace containers separated by interactive drag handles.',
      wide: true,
      render: () => (
        <Resizable orientation="horizontal">
          <Resizable.Panel defaultSize={45}>
            <Text size={13}>Explorer Panel</Text>
          </Resizable.Panel>
          <Resizable.Handle />
          <Resizable.Panel defaultSize={55}>
            <Text size={13}>Inspector Stage</Text>
          </Resizable.Panel>
        </Resizable>
      ),
    },
    ...extraNavSpecimens,
  ],
};
