/* SPDX-License-Identifier: Apache-2.0. */
// @vitest-environment happy-dom
import * as React from 'react';
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { aero } from '@kgx/theme-aero';
import { luna } from '@kgx/theme-luna';
import { mizu } from '@kgx/theme-mizu';
import {
  AngularGradient,
  AsyncImage,
  Button,
  CalendarDate,
  Canvas,
  Capsule,
  Circle,
  Color,
  ConfirmationDialog,
  ContentUnavailableView,
  ControlGroup,
  EditButton,
  EditModeProvider,
  Ellipse,
  EmptyView,
  ForEach,
  Form,
  FullScreenCover,
  Gauge,
  GeometryReader,
  GridRow,
  GroupBox,
  HelpLink,
  HStack,
  Inspector,
  KeyframeAnimator,
  KgxUiProvider,
  Label,
  LabeledContent,
  LazyHGrid,
  LazyVGrid,
  LinearGradient,
  List,
  ListRow,
  Menu,
  MeshGradient,
  MultiDatePicker,
  NavigationLink,
  NavigationSplitView,
  NavigationStack,
  OutlineGroup,
  PasteButton,
  Path,
  PhaseAnimator,
  Picker,
  ProgressView,
  RadialGradient,
  Rectangle,
  RenameActionProvider,
  RenameButton,
  RoundedRectangle,
  ScrollAnchor,
  ScrollViewReader,
  Section,
  SecureField,
  ShareLink,
  Spacer,
  TabView,
  Text,
  TextEditor,
  TimelineView,
  Toggle,
  UnevenRoundedRectangle,
  ViewThatFits,
  VStack,
  ZStack,
  type OutlineNode,
} from '../../src/index.js';
import { mount } from '../web/mount.js';

function click(el: Element | null | undefined) {
  expect(el).toBeTruthy();
  act(() => {
    el!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

describe('Declarative layout, navigation, controls, and collections parity', () => {
  it('supports NavigationStack push/pop, NavigationSplitView column toggle, Inspector, and OutlineGroup expand/select', () => {
    const nodes: OutlineNode[] = [
      {
        id: 'root',
        label: 'Workspace',
        icon: 'folder',
        children: [{ id: 'child', label: 'Config.json', icon: 'file' }],
      },
    ];
    const onSelect = vi.fn();

    const mounted = mount(
      <KgxUiProvider mode="dark" design={luna} iconPack="material-symbols">
        <div>
          <NavigationStack navigationTitle="Home">
            <NavigationLink title="Details" destination={<span>Subscreen Content</span>}>
              Go to Details
            </NavigationLink>
          </NavigationStack>
          <NavigationSplitView
            sidebar={<span>Sidebar Nav</span>}
            content={<span>Middle List</span>}
            detail={<span>Detail Canvas</span>}
          />
          <Inspector title="Attrs" inspector={<span>Inspector Body</span>}>
            <span>Editor Canvas</span>
          </Inspector>
          <OutlineGroup data={nodes} onSelectionChange={onSelect} />
        </div>
      </KgxUiProvider>,
    );

    const link = Array.from(mounted.container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Go to Details'),
    );
    click(link);
    expect(mounted.container.textContent).toContain('Subscreen Content');
    expect(mounted.container.textContent).toContain('Details');

    const back = Array.from(mounted.container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Back'),
    );
    click(back);
    expect(mounted.container.textContent).toContain('Go to Details');

    const splitSidebar = mounted.container.querySelector(
      '[data-slot="navigation-split-sidebar"]',
    ) as HTMLElement | null;
    expect(splitSidebar).not.toBeNull();
    expect(splitSidebar?.getAttribute('data-kgx-shader')).toBeNull();
    expect(splitSidebar?.style.backdropFilter ?? '').toBe('');
    expect(splitSidebar?.style.backgroundColor.length).toBeGreaterThan(0);

    const splitRoot = mounted.container.querySelector(
      '[data-slot="navigation-split-view"]',
    ) as HTMLElement | null;
    expect(splitRoot).not.toBeNull();
    expect(splitRoot?.style.borderRadius ?? '').toBe('');
    expect(splitRoot?.style.borderTopLeftRadius ?? '').toBe('');
    expect(splitRoot?.style.margin ?? '').toBe('');
    expect(splitRoot?.style.backgroundColor ?? '').toBe('');

    const toggleCol = mounted.container.querySelector('button[aria-label="Toggle sidebar column"]');
    click(toggleCol);
    expect(mounted.container.textContent).toContain('2 columns');
    click(toggleCol);
    expect(mounted.container.textContent).toContain('Detail only');

    const toggleInsp = Array.from(mounted.container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Hide Inspector'),
    );
    click(toggleInsp);
    expect(mounted.container.textContent).not.toContain('Inspector Body');

    const leaf = Array.from(mounted.container.querySelectorAll('[role="treeitem"]')).find((el) =>
      el.textContent?.includes('Config.json'),
    );
    click(leaf);
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'child' }));
    mounted.unmount();
  });

  it('handles Toggle styles, Picker styles, SecureField reveal, ConfirmationDialog, ShareLink, and Form sections', () => {
    const onToggle = vi.fn();
    const onPick = vi.fn();
    const onConfirm = vi.fn();

    const mounted = mount(
      <KgxUiProvider mode="light" design={mizu} iconPack="fluent">
        <div>
          <Form formStyle="columns">
            <Section header="Preferences" footer="Local profile">
              <LabeledContent label="Sync" value="Enabled" />
              <Toggle
                label="Notifications"
                defaultOn={false}
                toggleStyle="checkbox"
                onChange={onToggle}
              />
              <Picker
                label="Mode"
                pickerStyle="segmented"
                defaultSelection="auto"
                options={[
                  { value: 'auto', label: 'Auto' },
                  { value: 'manual', label: 'Manual' },
                ]}
                onChange={onPick}
              />
              <SecureField defaultValue="secret-123" />
              <TextEditor defaultValue="Multiline notes" />
            </Section>
          </Form>
          <ConfirmationDialog
            title="Delete item?"
            message="Irreversible"
            defaultPresented
            actions={[
              { id: 'del', label: 'Delete', role: 'destructive', onPress: onConfirm },
              { id: 'cancel', label: 'Cancel', role: 'cancel' },
            ]}
          />
          <ShareLink item="https://kazumigx.dev" />
        </div>
      </KgxUiProvider>,
    );

    const cb = mounted.container.querySelector('[role="checkbox"]');
    click(cb);
    expect(onToggle).toHaveBeenCalledWith(true);

    const manualBtn = Array.from(mounted.container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Manual'),
    );
    click(manualBtn);
    expect(onPick).toHaveBeenCalledWith('manual');

    const passInput = mounted.container.querySelector('input[type="password"]');
    expect(passInput).toBeTruthy();
    const revealBtn = mounted.container.querySelector('button[aria-label="Show password"]');
    click(revealBtn);
    expect(mounted.container.querySelector('input[type="text"]')).toBeTruthy();

    const delBtn = Array.from(mounted.container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Delete'),
    );
    click(delBtn);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    mounted.unmount();
  });

  it('renders all layout, media, gauge, progress, menu, timeline, and canvas containers cleanly across themes', () => {
    for (const design of [mizu, aero, luna]) {
      const html = renderToStaticMarkup(
        <KgxUiProvider design={design} mode="dark" iconPack="tabler">
          <VStack spacing={8}>
            <HStack spacing={8}>
              <Label title="Connected" systemImage="sparkles" />
              <Spacer />
              <HelpLink />
            </HStack>
            <ZStack alignment="center">
              <span>Base</span>
              <span>Overlay</span>
            </ZStack>
            <GroupBox label="Metrics">
              <Gauge value={65} label="CPU" minimumValueLabel="0" maximumValueLabel="100" />
              <Gauge value={82} gaugeStyle="accessoryCircular" label="Health" />
              <ProgressView value={40} label="Building" />
            </GroupBox>
            <ControlGroup>
              <Button size="sm">One</Button>
              <Button size="sm">Two</Button>
            </ControlGroup>
            <LazyVGrid columns={[{ kind: 'adaptive', min: 100 }]}>
              <span>A</span>
              <span>B</span>
            </LazyVGrid>
            <LazyHGrid rows={2}>
              <span>1</span>
              <span>2</span>
            </LazyHGrid>
            <ViewThatFits minWidths={[100]}>
              <span>Wide</span>
              <span>Narrow</span>
            </ViewThatFits>
            <TabView items={[{ id: 't1', label: 'Tab 1', content: <span>Tab Body</span> }]} />
            <Menu label="More" items={[{ id: 'm1', label: 'Reload', icon: 'refresh' }]} />
            <List>
              <ListRow isSelected trailing={<span>OK</span>}>
                <Text size={13}>Service</Text>
              </ListRow>
            </List>
            <AsyncImage src={undefined} />
            <ContentUnavailableView title="No Results" description="Refine query" />
            <TimelineView>{({ date }) => <span>{date.getFullYear()}</span>}</TimelineView>
            <Canvas onDraw={() => {}} />
          </VStack>
        </KgxUiProvider>,
      );

      expect(html).toContain('Connected');
      expect(html).toContain('Metrics');
      expect(html).toContain('No Results');
      expect(html).toContain('data-kgx-kind="canvas"');
    }
  });

  it('handles MultiDatePicker, EditButton, PasteButton, RenameButton, FullScreenCover, structural views, shapes, and gradients', async () => {
    const onDates = vi.fn();
    const onPaste = vi.fn();
    const onRename = vi.fn();
    const onCover = vi.fn();

    const mounted = mount(
      <KgxUiProvider design={mizu} mode="dark">
        <EditModeProvider>
          <RenameActionProvider onRename={onRename}>
            <VStack spacing={8}>
              <EditButton />
              <RenameButton />
              <PasteButton fallbackText="pasted-value" onPaste={onPaste} />
              <MultiDatePicker
                label="Dates"
                defaultValues={[new CalendarDate(2026, 6, 10)]}
                onChange={onDates}
              />
              <FullScreenCover isPresented onPresentedChange={onCover} title="Expanded View">
                <span>Full cover body</span>
              </FullScreenCover>
              <ForEach data={['A', 'B']}>{(item) => <GridRow>{item}</GridRow>}</ForEach>
              <EmptyView />
              <Color color="accent" />
              <GeometryReader>{({ size }) => <span>{`size:${size.width}`}</span>}</GeometryReader>
              <ScrollViewReader>
                {(proxy) => (
                  <ScrollAnchor id="item-1">
                    <Button size="sm" onPress={() => proxy.scrollTo('item-1')}>
                      Jump
                    </Button>
                  </ScrollAnchor>
                )}
              </ScrollViewReader>
              <PhaseAnimator phases={['one', 'two'] as const}>
                {(p) => <span>{`phase:${p}`}</span>}
              </PhaseAnimator>
              <KeyframeAnimator initialValue={{ y: 0 }} keyframes={[{ y: 10 }]}>
                {(v) => <span>{`kf:${v.y}`}</span>}
              </KeyframeAnimator>
              <Rectangle />
              <RoundedRectangle />
              <UnevenRoundedRectangle />
              <Circle />
              <Capsule />
              <Ellipse />
              <Path d="M 0 0 L 10 10" />
              <LinearGradient />
              <RadialGradient />
              <AngularGradient />
              <MeshGradient />
            </VStack>
          </RenameActionProvider>
        </EditModeProvider>
      </KgxUiProvider>,
    );

    const editBtn = Array.from(mounted.container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Edit'),
    );
    click(editBtn);
    expect(mounted.container.textContent).toContain('Done');

    const renameBtn = Array.from(mounted.container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Rename'),
    );
    click(renameBtn);
    expect(onRename).toHaveBeenCalledTimes(1);

    const pasteBtn = Array.from(mounted.container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Paste'),
    );
    click(pasteBtn);
    await act(async () => {
      await Promise.resolve();
    });
    expect(onPaste).toHaveBeenCalledWith('pasted-value');

    const day15 = mounted.container.querySelector('button[aria-label="2026-06-15"]');
    click(day15);
    expect(onDates).toHaveBeenCalled();
    expect(onDates.mock.calls[0]?.[0]?.length).toBe(2);

    expect(mounted.container.textContent).toContain('Full cover body');
    expect(mounted.container.querySelector('[data-kgx-kind="shape-circle"]')).toBeTruthy();
    expect(mounted.container.querySelector('[data-kgx-kind="linear-gradient"]')).toBeTruthy();
    expect(mounted.container.querySelector('[data-kgx-kind="mesh-gradient"]')).toBeTruthy();
    mounted.unmount();
  });
});
