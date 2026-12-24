// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** What a control shows while a finger holds it and the device goes on reporting. */
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { useDragDraft, useSliderDraft, type DraftSlider } from '../support/index.js';
import { mount } from './mount.js';

type Surface = ReturnType<typeof useDragDraft<number>>['surface'];

function touch(pointerId: number, clientX: number): HostSurfacePointerEvent {
  let captured = false;
  return {
    pointerId,
    pointerType: 'touch',
    button: 0,
    buttons: 1,
    clientX,
    clientY: 0,
    rect: { left: 0, top: 0, width: 100, height: 20 },
    setPointerCapture: () => void (captured = true),
    hasPointerCapture: () => captured,
    releasePointerCapture: () => void (captured = false),
  };
}

function drag(commit = vi.fn()) {
  let surface: Surface | undefined;
  function Probe({ reported, enabled = true }: { reported: number; enabled?: boolean }) {
    const draft = useDragDraft({ reported, enabled, read: (event) => event.clientX, commit });
    surface = draft.surface;
    return <output>{draft.shown}</output>;
  }
  const { container, rerender } = mount(<Probe reported={10} />);
  return {
    commit,
    report: (reported: number, enabled = true) =>
      rerender(<Probe reported={reported} enabled={enabled} />),
    shown: () => container.querySelector('output')?.textContent,
    down: (id: number, x: number) => act(() => surface?.onPointerDownEvent?.(touch(id, x))),
    move: (id: number, x: number) => act(() => surface?.onPointerMoveEvent?.(touch(id, x))),
    up: (id: number, x: number) => act(() => surface?.onPointerUpEvent?.(touch(id, x))),
    cancel: () => act(() => surface?.onPointerCancel()),
  };
}

it('stays under the finger while the device reports, and commits once', () => {
  const control = drag();
  control.down(1, 20);
  control.report(12);
  expect(control.shown()).toBe('20');
  control.move(1, 30);
  control.move(2, 90);
  control.up(2, 90);
  expect(control.shown()).toBe('30');
  expect(control.commit).not.toHaveBeenCalled();
  control.up(1, 40);
  expect(control.commit.mock.calls).toEqual([[40]]);
  expect(control.shown()).toBe('12');
});

it('lets go without a commit when the system takes the finger or the control is off', () => {
  const control = drag();
  control.down(1, 20);
  control.cancel();
  expect(control.shown()).toBe('10');
  control.down(1, 20);
  control.report(15, false);
  expect(control.shown()).toBe('15');
  expect(control.commit).not.toHaveBeenCalled();
});

it('a slider that is let go does not take what it still says as a new draft', () => {
  const commit = vi.fn();
  let slider: DraftSlider | undefined;
  function Probe() {
    ({ slider } = useSliderDraft(5, true, commit));
    return <output>{slider.value}</output>;
  }
  const { container } = mount(<Probe />);
  act(() => slider?.onEditingChanged(true));
  act(() => slider?.onChange(8));
  expect(container.textContent).toBe('8');
  act(() => slider?.onChangeEnd(9));
  act(() => slider?.onChange(9));
  expect(commit.mock.calls).toEqual([[9]]);
  expect(container.textContent).toBe('5');
});
