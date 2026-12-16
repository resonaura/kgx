/* SPDX-License-Identifier: Apache-2.0. */
// @vitest-environment happy-dom
import * as React from 'react';
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { mizu } from '@kgx/theme-mizu';
import {
  Button,
  ConcentricRectangle,
  EditButton,
  EditModeProvider,
  Glass,
  GlassEffectContainer,
  KgxUiProvider,
  List,
  ListRow,
  NavigationLink,
  NavigationStack,
  Picker,
  PopoverTip,
  SymbolView,
  Text,
} from '../../src/index.js';
import { mount } from '../web/mount.js';

function click(el: Element | null | undefined) {
  expect(el).toBeTruthy();
  act(() => {
    el!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

describe('Spatial and adaptive KGX primitives', () => {
  it('renders GlassEffectContainer with ConcentricRectangle and Glass children', () => {
    const mounted = mount(
      <KgxUiProvider mode="dark" design={mizu}>
        <GlassEffectContainer spacing={10} radiusPx={24} ambientTint="accent">
          <Glass interactive>
            <Text>Glass Item</Text>
          </Glass>
          <ConcentricRectangle inset={6}>
            <Text>Concentric Child</Text>
          </ConcentricRectangle>
        </GlassEffectContainer>
      </KgxUiProvider>,
    );

    expect(mounted.container.textContent).toContain('Glass Item');
    expect(mounted.container.textContent).toContain('Concentric Child');
    const concentric = mounted.container.querySelector(
      '[data-kgx-kind="container-relative-shape"]',
    );
    expect(concentric).toBeTruthy();

    mounted.unmount();
  });

  it('opens PopoverTip on trigger click and dismisses cleanly', () => {
    const onDismiss = vi.fn();
    const mounted = mount(
      <KgxUiProvider mode="dark" design={mizu}>
        <PopoverTip
          title="Quick Tip"
          message="Tap to customize material blur."
          onDismiss={onDismiss}
        >
          <Button size="sm">Info</Button>
        </PopoverTip>
      </KgxUiProvider>,
    );

    expect(mounted.container.textContent).not.toContain('Quick Tip');
    click(
      Array.from(mounted.container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Info'),
      ),
    );
    expect(document.body.textContent).toContain('Quick Tip');

    const dismissBtn = document.body.querySelector('[aria-label="Dismiss tip"]');
    click(dismissBtn);
    expect(onDismiss).toHaveBeenCalledTimes(1);

    mounted.unmount();
  });

  it('renders SymbolView with rendering modes and handles bounce triggers', () => {
    const mounted = mount(
      <KgxUiProvider mode="dark" design={mizu}>
        <SymbolView
          systemName="sparkles"
          renderingMode="palette"
          effect="bounce"
          trigger={1}
          label="Sparkles symbol"
        />
      </KgxUiProvider>,
    );

    const node = mounted.container.querySelector('[data-kgx-kind="symbol-view"]');
    expect(node).toBeTruthy();
    expect(node?.getAttribute('data-rendering-mode')).toBe('palette');
    expect(node?.getAttribute('data-effect')).toBe('bounce');

    mounted.unmount();
  });

  it('supports Picker palette selection and wheel keyboard navigation', () => {
    const onPalette = vi.fn();
    const onWheel = vi.fn();

    const mounted = mount(
      <KgxUiProvider mode="dark" design={mizu}>
        <div>
          <Picker
            label="Tool"
            pickerStyle="palette"
            defaultSelection="a"
            onChange={onPalette}
            options={[
              { value: 'a', label: 'Brush', icon: 'sparkles' },
              { value: 'b', label: 'Wrench', icon: 'wrench' },
            ]}
          />
          <Picker
            label="Speed"
            pickerStyle="wheel"
            defaultSelection="1x"
            onChange={onWheel}
            options={[
              { value: '1x', label: '1x' },
              { value: '2x', label: '2x' },
            ]}
          />
        </div>
      </KgxUiProvider>,
    );

    const wrenchBtn = Array.from(mounted.container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Wrench'),
    );
    click(wrenchBtn);
    expect(onPalette).toHaveBeenCalledWith('b');

    const listbox = mounted.container.querySelector('[role="listbox"]') as HTMLElement | null;
    expect(listbox).toBeTruthy();

    // Verify 3D cylindrical transform applied to off-center options.
    const opts = Array.from(mounted.container.querySelectorAll('[role="option"]')) as HTMLElement[];
    expect(opts[0]?.style.transform).toContain('scaleY(1)');
    expect(opts[1]?.style.transform).toContain('scaleY(0.');
    expect(opts[1]?.style.transform).toContain('scaleX(0.');

    // Keyboard navigation.
    act(() => {
      listbox!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    });
    expect(onWheel).toHaveBeenCalledWith('2x');

    // Trackpad/mouse wheel scroll up back to 1x.
    act(() => {
      listbox!.dispatchEvent(
        new WheelEvent('wheel', { deltaY: -40, bubbles: true, cancelable: true }),
      );
    });
    expect(onWheel).toHaveBeenLastCalledWith('1x');

    // Pointer drag down -> up to 2x.
    act(() => {
      listbox!.dispatchEvent(
        new PointerEvent('pointerdown', {
          pointerId: 1,
          pointerType: 'mouse',
          button: 0,
          clientY: 100,
          bubbles: true,
        }),
      );
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          pointerId: 1,
          pointerType: 'mouse',
          clientY: 55,
          bubbles: true,
        }),
      );
      window.dispatchEvent(
        new PointerEvent('pointerup', {
          pointerId: 1,
          pointerType: 'mouse',
          clientY: 55,
          bubbles: true,
        }),
      );
    });
    expect(onWheel).toHaveBeenLastCalledWith('2x');

    mounted.unmount();
  });

  it('supports List refresh bar, ListRow badges/accessories, and EditMode deletion', async () => {
    const onRefresh = vi.fn(async () => undefined);
    const onDelete = vi.fn();

    const mounted = mount(
      <KgxUiProvider mode="dark" design={mizu}>
        <EditModeProvider>
          <EditButton editLabel="Edit" doneLabel="Done" />
          <List listStyle="insetGrouped" onRefresh={onRefresh}>
            <ListRow icon="sparkles" badge="NEW" accessory="disclosure" onDelete={onDelete}>
              <Text>Display</Text>
            </ListRow>
          </List>
        </EditModeProvider>
      </KgxUiProvider>,
    );

    expect(mounted.container.textContent).toContain('NEW');
    expect(mounted.container.querySelector('[aria-label="Delete item"]')).toBeNull();

    const reloadBtn = Array.from(mounted.container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Reload'),
    );
    await act(async () => {
      reloadBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onRefresh).toHaveBeenCalledTimes(1);

    const editBtn = Array.from(mounted.container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Edit'),
    );
    click(editBtn);

    const deleteBtn = mounted.container.querySelector('[aria-label="Delete item"]');
    expect(deleteBtn).toBeTruthy();
    click(deleteBtn);
    expect(onDelete).toHaveBeenCalledTimes(1);

    mounted.unmount();
  });

  it('routes NavigationLink value destinations through NavigationStack.resolveDestination', () => {
    const mounted = mount(
      <KgxUiProvider mode="dark" design={mizu}>
        <NavigationStack
          navigationTitle="Root"
          resolveDestination={(value) => ({
            title: String(value),
            render: () => <Text>{`Detail for ${String(value)}`}</Text>,
          })}
        >
          <NavigationLink value="Shaders" badge="2">
            Open Shaders
          </NavigationLink>
        </NavigationStack>
      </KgxUiProvider>,
    );

    expect(mounted.container.textContent).toContain('Open Shaders');
    const link = mounted.container.querySelector('[data-kgx-kind="navigation-link"]');
    click(link);
    expect(mounted.container.textContent).toContain('Detail for Shaders');

    const backBtn = Array.from(mounted.container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Back'),
    );
    click(backBtn);
    expect(mounted.container.textContent).toContain('Open Shaders');

    mounted.unmount();
  });
});
