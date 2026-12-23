// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { leftmostScroll } from '@kgx/host';
import { mizu } from '@kgx/theme-mizu';
import { DOM_HOST_ADAPTER } from '@kgx/renderer-dom';
import {
  Agenda,
  CalendarDate,
  CodeBlock,
  InputOTP,
  KgxDialog,
  KgxIcon,
  KgxPopover,
  KgxUiProvider,
  RadioGroup,
  type AdaptiveFacts,
} from '@kgx/ui';
import { readingKey } from '../../src/adaptive/direction.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

const RTL: AdaptiveFacts = { direction: 'rtl' };
const LTR: AdaptiveFacts = { direction: 'ltr' };
let root: Root | null = null;

function show(node: React.ReactNode, facts: AdaptiveFacts): HTMLElement {
  const page = document.createElement('div');
  document.body.append(page);
  root = createRoot(page);
  act(() =>
    root?.render(
      <KgxUiProvider host={DOM_HOST_ADAPTER} design={mizu} mode="dark" adaptive={facts}>
        {node}
      </KgxUiProvider>,
    ),
  );
  return page;
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

function press(target: Element | undefined | null, key: string): void {
  if (!target) throw Error('nothing to press a key on');
  act(() => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  });
}

describe('writing from right to left', () => {
  it('turns the arrows to the side and no other key', () => {
    expect(readingKey('ArrowLeft', true)).toBe('ArrowRight');
    expect(readingKey('ArrowRight', true)).toBe('ArrowLeft');
    expect(readingKey('ArrowDown', true)).toBe('ArrowDown');
    expect(readingKey('ArrowLeft', false)).toBe('ArrowLeft');
  });

  it('points an arrow named by its side the other way', () => {
    const drawing = (name: string, facts: AdaptiveFacts) => {
      const html = show(<KgxIcon name={name} />, facts).querySelector('svg')?.innerHTML;
      act(() => root?.unmount());
      return html;
    };
    const right = drawing('chevron-right', LTR);
    expect(drawing('chevron-left', RTL)).toBe(right);
    expect(drawing('chevron-right', RTL)).toBe(drawing('chevron-left', LTR));
    expect(drawing('chevron-right', RTL)).not.toBe(right);
    expect(drawing('chevron-down', RTL)).toBe(drawing('chevron-down', LTR));
  });

  it('goes on to the next choice with the arrow that points at it', () => {
    const onChange = vi.fn();
    const items = ['Heat', 'Cool', 'Dry'].map((label) => ({ value: label, label }));
    const page = show(<RadioGroup items={items} value="Cool" onChange={onChange} />, RTL);
    press(page.querySelectorAll('[role=radio]')[1], 'ArrowLeft');
    expect(onChange).toHaveBeenLastCalledWith('Dry');
    press(page.querySelectorAll('[role=radio]')[1], 'ArrowRight');
    expect(onChange).toHaveBeenLastCalledWith('Heat');
  });

  it('keeps code and one-time codes from left to right', () => {
    const page = show(
      <>
        <CodeBlock code="const a = 1;" language="ts" />
        <InputOTP value="12" maxLength={4} onChange={() => undefined} />
      </>,
      RTL,
    );
    const code = page.querySelector<HTMLElement>('[data-kgx-kind=code-highlight]');
    expect(code?.style.direction).toBe('ltr');
    const slots = page.querySelector('[data-kgx-kind=input-otp-slot]')?.closest('[style*=ltr]');
    expect(slots).toBeTruthy();
  });

  it('counts a scroller from its left edge, however the browser counts', () => {
    const page = show(<div data-row />, RTL);
    const row = page.querySelector('[data-row]');
    if (!(row instanceof HTMLElement)) throw Error('no row');
    Object.defineProperties(row, { scrollWidth: { value: 500 }, clientWidth: { value: 200 } });
    expect(leftmostScroll(row)).toBe(0);
    row.style.direction = 'rtl';
    expect(leftmostScroll(row)).toBe(-300);
  });

  it('puts what lasts for days on the side where the week starts', () => {
    const agenda = (facts: AdaptiveFacts) => {
      const page = show(
        <Agenda
          view="week"
          defaultDate={new CalendarDate(2026, 6, 15)}
          events={[
            {
              id: 'trip',
              title: 'Trip',
              start: new CalendarDate(2026, 6, 16),
              end: new CalendarDate(2026, 6, 18),
              allDay: true,
            },
          ]}
        />,
        facts,
      );
      const card = page.querySelector('[data-kgx-kind=agenda-all-day-event]');
      const place = card?.parentElement;
      if (!place) throw Error('no event');
      const { left, right } = place.style;
      act(() => root?.unmount());
      return { left, right };
    };
    const [ltr, rtl] = [agenda(LTR), agenda(RTL)];
    expect(ltr.left).not.toBe('');
    expect(rtl).toEqual({ left: ltr.right, right: ltr.left });
  });
});

describe('what is drawn over the page', () => {
  it('says to the portal which way the page is written', () => {
    const told: (string | undefined)[] = [];
    const page = document.createElement('div');
    document.body.append(page);
    root = createRoot(page);
    act(() =>
      root?.render(
        <KgxUiProvider
          host={DOM_HOST_ADAPTER}
          design={mizu}
          mode="dark"
          adaptive={RTL}
          portal={(node, options) => {
            told.push(options?.direction);
            return node;
          }}
        >
          <KgxDialog open onOpenChange={() => undefined} title="Title">
            Words
          </KgxDialog>
        </KgxUiProvider>,
      ),
    );
    expect(new Set(told)).toEqual(new Set(['rtl']));
  });

  it('turns the surface of a popover, which a phone puts into a window of its own', () => {
    const popover = (
      <KgxPopover id="card" open onOpenChange={() => undefined} trigger="Open">
        Words
      </KgxPopover>
    );
    show(popover, RTL);
    expect(document.getElementById('card')?.style.direction).toBe('rtl');
    act(() => root?.unmount());
    document.body.replaceChildren();
    show(popover, LTR);
    expect(document.getElementById('card')?.style.direction).toBe('');
  });
});
