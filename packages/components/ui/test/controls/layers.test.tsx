// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** What opens over the page is one surface with one outline, whoever draws it. */
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mizu } from '@kgx/theme-mizu';
import {
  Button,
  DatePicker,
  Dropdown,
  HoverCard,
  KgxUiProvider,
  ListBox,
  Popover,
  Select,
  Text,
} from '../../src/index.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const layers: Readonly<Record<string, React.ReactElement>> = {
  Popover: (
    <Popover defaultOpen>
      <Popover.Trigger>
        <Button>Open</Button>
      </Popover.Trigger>
      <Popover.Content>
        <Text>Inside</Text>
      </Popover.Content>
    </Popover>
  ),
  Dropdown: (
    <Dropdown defaultOpen>
      <Dropdown.Trigger>
        <Button>Open</Button>
      </Dropdown.Trigger>
      <Dropdown.Popover>
        <Dropdown.Menu aria-label="Menu">
          <Dropdown.Item id="a">Inside</Dropdown.Item>
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  ),
  Select: (
    <Select defaultOpen aria-label="Room">
      <Select.Trigger>
        <Select.Value />
      </Select.Trigger>
      <Select.Popover>
        <ListBox aria-label="Rooms">
          <ListBox.Item id="hall">Inside</ListBox.Item>
        </ListBox>
      </Select.Popover>
    </Select>
  ),
  HoverCard: (
    <HoverCard defaultOpen>
      <HoverCard.Trigger>
        <Button>Open</Button>
      </HoverCard.Trigger>
      <HoverCard.Content>
        <Text>Inside</Text>
      </HoverCard.Content>
    </HoverCard>
  ),
  DatePicker: <DatePicker defaultOpen aria-label="Day" />,
};

/** The boxes from the layer inwards that have an outline of their own around all of the content. */
function outlines(): number {
  const layer = document.querySelector('[data-kgx-kind="popover"], [popover], [role="dialog"]');
  if (!(layer instanceof HTMLElement)) throw new Error('nothing is open');
  let count = 0;
  for (let box: Element | null = layer; box instanceof HTMLElement;) {
    const { borderTopWidth: width, borderTopStyle: style } = box.style;
    if (Number.parseFloat(width) > 0 && style !== 'none') count++;
    const parts: Element[] = [...box.children].filter((part) => !part.hasAttribute('aria-hidden'));
    box = parts.length === 1 ? (parts[0] ?? null) : null;
  }
  return count;
}

describe('a layer over the page', () => {
  it.each(Object.keys(layers))('has one outline: %s', (name) => {
    act(() =>
      root.render(
        <KgxUiProvider design={mizu} mode="dark" viewport={{ reducedMotion: true }}>
          {layers[name]}
        </KgxUiProvider>,
      ),
    );
    // The kit's own layers may have a rim and no border at all.
    expect(outlines()).toBeLessThanOrEqual(1);
    expect(document.body.textContent).toMatch(/Inside|\d/);
  });
});
