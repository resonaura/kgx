// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. */

/**
 * What the React Native host does with KGX props, run over react-native-web. It checks roles,
 * states, values and commands. It says nothing about how iOS or Android draw them.
 */
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  colorToken,
  createDefaultShaderRegistry,
  DEFAULT_VIEWPORT,
  insets,
  px,
  Theme,
  type UiStyleSpec,
} from '@kgx/ir';
import type {
  HostMotionLayerHandle,
  KgxScrollHandle,
  RenderContext,
  UiContentHost,
} from '@kgx/host';

vi.mock('react-native', async () => import('react-native-web'));
vi.mock('react-native-svg', () => ({
  SvgXml: ({ xml }: { readonly xml: string | null }) => <i data-xml={xml ?? ''} />,
}));
vi.mock('expo-gl', () => ({}));

const { REACT_NATIVE_CONTENT_HOST, registerReactNativePorts } = await import('../src/host.js');
const { NativeScrollHandle } = await import('../src/host/scroll.js');
const { nativeStyle } = await import('../src/host/style.js');
const { rangeValue } = await import('../src/host/range.js');

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

const context: RenderContext = {
  theme: Theme.default.forAppearance('dark'),
  viewport: { ...DEFAULT_VIEWPORT, width: 390, height: 844 },
  shaderRegistry: createDefaultShaderRegistry(),
};

type Leaf = {
  [K in keyof UiContentHost]-?: K extends `render${string}` ? K : never;
}[keyof UiContentHost];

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
  registerReactNativePorts({ pickFile: undefined, Video: undefined, Backdrop: undefined });
  vi.restoreAllMocks();
});

const show = (node: React.ReactNode) => act(() => root.render(node));
const host = REACT_NATIVE_CONTENT_HOST as Required<UiContentHost>;
const find = (selector: string): HTMLElement => {
  const element = document.querySelector<HTMLElement>(selector);
  if (!element) throw new Error(`nothing matches ${selector}`);
  return element;
};

describe('the React Native host', () => {
  it('has every leaf the component library can ask for', () => {
    const leaves: readonly Leaf[] = [
      'renderBox',
      'renderText',
      'renderHeading',
      'renderPressable',
      'renderScrollView',
      'renderTextInput',
      'renderTextArea',
      'renderCheckbox',
      'renderSelect',
      'renderRangeInput',
      'renderFileInput',
      'renderImage',
      'renderVideo',
      'renderProgressiveBlur',
      'renderVariableBlur',
      'renderGlassRim',
      'renderPopover',
      'renderLink',
      'renderForm',
      'renderCode',
      'renderDisclosure',
      'renderDivider',
      'renderCanvas',
      'renderVector',
    ];
    for (const leaf of leaves) expect(REACT_NATIVE_CONTENT_HOST[leaf], leaf).toBeTypeOf('function');
  });

  it('wraps bare strings and hands text style down through views', () => {
    show(
      host.renderBox(
        {
          id: 'card',
          style: { typography: { color: colorToken('critical'), size: 21, weight: 700 } },
          children: ['Hello ', 3, null, <React.Fragment key="more"> times</React.Fragment>],
        },
        context,
      ),
    );
    const text = find('#card').querySelector<HTMLElement>('[dir="auto"]');
    expect(find('#card').textContent).toBe('Hello 3 times');
    expect(text?.style.fontSize || getComputedStyle(text as HTMLElement).fontSize).toBe('21px');

    // A text's own style wins, and what it does not say is inherited.
    const own = nativeStyle({ typography: { size: 12 } }, context);
    expect(own).toEqual({ fontSize: 12 });
  });

  it('wraps a bare string under a context provider, where a component puts it', () => {
    const Tone = React.createContext('');
    show(
      host.renderPressable(
        {
          id: 'create',
          children: (
            <Tone.Provider value="ink">
              <i />
              Create scene
            </Tone.Provider>
          ),
        },
        context,
      ),
    );
    const text = [...find('#create').querySelectorAll('*')].find(
      (node) => node.textContent?.trim() === 'Create scene' && node.children.length === 0,
    );
    expect(text?.className).toContain('css-text');
  });

  it('gives up room next to others, and keeps a fixed width', () => {
    const child = (id: string, layout: UiStyleSpec['layout']) =>
      host.renderBox({ id, style: { layout } }, context);
    show(
      host.renderBox(
        {
          id: 'line',
          style: { layout: { direction: 'row' } },
          children: (
            <>
              {child('name', { flexGrow: 1 })}
              {child('icon', { width: px(24) })}
              {child('tail', { flexShrink: 0 })}
            </>
          ),
        },
        context,
      ),
    );
    const shrink = (id: string) => getComputedStyle(find(`#${id}`)).flexShrink;
    expect([shrink('name'), shrink('icon'), shrink('tail')]).toEqual(['1', '0', '0']);
  });

  it('keeps the state of a child when a sibling before it appears', () => {
    const born = vi.fn();
    const Counter = () => {
      React.useEffect(() => void born(), []);
      return null;
    };
    const row = (extra: boolean, ids: readonly string[]) =>
      host.renderBox(
        {
          id: 'row',
          children: (
            <>
              {extra && <i />}
              <Counter />
              {ids.map((id) => (
                <b key={id} />
              ))}
              {ids.map((id) => (
                <u key={id} />
              ))}
            </>
          ),
        },
        context,
      );
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    show(row(false, ['0', '1']));
    show(row(true, ['0', '1']));
    expect(born).toHaveBeenCalledTimes(1);
    expect(document.querySelectorAll('#row b, #row u')).toHaveLength(4);
    expect(error).not.toHaveBeenCalled();
  });

  it('paints an icon in the colour of the text around it', () => {
    const icon = (preserveColors: boolean) =>
      host.renderVector(
        {
          viewWidth: 16,
          viewHeight: 16,
          preserveColors,
          paths: [{ d: 'M0 0h16', stroke: 'currentColor' }],
        },
        context,
      );
    const style = { typography: { color: { kind: 'rgba', r: 255, g: 0, b: 0, a: 1 } } } as const;
    show(host.renderBox({ id: 'row', style, children: icon(false) }, context));
    expect(find('#row [data-xml]').dataset.xml).toMatch(/stroke="rgba?\(255, ?0, ?0/);
    show(host.renderBox({ id: 'row', style, children: icon(true) }, context));
    expect(find('#row [data-xml]').dataset.xml).toContain('stroke="#000"');
  });

  it('moves a layer to a place it learns only after layout', () => {
    const layer = React.createRef<HostMotionLayerHandle>();
    show(host.renderBox({ id: 'thumb', motionLayer: { x: 0 }, motionLayerRef: layer }, context));
    act(() => layer.current?.set({ left: 120 }));
    expect(getComputedStyle(find('#thumb')).left).toBe('120px');
    act(() => layer.current?.set({ left: 40 }));
    expect(getComputedStyle(find('#thumb')).left).toBe('40px');
  });

  it('says what a control is, what state it is in, and acts once', () => {
    const onActivate = vi.fn<() => void>();
    show(
      host.renderPressable(
        {
          id: 'lamp',
          role: 'switch',
          ariaLabel: 'Lamp',
          ariaChecked: true,
          onActivate,
          children: 'on',
        },
        context,
      ),
    );
    const lamp = find('#lamp');
    expect(lamp.getAttribute('role')).toBe('switch');
    expect(lamp.getAttribute('aria-checked')).toBe('true');
    expect(lamp.getAttribute('aria-label')).toBe('Lamp');
    act(() => lamp.click());
    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(onActivate).toHaveBeenCalledWith({ source: 'touch' });

    show(host.renderPressable({ id: 'lamp', disabled: true, onActivate, children: 'on' }, context));
    act(() => find('#lamp').click());
    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(find('#lamp').getAttribute('aria-disabled')).toBe('true');
  });

  it('shows and reports what a pointer rests on, and nothing on a control that is off', () => {
    const over = vi.fn<() => void>();
    const left = vi.fn<() => void>();
    const lamp = (disabled: boolean) =>
      host.renderPressable(
        {
          id: 'lamp',
          disabled,
          onPointerEnter: over,
          onPointerLeave: left,
          style: { opacity: 0.9, states: { hover: { opacity: 0.5 } } },
          children: 'on',
        },
        context,
      );
    const opacity = () => getComputedStyle(find('#lamp')).opacity;
    const point = (type: 'pointerover' | 'pointerout', pointerType = 'mouse') =>
      act(
        () =>
          void find('#lamp').dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType })),
      );
    show(lamp(false));
    // A finger comes in with a press and rests on nothing.
    point('pointerover', 'touch');
    expect(over).not.toHaveBeenCalled();
    expect(opacity()).toBe('0.9');
    point('pointerout', 'touch');
    point('pointerover');
    expect(over).toHaveBeenCalledTimes(1);
    expect(opacity()).toBe('0.5');
    show(lamp(true));
    expect(opacity()).toBe('0.9');
    show(lamp(false));
    point('pointerout');
    expect(left).toHaveBeenCalledTimes(1);
    expect(opacity()).toBe('0.9');
  });

  it('keeps handing out its elements when a caller writes its ref anew each time', () => {
    let button: unknown;
    let field: unknown;
    const draw = (text: string) =>
      show(
        <>
          {host.renderPressable(
            { id: 'go', pressableRef: (node: unknown) => void (button = node), children: text },
            context,
          )}
          {host.renderTextInput(
            { id: 'name', value: text, inputRef: (node: unknown) => void (field = node) },
            context,
          )}
        </>,
      );
    draw('one');
    draw('two');
    expect(button).toBe(find('#go'));
    expect(field).toBe(find('#name'));
    show(null);
    expect([button, field]).toEqual([null, null]);
  });

  it('hides decoration and inert content from a screen reader', () => {
    show(host.renderBox({ id: 'art', ariaHidden: true, children: 'x' }, context));
    expect(find('#art').getAttribute('aria-hidden')).toBe('true');
    show(host.renderBox({ id: 'art', inert: true, children: 'x' }, context));
    expect(find('#art').getAttribute('aria-hidden')).toBe('true');
    expect(getComputedStyle(find('#art')).pointerEvents).toBe('none');
  });

  it('scrolls boxes that ask to scroll', () => {
    show(
      host.renderBox(
        {
          id: 'list',
          style: {
            layout: { overflowY: 'auto', padding: insets(12), gap: px(8), height: px(200) },
          },
          children: 'rows',
        },
        context,
      ),
    );
    const list = find('#list');
    expect(getComputedStyle(list).overflowY).toBe('auto');
    // Padding belongs to the content, or the last row could not scroll clear of it.
    expect(getComputedStyle(list).paddingTop).not.toBe('12px');
    expect(getComputedStyle(list.firstElementChild as HTMLElement).paddingTop).toBe('12px');
  });
});

describe('the scroll handle', () => {
  const handle = () => {
    const next = new NativeScrollHandle();
    Object.assign(next.metrics, {
      width: 300,
      height: 400,
      contentWidth: 300,
      contentHeight: 1000,
    });
    const scrollTo = vi.fn<(options: { x: number; y: number; animated: boolean }) => void>();
    next.node = { scrollTo };
    return { next, scrollTo };
  };

  it('stays in range, and reads back a jump at once', () => {
    const { next, scrollTo } = handle();
    next.scrollTo({ top: 5000 });
    expect(scrollTo).toHaveBeenLastCalledWith({ x: 0, y: 600, animated: false });
    expect(next.scrollTop).toBe(600);
    next.scrollTo(0, -50);
    expect(next.scrollTop).toBe(0);
  });

  it('animates only when motion is welcome', () => {
    const { next, scrollTo } = handle();
    next.scrollTo({ top: 100, behavior: 'smooth' });
    expect(scrollTo).toHaveBeenLastCalledWith({ x: 0, y: 100, animated: true });
    expect(next.scrollTop).toBe(0);
    next.reducedMotion = true;
    next.scrollTo({ top: 100, behavior: 'smooth' });
    expect(scrollTo).toHaveBeenLastCalledWith({ x: 0, y: 100, animated: false });
  });

  it('brings an element into view and leaves a visible one alone', () => {
    const { next, scrollTo } = handle();
    next.node = { scrollTo, getInnerViewRef: () => ({}) as never };
    const at = (top: number) => ({
      measureLayout: (_: unknown, done: (x: number, y: number, w: number, h: number) => void) =>
        done(0, top, 300, 50),
    });
    expect(next.scrollElementIntoView(at(100), { axis: 'y' })).toBe(true);
    expect(scrollTo).not.toHaveBeenCalled();
    next.scrollElementIntoView(at(700), { axis: 'y', align: 'nearest' });
    expect(next.scrollTop).toBe(350);
    expect(next.scrollElementIntoView({}, { axis: 'y' })).toBe(false);
  });

  it('is what a scrollRef receives', () => {
    const ref = React.createRef<KgxScrollHandle>();
    show(host.renderScrollView({ id: 'feed', scrollRef: ref, children: 'rows' }, context));
    expect(ref.current?.scrollTop).toBe(0);
    expect(ref.current?.scrollTo).toBeTypeOf('function');
    show(null);
    expect(ref.current).toBeNull();
  });
});

describe('values', () => {
  const range = { min: 0, max: 100, step: 5 };
  it('maps a finger to a step, with both ends reachable', () => {
    expect(rangeValue(0, 200, range)).toBe(0);
    expect(rangeValue(101, 200, range)).toBe(50);
    expect(rangeValue(260, 200, range)).toBe(100);
    expect(rangeValue(199, 200, { min: 0, max: 7, step: 3 })).toBe(6);
    expect(rangeValue(200, 200, { min: 0, max: 7, step: 3 })).toBe(7);
    expect(rangeValue(10, 200, { ...range, thumbInset: 10 })).toBe(0);
    expect(rangeValue(5, 0, range)).toBeUndefined();
  });

  it('moves a slider with a keyboard and reports one finished change', () => {
    const onChange = vi.fn<(value: number) => void>();
    const onChangeEnd = vi.fn<(value: number) => void>();
    show(
      host.renderRangeInput(
        { id: 'level', value: 40, ...range, ariaLabel: 'Level', onChange, onChangeEnd },
        context,
      ),
    );
    const level = find('#level');
    expect(level.getAttribute('role')).toBe('slider');
    expect(level.getAttribute('aria-valuenow')).toBe('40');
    act(
      () =>
        void level.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
        ),
    );
    expect([onChange.mock.calls, onChangeEnd.mock.calls]).toEqual([[[45]], [[45]]]);
    show(
      host.renderRangeInput({ id: 'level', value: 100, ...range, onChange, onChangeEnd }, context),
    );
    act(
      () =>
        void find('#level').dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
        ),
    );
    expect(onChangeEnd).toHaveBeenCalledTimes(1);
  });

  it('chooses from a select', () => {
    const onChange = vi.fn<(value: string) => void>();
    const options = [
      { value: 'a', label: 'Alpha' },
      { value: 'b', label: 'Beta' },
      { value: 'c', label: 'Gamma', disabled: true },
    ];
    show(
      host.renderSelect(
        { id: 'pick', value: 'a', options, ariaLabel: 'Letter', onChange },
        context,
      ),
    );
    expect(find('#pick').textContent).toBe('Alpha');
    act(() => find('#pick').click());
    const rows = [...document.querySelectorAll<HTMLElement>('[role="radio"]')];
    expect(rows.map((row) => row.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);
    act(() => rows[1]?.click());
    expect(onChange.mock.calls).toEqual([['b']]);
  });

  it('keeps identifiers away from autocorrect', () => {
    show(
      host.renderTextInput(
        { id: 'mail', value: '', inputType: 'email', ariaLabel: 'Mail' },
        context,
      ),
    );
    expect(find('#mail').getAttribute('autocapitalize')).toBe('none');
    show(host.renderTextInput({ id: 'secret', value: 'x', inputType: 'password' }, context));
    expect(find('#secret').getAttribute('type')).toBe('password');
  });

  it('says a file cannot be chosen until the app supplies a picker', async () => {
    const onFileChange = vi.fn<(file: File | undefined) => void>();
    show(host.renderFileInput({ id: 'file', onFileChange }, context));
    expect(find('#file').getAttribute('aria-disabled')).toBe('true');
    const file = new File(['x'], 'plan.txt');
    act(() => registerReactNativePorts({ pickFile: async () => ({ file }) }));
    await act(async () => find('#file').click());
    expect(onFileChange).toHaveBeenCalledWith(file);
  });
});
