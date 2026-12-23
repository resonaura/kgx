// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. */

/** What a surface hears of a finger, over react-native-web. The events are made up, not touched. */
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Animated, type ViewProps } from 'react-native';
import { createDefaultShaderRegistry, DEFAULT_VIEWPORT, Theme, type UiStyleSpec } from '@kgx/ir';
import type { HostBoxProps, RenderContext } from '@kgx/host';

vi.mock('react-native', async () => import('react-native-web'));
vi.mock('react-native-svg', () => ({ SvgXml: () => <i /> }));
vi.mock('expo-gl', () => ({}));

const { REACT_NATIVE_CONTENT_HOST } = await import('../src/host.js');
const { useSurfacePointer } = await import('../src/host/pointer.js');
const { ScrollSurfaceContext } = await import('../src/host/layout/sticky.js');

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

const context: RenderContext = {
  theme: Theme.default.forAppearance('dark'),
  viewport: { ...DEFAULT_VIEWPORT, width: 390, height: 844 },
  shaderRegistry: createDefaultShaderRegistry(),
};
const style: UiStyleSpec = {};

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

const box = (props: Partial<HostBoxProps>) =>
  REACT_NATIVE_CONTENT_HOST.renderBox({ style, ...props }, context);

interface Point {
  readonly id?: number;
  readonly x: number;
  readonly y: number;
}

function touch(target: Element, type: string, { id = 0, x, y }: Point): void {
  const point = { identifier: id, pageX: x, pageY: y, clientX: x, clientY: y, target };
  const event = new Event(type, { bubbles: true, cancelable: true });
  Reflect.set(event, 'changedTouches', [point]);
  Reflect.set(event, 'touches', type === 'touchend' || type === 'touchcancel' ? [] : [point]);
  Reflect.set(event, 'targetTouches', []);
  act(() => {
    target.dispatchEvent(event);
  });
}

const find = (id: string): HTMLElement => {
  const node = container.querySelector<HTMLElement>(`#${id}`);
  if (!node) throw new Error(`Nothing has the id ${id}`);
  return node;
};

function surface() {
  const heard: string[] = [];
  act(() =>
    root.render(
      box({
        id: 'track',
        onPointerDownEvent: ({ clientX, buttons }) => heard.push(`down ${clientX} ${buttons}`),
        onPointerMoveEvent: ({ clientX }) => heard.push(`move ${clientX}`),
        onPointerUpEvent: ({ clientX }) => heard.push(`up ${clientX}`),
        onPointerCancel: () => heard.push('cancel'),
        children: box({ id: 'choice', role: 'button', ariaLabel: 'One', onPress: () => undefined }),
      }),
    ),
  );
  return heard;
}

describe('a surface that follows a finger', () => {
  it('hears it from the moment it comes down, also on a button inside', () => {
    const heard = surface();
    const choice = find('choice');
    touch(choice, 'touchstart', { x: 10, y: 5 });
    expect(heard).toEqual(['down 10 1']);
    touch(choice, 'touchmove', { x: 30, y: 6 });
    touch(choice, 'touchend', { x: 32, y: 6 });
    expect(heard).toEqual(['down 10 1', 'move 30', 'up 32']);
  });

  it('lets go when the system takes the finger away, and can be touched again', () => {
    const heard = surface();
    const choice = find('choice');
    touch(choice, 'touchstart', { x: 10, y: 5 });
    touch(choice, 'touchcancel', { x: 10, y: 60 });
    touch(choice, 'touchend', { x: 10, y: 60 });
    expect(heard).toEqual(['down 10 1', 'cancel']);
    touch(choice, 'touchstart', { x: 12, y: 5 });
    expect(heard.at(-1)).toBe('down 12 1');
  });

  it('follows one finger, and leaves a second one alone', () => {
    const heard = surface();
    const choice = find('choice');
    touch(choice, 'touchstart', { id: 3, x: 10, y: 5 });
    touch(choice, 'touchstart', { id: 4, x: 90, y: 5 });
    touch(choice, 'touchmove', { id: 4, x: 95, y: 5 });
    touch(choice, 'touchend', { id: 4, x: 95, y: 5 });
    expect(heard).toEqual(['down 10 1']);
    touch(choice, 'touchend', { id: 3, x: 11, y: 5 });
    expect(heard).toEqual(['down 10 1', 'up 11']);
  });
});

/** Whether the surface takes a drag from the scroller around it. */
function takes(scroller: { readonly horizontal: boolean; readonly room: boolean }) {
  let handlers: ViewProps = {};
  function Probe() {
    handlers = useSurfacePointer({ style, onPointerMoveEvent: () => undefined }).handlers;
    return null;
  }
  const around = {
    horizontal: scroller.horizontal,
    offset: new Animated.Value(0),
    content: () => null,
    canPan: () => scroller.room,
  };
  act(() =>
    root.render(
      <ScrollSurfaceContext.Provider value={around}>
        <Probe />
      </ScrollSurfaceContext.Provider>,
    ),
  );
  const { onTouchStart, onMoveShouldSetResponder } = handlers;
  if (!onTouchStart || !onMoveShouldSetResponder) throw new Error('The surface follows no finger');
  const at = (x: number, y: number) => {
    const place = { pageX: x, pageY: y };
    return [{ nativeEvent: { ...place, changedTouches: [{ identifier: 0, ...place }] } }];
  };
  Reflect.apply(onTouchStart, undefined, at(50, 50));
  return {
    sideways: Reflect.apply(onMoveShouldSetResponder, undefined, at(80, 54)),
    upwards: Reflect.apply(onMoveShouldSetResponder, undefined, at(54, 20)),
  };
}

describe('a surface inside a scroller', () => {
  it('leaves a drag up or down to a page that can scroll', () => {
    expect(takes({ horizontal: false, room: true })).toEqual({ sideways: true, upwards: false });
    expect(takes({ horizontal: false, room: false })).toEqual({ sideways: true, upwards: true });
  });

  it('leaves every drag to a rail that can scroll sideways', () => {
    expect(takes({ horizontal: true, room: true })).toEqual({ sideways: false, upwards: false });
    expect(takes({ horizontal: true, room: false }).sideways).toBe(true);
  });
});

describe('a box that hears presses', () => {
  it('is a stop for a keyboard only with a role or a name of its own', () => {
    const onPress = vi.fn();
    act(() =>
      root.render(
        <>
          {box({ id: 'around', onPress, children: null })}
          {box({ id: 'named', onPress, role: 'button', ariaLabel: 'Open', children: null })}
        </>,
      ),
    );
    expect(find('around').tabIndex).toBe(-1);
    expect(find('named').tabIndex).toBe(0);
  });
});
