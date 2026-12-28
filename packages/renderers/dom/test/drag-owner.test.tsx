/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom

import * as React from 'react';
import { act } from 'react';
import { createPortal } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { HostBoxProps, HostSurfacePointerEvent, RenderContext } from '@kgx/host';
import { createDefaultShaderRegistry, DEFAULT_VIEWPORT, Theme } from '@kgx/ir';
import { DOM_HOST_ADAPTER } from '../src/dom-host.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

const context: RenderContext = {
  theme: Theme.default.forAppearance('dark'),
  viewport: DEFAULT_VIEWPORT,
  shaderRegistry: createDefaultShaderRegistry(),
};
const box = (props: HostBoxProps) => DOM_HOST_ADAPTER.renderBox(props, context);

let page: HTMLElement;
let root: Root;
let log: string[];
beforeEach(() => {
  page = document.createElement('main');
  document.body.append(page);
  root = createRoot(page);
  log = [];
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
});

const drags = (name: string): HostBoxProps => {
  let from: number | null = null;
  return {
    id: name,
    onPointerDownEvent: (event) => {
      from = event.clientX;
    },
    onPointerMoveEvent: (event: HostSurfacePointerEvent) => {
      if (from === null || Math.abs(event.clientX - from) < 4) return;
      event.setPointerCapture();
      log.push(`${name} moves`);
    },
    onPointerUpEvent: () => {
      from = null;
      log.push(`${name} drops`);
    },
    onPointerCancel: () => {
      from = null;
      log.push(`${name} lets go`);
    },
  };
};
const show = (inside: React.ReactNode) =>
  act(() => root.render(box({ ...drags('outer'), children: inside })));
const point = (type: string, target: EventTarget, clientX: number) =>
  act(
    () =>
      void target.dispatchEvent(
        new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0, buttons: 1, clientX }),
      ),
  );
const drag = (id: string): void => {
  const target = document.getElementById(id);
  if (!target) throw new Error(`No ${id}`);
  point('pointerdown', target, 50);
  point('pointermove', target, 60);
  point('pointermove', target, 70);
  point('pointerup', target, 70);
};

describe('a drag in the DOM', () => {
  it('moves what was taken, and not what is around it', () => {
    show(box(drags('inner')));
    drag('inner');
    expect(log).toEqual(['outer lets go', 'inner moves', 'inner moves', 'inner drops']);
    log = [];
    drag('outer');
    expect(log).toEqual(['outer moves', 'outer moves', 'outer drops']);
  });

  it('stays in a dialog that is opened from what can be dragged', () => {
    show(box({ id: 'dialog', onBackdropPress: () => undefined }));
    drag('dialog');
    expect(log).toEqual(['outer lets go']);
  });

  it('stays in a layer that is elsewhere on the page', () => {
    show(createPortal(<div id="layer" />, document.body));
    drag('layer');
    expect(log).toEqual([]);
  });

  it('in a field does not move what the field is on', () => {
    show(<input id="field" type="range" />);
    drag('field');
    expect(log).toEqual(['outer lets go']);
  });
});
