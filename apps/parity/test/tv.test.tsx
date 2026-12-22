// @vitest-environment happy-dom
/// <reference path="../../../packages/renderers/mobile/test/react-native-web.d.ts" />
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** What is left to the system on a TV: `react-native-tvos` is stood in for by its web twin. */
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** What the system would call on the element that has the focus. */
interface Remote {
  onPress(): void;
  onLongPress?(): void;
  onPressOut?(): void;
  onKeyDown?(event: object): void;
  onKeyUp?(event: object): void;
}
const controls = vi.hoisted(() => new Map<string, Remote>());
const menu = vi.hoisted(() => ({ enableTVMenuKey: vi.fn(), disableTVMenuKey: vi.fn() }));
vi.mock('react-native', async () => {
  const web = await import('react-native-web');
  return {
    ...web,
    Platform: { ...web.Platform, OS: 'ios', isTV: true },
    BackHandler: { addEventListener: () => ({ remove: () => undefined }) },
    TVEventControl: menu,
    Pressable: ({ nativeID, ...props }: Remote & { readonly nativeID: string }) => {
      controls.set(nativeID, props);
      return React.createElement('button', { id: nativeID });
    },
    TVFocusGuideView: ({ autoFocus, trapFocusLeft, children }: Record<string, unknown>) =>
      React.createElement(
        'section',
        { 'data-auto': String(autoFocus), 'data-trap': String(trapFocusLeft) },
        children as React.ReactNode,
      ),
  };
});
vi.mock('react-native-svg', () => ({ SvgXml: () => null }));
vi.mock('expo-gl', () => ({}));

const { REACT_NATIVE_HOST } = await import('@kgx/renderer-mobile');
const { KgxUiProvider, RemoteItem, RemoteScope, RemoteStepper } = await import('@kgx/ui');

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.useFakeTimers();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});
const show = (node: React.ReactNode) =>
  act(() =>
    root.render(
      <KgxUiProvider host={REACT_NATIVE_HOST} contentHost={REACT_NATIVE_HOST}>
        {node}
      </KgxUiProvider>,
    ),
  );
const control = (id: string): Remote => {
  const found = controls.get(id);
  if (!found) throw new Error(`no control ${id}`);
  return found;
};
const enter = { nativeEvent: { key: 'Enter' }, preventDefault: () => undefined };

describe('on a TV', () => {
  it('leaves the walk to the system, and keeps it inside a dialog', () => {
    show(
      <>
        <RemoteScope ariaLabel="Page">page</RemoteScope>
        <RemoteScope ariaLabel="Dialog" modal>
          dialog
        </RemoteScope>
      </>,
    );
    const guides = [...document.querySelectorAll<HTMLElement>('section')];
    expect(guides.map(({ dataset }) => [dataset.auto, dataset.trap])).toEqual([
      ['true', 'false'],
      ['true', 'true'],
    ]);
  });

  it('presses once for one press, whatever the keys say besides', () => {
    const onPress = vi.fn();
    const onHold = vi.fn();
    show(<RemoteItem id="card" ariaLabel="Lamp" onPress={onPress} onHold={onHold} />);
    const card = () => control('card');
    act(() => card().onKeyDown?.(enter));
    act(() => card().onPress());
    act(() => card().onKeyUp?.(enter));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onHold).not.toHaveBeenCalled();
    act(() => card().onLongPress?.());
    expect(onHold).toHaveBeenCalledTimes(1);
  });

  it('goes on stepping while a button is held, and stops with it', () => {
    const steps: number[] = [];
    const Dimmer = () => {
      const [value, setValue] = React.useState(50);
      return (
        <RemoteStepper
          id="dim"
          label="Brightness"
          lessLabel="Less"
          moreLabel="More"
          value={value}
          min={0}
          max={100}
          step={10}
          onChange={(next) => {
            steps.push(next);
            setValue(next);
          }}
        />
      );
    };
    show(<Dimmer />);
    act(() => control('dim-more').onLongPress?.());
    act(() => void vi.advanceTimersByTime(300));
    act(() => control('dim-more').onPressOut?.());
    const held = steps.length;
    expect(held).toBe(3);
    expect(steps).toEqual(steps.map((_, index) => 60 + index * 10));
    act(() => void vi.advanceTimersByTime(1000));
    expect(steps).toHaveLength(held);
  });

  it('asks for the Menu button only while there is something to go back from', () => {
    menu.enableTVMenuKey.mockClear();
    menu.disableTVMenuKey.mockClear();
    const first = REACT_NATIVE_HOST.subscribeEscape?.(() => undefined);
    const second = REACT_NATIVE_HOST.subscribeEscape?.(() => undefined);
    expect(menu.enableTVMenuKey).toHaveBeenCalledTimes(1);
    second?.();
    expect(menu.disableTVMenuKey).not.toHaveBeenCalled();
    first?.();
    expect(menu.disableTVMenuKey).toHaveBeenCalledTimes(1);
  });
});
