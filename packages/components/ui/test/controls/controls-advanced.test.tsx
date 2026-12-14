// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. */

import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aero } from '@kgx/theme-aero';
import { luna } from '@kgx/theme-luna';
import { mizu } from '@kgx/theme-mizu';
import { DOM_HOST_ADAPTER } from '@kgx/renderer-dom';
import { Rocket } from 'lucide-react';
import {
  ActionBar,
  AgentProgress,
  Agenda,
  AppLayout,
  ApprovalCard,
  AudioPlayer,
  Carousel,
  CellColorPicker,
  CellSelect,
  CellSlider,
  CellSwitch,
  ChainOfThought,
  ChatAttachment,
  ChatConversation,
  ChatListView,
  ChatLoader,
  ChatMessage,
  ChatMessageActions,
  ChatSources,
  ChatTool,
  CheckboxButtonGroup,
  Chip,
  CodeBlock,
  Command,
  DataGrid,
  DropZone,
  EmojiPicker,
  EmojiReactionButton,
  EmptyState,
  FileTree,
  FloatingTOC,
  HoloCard,
  HoverCard,
  InlineSelect,
  ItemCard,
  Kanban,
  KgxIcon,
  KgxUiProvider,
  ListBox,
  ListView,
  Map as ProMap,
  Markdown,
  MicSelector,
  ModelSelector,
  Navbar,
  NativeSelect,
  NumberStepper,
  NumberValue,
  PressableFeedback,
  PromptInput,
  PromptSuggestion,
  RadioButtonGroup,
  Rating,
  Reasoning,
  Resizable,
  RichTextEditor,
  Segment,
  SegmentItem,
  Sidebar,
  SpeechInput,
  Stepper,
  Text,
  TextShimmer,
  Timeline,
  TrendChip,
  VoiceVisualizer,
  Waveform,
  getAudioPeaks,
  reorderGridTree,
  type DesignSource,
} from '../../src/index.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

const cleanups = new Set<() => void>();
afterEach(() => {
  for (const fn of cleanups) fn();
});

function mountPro(node: React.ReactElement, design: DesignSource = mizu) {
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  const render = (next: React.ReactElement, d = design) =>
    act(() =>
      root.render(
        <KgxUiProvider host={DOM_HOST_ADAPTER} design={d} mode="dark">
          {next}
        </KgxUiProvider>,
      ),
    );
  render(node);
  const cleanup = () => {
    if (!cleanups.delete(cleanup)) return;
    act(() => root.unmount());
    el.remove();
  };
  cleanups.add(cleanup);
  return { container: el, rerender: render };
}

function click(el: Element | null | undefined) {
  if (!el) throw new Error('Target element missing for click');
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

describe('Advanced controls, data grid, agenda, tree reorder, AI & Voice components', () => {
  it('reorders nested tree rows in DataGrid without losing children', () => {
    interface TreeRow {
      readonly id: string;
      readonly name: string;
      readonly children?: readonly TreeRow[];
    }
    const rows: TreeRow[] = [
      {
        id: 'folder-a',
        name: 'Folder A',
        children: [
          { id: 'child-1', name: 'Child 1' },
          { id: 'child-2', name: 'Child 2' },
        ],
      },
      { id: 'folder-b', name: 'Folder B', children: [] },
    ];
    const reordered = reorderGridTree(
      rows,
      new Set(['child-1']),
      'folder-b',
      'on',
      (r) => r.id,
      (r) => r.children,
      (r, children) => ({ ...r, children }),
    );
    expect(reordered[0]?.children?.map((c) => c.id)).toEqual(['child-2']);
    expect(reordered[1]?.children?.map((c) => c.id)).toEqual(['child-1']);
  });

  it('renders DataGrid sorting/selection, Agenda views, FileTree expand, and Kanban cards', () => {
    const onSort = vi.fn();
    const { container } = mountPro(
      <div>
        <DataGrid
          selectionMode="multiple"
          onSortChange={onSort}
          columns={[
            { id: 'name', header: 'Name', accessorKey: 'name', allowsSorting: true },
            { id: 'role', header: 'Role', accessorKey: 'role' },
          ]}
          data={[
            { id: '1', name: 'Ada', role: 'Lead' },
            { id: '2', name: 'Linus', role: 'Core' },
          ]}
        />
        <Agenda
          defaultView="day"
          defaultDate="2026-06-15"
          events={[
            {
              id: 'ev1',
              title: 'Architecture Sync',
              start: '2026-06-15T09:00:00',
              end: '2026-06-15T10:00:00',
            },
          ]}
        />
        <FileTree defaultExpandedKeys={['src']}>
          <FileTree.Item id="src" title="src">
            <FileTree.Item id="app" title="app.ts" isLeaf />
          </FileTree.Item>
        </FileTree>
        <Kanban
          columns={[{ id: 'todo', title: 'To Do', items: [{ id: 'k1', title: 'Ship tests' }] }]}
        />
      </div>,
    );

    expect(container.textContent).toContain('Ada');
    expect(container.textContent).toContain('Architecture Sync');
    expect(container.textContent).toContain('app.ts');
    const nameSort = Array.from(container.querySelectorAll('[role="columnheader"] button')).find(
      (el) => el.textContent?.includes('Name'),
    );
    click(nameSort);
    expect(onSort).toHaveBeenCalledWith({ column: 'name', direction: 'ascending' });
  });

  it('handles NumberStepper, Rating, Cells, Nav/AppLayout/SidebarPages, Command, and Pro Display widgets', () => {
    const onStep = vi.fn();
    const onVote = vi.fn();
    const { container } = mountPro(
      <div>
        <NumberStepper defaultValue={5} minValue={1} maxValue={6} onChange={onStep} />
        <EmojiReactionButton aria-label="Boost" defaultSelected={false} onChange={onVote}>
          <KgxIcon icon={Rocket} size={14} />
        </EmojiReactionButton>
        <Rating defaultValue={3} />
        <NumberValue value={1999} notation="compact" />
        <TrendChip trend="up">+8%</TrendChip>
        <CheckboxButtonGroup defaultValue={['a']}>
          <CheckboxButtonGroup.Item value="a">
            <CheckboxButtonGroup.ItemContent>
              <Text>A</Text>
            </CheckboxButtonGroup.ItemContent>
          </CheckboxButtonGroup.Item>
        </CheckboxButtonGroup>
        <RadioButtonGroup defaultValue="r">
          <RadioButtonGroup.Item value="r">
            <RadioButtonGroup.ItemContent>
              <Text>R</Text>
            </RadioButtonGroup.ItemContent>
          </RadioButtonGroup.Item>
        </RadioButtonGroup>
        <InlineSelect defaultValue="x">
          <InlineSelect.Trigger>
            <InlineSelect.Value />
          </InlineSelect.Trigger>
          <InlineSelect.Popover>
            <ListBox items={[{ id: 'x', label: 'X' }]} />
          </InlineSelect.Popover>
        </InlineSelect>
        <NativeSelect defaultValue="one">
          <NativeSelect.Option value="one">One</NativeSelect.Option>
        </NativeSelect>
        <CellSwitch defaultSelected>
          <CellSwitch.Trigger>
            <CellSwitch.Label>Toggle</CellSwitch.Label>
            <CellSwitch.Control />
          </CellSwitch.Trigger>
        </CellSwitch>
        <CellSlider defaultValue={50} />
        <CellSelect defaultValue="a">
          <CellSelect.Trigger>
            <CellSelect.Value />
          </CellSelect.Trigger>
          <CellSelect.Popover>
            <ListBox items={[{ id: 'a', label: 'A' }]} />
          </CellSelect.Popover>
        </CellSelect>
        <CellColorPicker defaultValue="#10b981">
          <CellColorPicker.Trigger>
            <CellColorPicker.ValueDisplay />
            <CellColorPicker.Swatch />
          </CellColorPicker.Trigger>
        </CellColorPicker>
        <DropZone>
          <DropZone.Label>Upload</DropZone.Label>
        </DropZone>
        <RichTextEditor defaultValue="Draft" />
        <Sidebar.Provider>
          <AppLayout
            sidebar={
              <Sidebar>
                <Sidebar.Content>
                  <Sidebar.Menu>
                    <Sidebar.MenuItem>
                      <Sidebar.MenuButton>Home</Sidebar.MenuButton>
                    </Sidebar.MenuItem>
                  </Sidebar.Menu>
                </Sidebar.Content>
              </Sidebar>
            }
          >
            <Navbar>
              <Navbar.Brand>App</Navbar.Brand>
            </Navbar>
            <Sidebar.Pages defaultValue="p1">
              <Sidebar.Page value="p1">Active Page Content</Sidebar.Page>
              <Sidebar.Page value="p2">Hidden Page</Sidebar.Page>
            </Sidebar.Pages>
          </AppLayout>
        </Sidebar.Provider>
        <Segment defaultSelectedKey="s1">
          <SegmentItem id="s1">S1</SegmentItem>
          <SegmentItem id="s2">S2</SegmentItem>
        </Segment>
        <Stepper defaultStep={1}>
          <Stepper.Step>Step 1</Stepper.Step>
          <Stepper.Step>Step 2</Stepper.Step>
        </Stepper>
        <Resizable orientation="horizontal">
          <Resizable.Panel defaultSize={50}>Left</Resizable.Panel>
          <Resizable.Handle />
          <Resizable.Panel defaultSize={50}>Right</Resizable.Panel>
        </Resizable>
        <Command defaultOpen={false}>
          <Command.List>
            <Command.Item id="c1">Run</Command.Item>
          </Command.List>
        </Command>
        <ActionBar isOpen>
          <ActionBar.Prefix>Selected</ActionBar.Prefix>
        </ActionBar>
        <EmptyState>
          <EmptyState.Title>Empty</EmptyState.Title>
        </EmptyState>
        <PressableFeedback>
          <Chip>Tap</Chip>
        </PressableFeedback>
        <ListView>
          <ItemCard>
            <ItemCard.Title>CardTitle</ItemCard.Title>
          </ItemCard>
        </ListView>
        <HoverCard>
          <HoverCard.Trigger>
            <Text>Hover</Text>
          </HoverCard.Trigger>
          <HoverCard.Content>
            <Text>Tip</Text>
          </HoverCard.Content>
        </HoverCard>
        <HoloCard>Holo</HoloCard>
        <Carousel>
          <Carousel.Content>
            <Carousel.Item>SlideA</Carousel.Item>
          </Carousel.Content>
        </Carousel>
        <FloatingTOC defaultOpen>
          <FloatingTOC.Content>
            <FloatingTOC.Item active>Intro</FloatingTOC.Item>
          </FloatingTOC.Content>
        </FloatingTOC>
        <Timeline>
          <Timeline.Item status="success">
            <Timeline.Content>Done</Timeline.Content>
          </Timeline.Item>
        </Timeline>
        <EmojiPicker />
        <ProMap center={[30.52, 50.45]} zoom={10}>
          <ProMap.Marker longitude={30.52} latitude={50.45} />
        </ProMap>
      </div>,
    );

    expect(container.textContent).toContain('Active Page Content');
    expect(container.textContent).not.toContain('Hidden Page');
    expect(container.textContent).toContain('CardTitle');

    const reactBtn = container.querySelector('[data-kgx-kind="emoji-reaction-button"]');
    click(reactBtn);
    expect(onVote).toHaveBeenCalledWith(true);

    const incBtn = container.querySelector('button[aria-label="Increase"]');
    click(incBtn);
    expect(onStep).toHaveBeenCalledWith(6);
  });

  it('operates ApprovalCard state, PromptInput submission, AudioPlayer controls, Waveform peaks, and theme switching', () => {
    const onApprove = vi.fn();
    const onPrompt = vi.fn();
    const peaks = getAudioPeaks([0.2, -0.8, 0.4, 0.6], 8);
    expect(peaks).toHaveLength(8);
    expect(Math.max(...peaks)).toBe(1);

    const ui = (
      <div>
        <ApprovalCard
          title="Deploy Build"
          command="pnpm build"
          riskLevel="low"
          onApprove={onApprove}
        />
        <AgentProgress
          title="Task"
          status="completed"
          steps={[{ id: '1', label: 'Lint', status: 'completed' }]}
        />
        <ChainOfThought defaultOpen steps={[{ title: 'Verified plan', status: 'complete' }]} />
        <Reasoning defaultOpen>Checked contracts cleanly.</Reasoning>
        <ChatConversation>
          <ChatListView messages={[{ id: '1', role: 'assistant', content: 'Hello **world**' }]} />
          <ChatMessage role="assistant" variant="contained">
            <Markdown>{'# Heading\n- Bullet'}</Markdown>
            <ChatTool name="grep" status="completed" output="ok" />
            <ChatSources sources={[{ title: 'Docs', url: 'https://example.com' }]} />
            <ChatMessageActions textToCopy="Hello" />
          </ChatMessage>
        </ChatConversation>
        <ChatLoader variant="dots" text="Thinking" />
        <TextShimmer>Working...</TextShimmer>
        <CodeBlock language="ts" code="const x = 1;" />
        <ChatAttachment name="spec.md" sizeLabel="1 KB" />
        <PromptSuggestion suggestions={['Suggest']} />
        <ModelSelector models={[{ id: 'm1', name: 'Model 1' }]} />
        <PromptInput defaultValue="Run checks" onSubmit={onPrompt} />
        <AudioPlayer title="Clip" durationSec={60} peaks={peaks} />
        <MicSelector />
        <SpeechInput defaultValue="Voice note" />
        <VoiceVisualizer isActive />
        <Waveform peaks={peaks} progress={0.5} />
      </div>
    );

    const { container, rerender } = mountPro(ui, aero);
    const approveBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent === 'Approve',
    );
    click(approveBtn);
    expect(onApprove).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('approved');

    const sendBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent === 'Send',
    );
    click(sendBtn);
    expect(onPrompt).toHaveBeenCalledWith('Run checks');

    const playBtn = container.querySelector('button[aria-label="Play"]');
    click(playBtn);
    expect(container.querySelector('button[aria-label="Pause"]')).not.toBeNull();

    rerender(ui, luna);
    expect(container.textContent).toContain('Heading');
  });
});
