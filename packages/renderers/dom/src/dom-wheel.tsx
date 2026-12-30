/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import { useCallback, useEffect, useLayoutEffect, useRef, type ReactElement } from 'react';
import type { HostBoxProps } from '@kgx/host';
import { assignRef } from '@kgx/host';
import { DomMeasuredBox } from './dom-measure.js';

/** Attaches a non-passive wheel listener to a DOM `Box` only when `onWheelEvent` is requested. */
export function DomWheelBox({
  props,
  render,
}: {
  readonly props: HostBoxProps;
  readonly render: (next: HostBoxProps) => ReactElement;
}): ReactElement {
  const nodeRef = useRef<HTMLElement | null>(null);
  const callbackRef = useRef(props.onWheelEvent);
  useLayoutEffect(() => {
    callbackRef.current = props.onWheelEvent;
  });

  const attachRef = useCallback(
    (value: unknown) => {
      nodeRef.current = value instanceof HTMLElement ? value : null;
      assignRef(props.boxRef, value);
    },
    [props.boxRef],
  );

  useEffect(() => {
    const el = nodeRef.current;
    if (!el || !callbackRef.current) return undefined;
    const onWheel = (event: WheelEvent) => {
      callbackRef.current?.({
        deltaX: event.deltaX,
        deltaY: event.deltaY,
        deltaMode: event.deltaMode,
        zooms: event.ctrlKey || event.metaKey,
        altKey: event.altKey,
        shiftKey: event.shiftKey,
        clientX: event.clientX,
        clientY: event.clientY,
        preventDefault: () => event.preventDefault(),
        stopPropagation: () => event.stopPropagation(),
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const { onWheelEvent: _consumed, ...rest } = props;
  return render({ ...rest, boxRef: attachRef });
}

/** Wraps `Box` with DOM wheel or layout observers before compiling styles. */
export function renderObservedDomBox(
  props: HostBoxProps,
  render: (next: HostBoxProps) => ReactElement,
): ReactElement | null {
  if (props.onWheelEvent) return <DomWheelBox props={props} render={render} />;
  if (props.onLayout || props.onBoundsChange) {
    return <DomMeasuredBox props={props} render={render} />;
  }
  return null;
}
