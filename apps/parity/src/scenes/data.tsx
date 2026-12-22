/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { colorToken } from '@kgx/ir';
import {
  Agenda,
  Button,
  Calendar,
  CalendarCellIndicator,
  CellColorPicker,
  ChatAttachmentInput,
  ChatTool,
  ChatToolGroup,
  createSyntaxTheme,
  FilePreview,
  FileTree,
  Kanban,
  KgxCode,
  KgxIcon,
  Map,
  RichTextEditor,
  Stack,
  SyntaxThemeProvider,
  Table,
  TagGroup,
  Tag,
  Text,
} from '@kgx/ui';
import type { Specimen } from '../../../studio/src/gallery/types.js';

const nothing = () => undefined;

const SYNTAX = createSyntaxTheme({ string: { color: colorToken('success') } });

const EVENTS = [
  { id: 'filter', title: 'Change the filter', start: '2026-06-16T10:00', end: '2026-06-16T11:00' },
  {
    id: 'away',
    title: 'Away',
    start: '2026-06-17',
    end: '2026-06-19',
    isAllDay: true,
  },
];

export const data: readonly Specimen[] = [
  {
    name: 'Table parts',
    render: () => (
      <Table aria-label="Devices">
        <Table.ScrollContainer>
          <Table.ResizableContainer>
            <Table.Content>
              <Table.Header>
                <Table.Column id="name" allowsSorting>
                  <Table.SortableColumnHeader sortDirection="ascending">
                    Name
                  </Table.SortableColumnHeader>
                  <Table.ColumnResizer />
                </Table.Column>
                <Table.Column id="room">Room</Table.Column>
              </Table.Header>
              <Table.Body>
                <Table.Row id="lamp">
                  <Table.Cell>Lamp</Table.Cell>
                  <Table.Cell>Hall</Table.Cell>
                </Table.Row>
                <Table.LoadMore isLoading>
                  <Table.LoadMoreContent isLoading>Loading</Table.LoadMoreContent>
                </Table.LoadMore>
              </Table.Body>
            </Table.Content>
          </Table.ResizableContainer>
        </Table.ScrollContainer>
        <Table.Footer>1 of 40</Table.Footer>
      </Table>
    ),
  },
  {
    name: 'TagGroup parts',
    render: () => (
      <TagGroup aria-label="Kinds" onRemove={nothing}>
        <TagGroup.List>
          <Tag id="light">
            Light
            <Tag.RemoveButton aria-label="Remove" />
          </Tag>
          <Tag id="plug">Plug</Tag>
        </TagGroup.List>
      </TagGroup>
    ),
  },
  {
    name: 'FileTree parts',
    render: () => (
      <Stack gapPx={16}>
        <FileTree aria-label="Files" defaultExpandedKeys={['config']}>
          <FileTree.Section title="Hub">
            <FileTree.Header>On this hub</FileTree.Header>
            <FileTree.Item id="config" title="config">
              <FileTree.Item id="rooms" title="rooms.json" />
            </FileTree.Item>
          </FileTree.Section>
        </FileTree>
        <FilePreview item={{ id: 'a', name: 'notes.txt', kind: 'document', size: 1200 }} compact />
      </Stack>
    ),
  },
  {
    name: 'Kanban parts',
    render: () => (
      <Kanban aria-label="Tasks">
        <Kanban.Column id="todo">
          <Kanban.ColumnHeader>
            <Kanban.ColumnIndicator color="#4b7bec" />
            <Kanban.ColumnTitle>To do</Kanban.ColumnTitle>
            <Kanban.ColumnCount>1</Kanban.ColumnCount>
            <Kanban.ColumnActions>
              <Button size="sm">Add</Button>
            </Kanban.ColumnActions>
          </Kanban.ColumnHeader>
          <Kanban.ColumnBody>
            <Kanban.CardList>
              <Kanban.Card id="bulb">Change the bulb</Kanban.Card>
              <Kanban.DropIndicator />
            </Kanban.CardList>
          </Kanban.ColumnBody>
        </Kanban.Column>
      </Kanban>
    ),
  },
  {
    name: 'Agenda of a month',
    render: () => <Agenda events={EVENTS} view="month" defaultDate="2026-06-15" />,
  },
  {
    name: 'Calendar with years',
    render: () => (
      <Stack gapPx={12}>
        <Calendar.YearPickerGrid>
          <Calendar.YearPickerGridBody startYear={2024} endYear={2029} />
        </Calendar.YearPickerGrid>
        <CalendarCellIndicator />
      </Stack>
    ),
  },
  {
    name: 'CellColorPicker with a Popover',
    render: () => (
      <CellColorPicker defaultValue="#4b7bec" aria-label="Colour">
        <CellColorPicker.Trigger>
          <Text>Colour</Text>
        </CellColorPicker.Trigger>
        <CellColorPicker.Popover>
          <Text>Choose a colour</Text>
        </CellColorPicker.Popover>
      </CellColorPicker>
    ),
  },
  {
    name: 'Chat extras',
    render: () => (
      <Stack gapPx={12} align="start">
        <ChatAttachmentInput label="Attach" onAddAttachment={nothing} />
        <ChatToolGroup title="Looked at 2 sensors">
          <ChatTool name="sensor.read" status="completed" />
        </ChatToolGroup>
      </Stack>
    ),
  },
  {
    name: 'Code in colours of its own',
    render: () => (
      <SyntaxThemeProvider theme={SYNTAX}>
        <KgxCode>{`const room = 'Hall';`}</KgxCode>
      </SyntaxThemeProvider>
    ),
  },
  {
    name: 'Map layers',
    render: () => (
      <Map center={[30.52, 50.45]} zoom={5} width={340} height={200}>
        <Map.Route
          coordinates={[
            [30.52, 50.45],
            [24.03, 49.84],
          ]}
        />
        <Map.Arc
          coordinates={[
            [30.52, 50.45],
            [30.72, 46.48],
          ]}
        />
        <Map.ClusterLayer>
          <Map.Marker longitude={30.52} latitude={50.45}>
            <Map.MarkerDot />
          </Map.Marker>
        </Map.ClusterLayer>
        <Map.Popup longitude={24.03} latitude={49.84} closeButton>
          <Text>Lviv</Text>
        </Map.Popup>
      </Map>
    ),
  },
  {
    name: 'RichTextEditor commands',
    render: () => (
      <RichTextEditor defaultValue="<p>Filter changed</p>" aria-label="Note">
        <RichTextEditor.CommandButton command="bold" tooltip="Bold">
          <KgxIcon name="bold" size={14} />
        </RichTextEditor.CommandButton>
        <RichTextEditor.Content />
        <RichTextEditor.SuggestionMenu char="@" items={[{ id: 'andrii', label: 'Andrii' }]} />
      </RichTextEditor>
    ),
  },
];
