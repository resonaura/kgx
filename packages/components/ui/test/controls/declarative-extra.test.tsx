/* SPDX-License-Identifier: Apache-2.0. */
// @vitest-environment happy-dom
import * as React from 'react';
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { mizu } from '@kgx/theme-mizu';
import {
  ContainerRelativeShape,
  ContainerShapeProvider,
  EllipticalGradient,
  FileExporter,
  FileImporter,
  Gauge,
  HSplitView,
  KgxUiProvider,
  List,
  ListRow,
  MaterialSurface,
  PhotosPicker,
  Picker,
  Searchable,
  SecureField,
  TabView,
  Text,
  TextFieldLink,
  TipView,
  ValueStepper,
  VSplitView,
} from '../../src/index.js';
import { mount } from '../web/mount.js';

function click(el: Element | null | undefined) {
  expect(el).toBeTruthy();
  act(() => {
    el!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

describe('Declarative extended controls, materials, and authentic interaction behavior', () => {
  it('increments, decrements, and clamps ValueStepper cleanly within bounds', () => {
    const onChange = vi.fn();
    const mounted = mount(
      <KgxUiProvider mode="dark" design={mizu}>
        <ValueStepper label="Copies" defaultValue={2} min={1} max={3} onChange={onChange} />
      </KgxUiProvider>,
    );

    expect(mounted.container.textContent).toContain('Copies');
    expect(mounted.container.textContent).toContain('2');

    const inc = mounted.container.querySelector('[aria-label="Increment"]');
    const dec = mounted.container.querySelector('[aria-label="Decrement"]');

    click(inc);
    expect(onChange).toHaveBeenLastCalledWith(3);
    // Clamped at max (3): further increment is a no-op.
    click(inc);
    expect(onChange).toHaveBeenCalledTimes(1);

    click(dec);
    click(dec);
    expect(onChange).toHaveBeenLastCalledWith(1);
    // Clamped at min (1): further decrement is a no-op.
    click(dec);
    expect(onChange).toHaveBeenCalledTimes(3);

    mounted.unmount();
  });

  it('renders SecureField as a real password input with autofill semantics and reveal toggle', () => {
    const mounted = mount(
      <KgxUiProvider mode="dark" design={mizu}>
        <SecureField
          name="account_password"
          autoComplete="new-password"
          defaultValue="s3cr3t!"
          aria-label="New Password"
        />
      </KgxUiProvider>,
    );

    const input = mounted.container.querySelector('input') as HTMLInputElement | null;
    expect(input).toBeTruthy();
    expect(input?.type).toBe('password');
    expect(input?.name).toBe('account_password');
    expect(input?.autocomplete).toBe('new-password');
    expect(input?.value).toBe('s3cr3t!');

    click(mounted.container.querySelector('[aria-label="Show password"]'));
    expect(input?.type).toBe('text');
    click(mounted.container.querySelector('[aria-label="Hide password"]'));
    expect(input?.type).toBe('password');

    mounted.unmount();
  });

  it('supports Picker wheel selection, TabView page switching, and ListRow swipeActions', () => {
    const onPick = vi.fn();
    const onPage = vi.fn();
    const onDelete = vi.fn();

    const mounted = mount(
      <KgxUiProvider mode="dark" design={mizu}>
        <div>
          <Picker
            label="Rate"
            pickerStyle="wheel"
            defaultSelection="60"
            onChange={onPick}
            options={[
              { value: '60', label: '60 Hz' },
              { value: '120', label: '120 Hz' },
              { value: '240', label: '240 Hz' },
            ]}
          />
          <TabView
            tabViewStyle="page"
            defaultSelection="a"
            onSelectionChange={onPage}
            items={[
              { id: 'a', label: 'First', content: <Text>Slide One</Text> },
              { id: 'b', label: 'Second', content: <Text>Slide Two</Text> },
            ]}
          />
          <List listStyle="insetGrouped">
            <ListRow
              swipeActions={[
                { id: 'del', label: 'Delete', role: 'destructive', onPress: onDelete },
              ]}
            >
              <Text>Inbox Item</Text>
            </ListRow>
          </List>
        </div>
      </KgxUiProvider>,
    );

    const wheelOption = Array.from(mounted.container.querySelectorAll('[role="option"]')).find(
      (el) => el.textContent?.includes('120 Hz'),
    );
    click(wheelOption);
    expect(onPick).toHaveBeenCalledWith('120');

    expect(mounted.container.textContent).toContain('Slide One');
    click(mounted.container.querySelector('[role="tab"][aria-label="Second"]'));
    expect(onPage).toHaveBeenCalledWith('b');
    expect(mounted.container.textContent).toContain('Slide Two');

    const delBtn = Array.from(mounted.container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Delete'),
    );
    click(delBtn);
    expect(onDelete).toHaveBeenCalledTimes(1);

    mounted.unmount();
  });

  it('renders TipView dismiss/actions, Searchable scopes, TextFieldLink, media/file pickers, splits, and materials', () => {
    const onDismiss = vi.fn();
    const onAction = vi.fn();
    const onExport = vi.fn();

    const mounted = mount(
      <KgxUiProvider mode="dark" design={mizu}>
        <div>
          <TipView
            title="Pro Tip"
            message="Press Cmd+K anywhere."
            onDismiss={onDismiss}
            actions={[{ id: 'go', label: 'Try Now', onPress: onAction }]}
          />
          <Searchable
            defaultQuery="glass"
            scopes={[
              { value: 'all', label: 'All' },
              { value: 'ui', label: 'UI' },
            ]}
            suggestions={['Liquid Glass', 'GlassRim']}
          >
            {({ query, scope }) => <Text>{`${scope}:${query}`}</Text>}
          </Searchable>
          <TextFieldLink label="Add Note" prompt="Note…" />
          <PhotosPicker
            defaultSelection={[
              { id: 'p1', name: 'hero.png', mimeType: 'image/png', sizeBytes: 2048 },
            ]}
          />
          <FileImporter allowedContentTypes={['.json']} />
          <FileExporter defaultFilename="out.json" content="{}" onCompletion={onExport} />
          <HSplitView>
            <Text>Left</Text>
            <Text>Right</Text>
          </HSplitView>
          <VSplitView>
            <Text>Top</Text>
            <Text>Bottom</Text>
          </VSplitView>
          <ContainerShapeProvider radiusPx={20}>
            <MaterialSurface material="regular" radiusPx={20}>
              <ContainerRelativeShape inset={6} fill="accent" height={32} />
            </MaterialSurface>
          </ContainerShapeProvider>
          <EllipticalGradient width={120} height={60} />
          <Gauge value={72} gaugeStyle="accessoryCircular" label="CPU" />
          <Gauge
            value={45}
            gaugeStyle="accessoryLinear"
            minimumValueLabel="0"
            maximumValueLabel="100"
          />
        </div>
      </KgxUiProvider>,
    );

    expect(mounted.container.textContent).toContain('all:glass');
    expect(mounted.container.textContent).toContain('hero.png');
    expect(mounted.container.textContent).toContain('2.0 KB');
    expect(
      mounted.container.querySelector('[data-kgx-kind="container-relative-shape"]'),
    ).toBeTruthy();
    expect(mounted.container.querySelector('[data-kgx-kind="material-surface"]')).toBeTruthy();
    expect(mounted.container.querySelector('[data-kgx-kind="elliptical-gradient"]')).toBeTruthy();

    const tryBtn = Array.from(mounted.container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Try Now'),
    );
    click(tryBtn);
    expect(onAction).toHaveBeenCalledTimes(1);

    click(mounted.container.querySelector('[aria-label="Dismiss tip"]'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(mounted.container.querySelector('[data-kgx-kind="tip-view"]')).toBeNull();

    const exportBtn = Array.from(mounted.container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Export'),
    );
    click(exportBtn);
    expect(onExport).toHaveBeenCalledWith('out.json');

    mounted.unmount();
  });
});
