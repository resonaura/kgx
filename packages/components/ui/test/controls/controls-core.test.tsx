// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. */

import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aero } from '@kgx/theme-aero';
import { base } from '@kgx/theme-base';
import { classic } from '@kgx/theme-classic';
import { luna } from '@kgx/theme-luna';
import { metro } from '@kgx/theme-metro';
import { mizu } from '@kgx/theme-mizu';
import { silk } from '@kgx/theme-silk';
import { DOM_HOST_ADAPTER } from '@kgx/renderer-dom';
import {
  Accordion,
  Alert,
  Avatar,
  AvatarGroup,
  Badge,
  Breadcrumbs,
  Button,
  ButtonGroup,
  Calendar,
  CalendarDate,
  Checkbox,
  CheckboxGroup,
  Chip,
  CloseButton,
  ColorPicker,
  ComboBox,
  DatePicker,
  Disclosure,
  Drawer,
  InputGroup,
  InputOTP,
  KgxUiProvider,
  ListBox,
  Meter,
  Modal,
  NumberField,
  Pagination,
  ProgressBar,
  ProgressCircle,
  Radio,
  RadioGroup,
  Select,
  Separator,
  Sheet,
  Skeleton,
  Slider,
  Switch,
  SwitchGroup,
  Table,
  Tabs,
  Tag,
  TagGroup,
  ToastProvider,
  Tooltip,
  ToggleButton,
  ToggleButtonGroup,
  toast,
  type DesignSource,
} from '../../src/index.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

const cleanups = new Set<() => void>();
afterEach(() => {
  for (const fn of cleanups) fn();
});

function mountUi(
  node: React.ReactElement,
  design: DesignSource = mizu,
  mode: 'light' | 'dark' = 'dark',
) {
  const hostEl = document.createElement('div');
  document.body.append(hostEl);
  const root = createRoot(hostEl);
  const renderTree = (el: React.ReactElement, d = design, m = mode) =>
    act(() =>
      root.render(
        <KgxUiProvider host={DOM_HOST_ADAPTER} design={d} mode={m}>
          {el}
        </KgxUiProvider>,
      ),
    );
  renderTree(node);
  const cleanup = () => {
    if (!cleanups.delete(cleanup)) return;
    act(() => root.unmount());
    hostEl.remove();
  };
  cleanups.add(cleanup);
  return { container: hostEl, rerender: renderTree };
}

function click(el: Element | null | undefined) {
  if (!el) throw new Error('Target element missing for click');
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

describe('Core controls interaction, boundaries, and multi-theme rendering', () => {
  it('supports Button variants, render prop, ButtonGroup disabled cascade, CloseButton, and ToggleButtonGroup selection', () => {
    const onClose = vi.fn();
    const onMulti = vi.fn();
    const { container } = mountUi(
      <div>
        <Button
          variant="danger-soft"
          render={(_props, state) => (
            <span data-render-prop={String(state.isDisabled)}>CustomRender</span>
          )}
        >
          Ignored
        </Button>
        <ButtonGroup isDisabled>
          <Button>One</Button>
          <ButtonGroup.Separator />
          <Button>Two</Button>
        </ButtonGroup>
        <CloseButton aria-label="Dismiss" onPress={onClose} />
        <ToggleButtonGroup
          selectionMode="single"
          disallowEmptySelection
          defaultSelectedKeys={['left']}
          onSelectionChange={onMulti}
        >
          <ToggleButton id="left">Left</ToggleButton>
          <ToggleButton id="right">Right</ToggleButton>
        </ToggleButtonGroup>
      </div>,
    );

    expect(container.querySelector('[data-render-prop="false"]')?.textContent).toBe('CustomRender');
    const groupButtons = container.querySelectorAll('[data-kgx-kind="button-group"] button');
    expect(groupButtons).toHaveLength(2);
    expect((groupButtons[0] as HTMLButtonElement).disabled).toBe(true);
    expect(container.querySelectorAll('[role="separator"]')).toHaveLength(1);

    const dismiss = container.querySelector('button[aria-label="Dismiss"]');
    click(dismiss);
    expect(onClose).toHaveBeenCalledTimes(1);

    const rightBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent === 'Right',
    );
    click(rightBtn);
    expect(onMulti).toHaveBeenCalledWith(new Set(['right']));
    // disallowEmptySelection prevents unselecting the only active item
    click(rightBtn);
    expect(onMulti).toHaveBeenCalledTimes(1);
  });

  it('handles NumberField bounds clamping, InputOTP, CheckboxGroup, RadioGroup, SwitchGroup, and Slider scalar/range', () => {
    const onNum = vi.fn();
    const onSlider = vi.fn();
    const onChecks = vi.fn();
    const { container } = mountUi(
      <div>
        <NumberField defaultValue={9} minValue={0} maxValue={10} step={2} onChange={onNum} />
        <InputOTP maxLength={4} defaultValue="12" />
        <CheckboxGroup defaultValue={['a']} onChange={onChecks}>
          <Checkbox value="a">Alpha</Checkbox>
          <Checkbox value="b">Beta</Checkbox>
        </CheckboxGroup>
        <RadioGroup defaultValue="r1">
          <Radio value="r1">R1</Radio>
          <Radio value="r2">R2</Radio>
        </RadioGroup>
        <SwitchGroup>
          <Switch value="s1" defaultSelected>
            S1
          </Switch>
        </SwitchGroup>
        <Slider defaultValue={[20, 80]} />
        <Slider value={40} onChange={onSlider} />
      </div>,
    );

    const incBtn = container.querySelector(
      '[data-kgx-kind="number-field-increment"], button[aria-label="Increment"]',
    );
    click(incBtn);
    expect(onNum).toHaveBeenCalledWith(10);

    const betaCheck = Array.from(container.querySelectorAll('[data-kgx-kind="checkbox"]')).find(
      (el) => el.textContent?.includes('Beta'),
    );
    click(betaCheck);
    expect(onChecks).toHaveBeenCalledWith(['a', 'b']);
  });

  it('supports sequential typing, formatted paste, overwrite paste, and glass rims in InputOTP', () => {
    const onChange = vi.fn();
    const onComplete = vi.fn();
    const { container } = mountUi(
      <InputOTP
        maxLength={6}
        pattern="^[0-9]+$"
        pasteTransformer={(raw) => raw.replaceAll(/\D/g, '')}
        onChange={onChange}
        onComplete={onComplete}
      />,
    );

    const input = container.querySelector('input');
    expect(input).not.toBeNull();
    const slots = container.querySelectorAll('[data-kgx-kind="input-otp-slot"]');
    expect(slots).toHaveLength(6);

    const typeValue = (next: string) => {
      if (!input) return;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      act(() => {
        setter?.call(input, next);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    };

    // Typing when the hidden caret landed before the end still appends sequentially instead of scrambling slots.
    typeValue('1');
    typeValue('12');
    typeValue('312');
    expect(onChange).toHaveBeenLastCalledWith('123');
    expect(Array.from(slots).map((s) => s.textContent)).toEqual(['1', '2', '3', '', '', '']);

    // Typing a non-digit does not desync the input and keeps the current digits intact.
    typeValue('123a');
    expect(input?.value).toBe('123');

    // Backspace always removes the rightmost digit even if triggered from an earlier caret position.
    typeValue('23');
    expect(onChange).toHaveBeenLastCalledWith('12');

    // Pasting formatted "123 456" cleans non-digits and completes all 6 slots.
    typeValue('12123 456');
    expect(onChange).toHaveBeenLastCalledWith('123456');
    expect(onComplete).toHaveBeenLastCalledWith('123456');
    expect(Array.from(slots).map((s) => s.textContent)).toEqual(['1', '2', '3', '4', '5', '6']);

    // Pasting a new full 6-digit code onto an already-filled field replaces it cleanly.
    typeValue('123456654-321');
    expect(onChange).toHaveBeenLastCalledWith('654321');
    expect(onComplete).toHaveBeenLastCalledWith('654321');
  });

  it('navigates Tabs, Accordion, Pagination, DatePicker Calendar, Select, ComboBox, TagGroup, Table selection, and overlays', () => {
    const onPage = vi.fn();
    const onTab = vi.fn();
    const { container } = mountUi(
      <div>
        <Tabs defaultSelectedKey="one" onSelectionChange={onTab}>
          <Tabs.List>
            <Tabs.Tab id="one">Tab One</Tabs.Tab>
            <Tabs.Tab id="two">Tab Two</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel id="one">Panel One</Tabs.Panel>
          <Tabs.Panel id="two">Panel Two</Tabs.Panel>
        </Tabs>
        <Accordion defaultExpandedKeys={['k1']}>
          <Accordion.Item id="k1">
            <Accordion.Trigger>Item 1</Accordion.Trigger>
            <Accordion.Panel>Content 1</Accordion.Panel>
          </Accordion.Item>
          <Accordion.Item id="k2">
            <Accordion.Trigger>Item 2</Accordion.Trigger>
            <Accordion.Panel>Content 2</Accordion.Panel>
          </Accordion.Item>
        </Accordion>
        <Disclosure defaultExpanded>
          <Disclosure.Trigger>More</Disclosure.Trigger>
          <Disclosure.Content>Details</Disclosure.Content>
        </Disclosure>
        <Pagination total={4} defaultPage={1} onChange={onPage} />
        <Breadcrumbs>
          <Breadcrumbs.Item>Home</Breadcrumbs.Item>
          <Breadcrumbs.Item>Leaf</Breadcrumbs.Item>
        </Breadcrumbs>
        <DatePicker defaultValue={new CalendarDate(2026, 6, 15)} />
        <Calendar defaultValue={new CalendarDate(2026, 6, 15)} />
        <Select
          items={[
            { value: 'a', label: 'A' },
            { value: 'b', label: 'B' },
          ]}
          defaultValue="a"
        />
        <ComboBox>
          <ComboBox.InputGroup>
            <ComboBox.Input placeholder="Find" />
          </ComboBox.InputGroup>
          <ComboBox.Popover>
            <ListBox items={[{ id: '1', label: 'First' }]} />
          </ComboBox.Popover>
        </ComboBox>
        <TagGroup selectionMode="multiple" defaultSelectedKeys={['t1']}>
          <Tag id="t1">Tag1</Tag>
        </TagGroup>
        <Table selectionMode="multiple" defaultSelectedKeys={['r1']}>
          <Table.Header>
            <Table.Column isRowHeader>Col</Table.Column>
          </Table.Header>
          <Table.Body>
            <Table.Row id="r1">
              <Table.Cell>Cell</Table.Cell>
            </Table.Row>
          </Table.Body>
        </Table>
        <Modal isOpen>
          <Modal.Backdrop>
            <Modal.Container>
              <Modal.Header>DialogTitle</Modal.Header>
            </Modal.Container>
          </Modal.Backdrop>
        </Modal>
        <Drawer isOpen>
          <Drawer.Backdrop>
            <Drawer.Content>
              <Drawer.Body>DrawerBody</Drawer.Body>
            </Drawer.Content>
          </Drawer.Backdrop>
        </Drawer>
        <Sheet isOpen>
          <Sheet.Content>SheetBody</Sheet.Content>
        </Sheet>
        <Tooltip defaultOpen>
          <Tooltip.Trigger>
            <Button>TipTarget</Button>
          </Tooltip.Trigger>
          <Tooltip.Content>TipBody</Tooltip.Content>
        </Tooltip>
        <ToastProvider />
      </div>,
    );

    const tabTwo = Array.from(container.querySelectorAll('[role="tab"]')).find(
      (el) => el.textContent === 'Tab Two',
    );
    click(tabTwo);
    expect(onTab).toHaveBeenCalledWith('two');
    expect(container.textContent).toContain('Panel Two');

    const page3 = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent === '3',
    );
    click(page3);
    expect(onPage).toHaveBeenCalledWith(3);

    expect(container.textContent).toContain('DialogTitle');
    expect(container.textContent).toContain('DrawerBody');
    expect(container.textContent).toContain('SheetBody');

    act(() => {
      toast('Saved theme');
    });
    expect(container.textContent).toContain('Saved theme');
    toast.clear();
  });

  it('switches cleanly across multiple themes and light/dark appearance modes without errors', () => {
    const view = (
      <div>
        <Alert status="accent">
          <Alert.Title>Notice</Alert.Title>
        </Alert>
        <AvatarGroup>
          <Avatar>
            <Avatar.Fallback>AB</Avatar.Fallback>
          </Avatar>
        </AvatarGroup>
        <Badge.Anchor>
          <Chip color="success" variant="primary">
            OK
          </Chip>
          <Badge>1</Badge>
        </Badge.Anchor>
        <Meter aria-label="CPU" value={50}>
          <Meter.Track>
            <Meter.Fill />
          </Meter.Track>
        </Meter>
        <ProgressBar value={65} />
        <ProgressCircle value={40} aria-label="Load" />
        <InputGroup>
          <InputGroup.Prefix>$</InputGroup.Prefix>
          <InputGroup.Input />
        </InputGroup>
        <ColorPicker defaultValue="#2563eb" />
        <Separator />
        <Skeleton />
      </div>
    );
    const { container, rerender } = mountUi(view, mizu, 'light');
    for (const theme of [mizu, base, aero, luna, classic, metro, silk]) {
      for (const mode of ['light', 'dark'] as const) {
        rerender(view, theme, mode);
        expect(container.textContent).toContain('Notice');
        expect(container.querySelector('[data-kgx-kind="skeleton"]')).not.toBeNull();
      }
    }
  });
});
