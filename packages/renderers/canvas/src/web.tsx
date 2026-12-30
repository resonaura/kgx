/* @jsxImportSource @kgx/react */
/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * Canvas for the engine running in a browser (the WASM build). Consumers draw into a real, detached
 * `HTMLCanvasElement` (2D, WebGL or WebGL2, so Three.js and raw shaders work unchanged); `present()`
 * copies the frame into the engine's `<img>` as RGBA pixels. No Skia, no Node.
 */

import { useLayoutEffect, useRef, type Ref, type RefObject } from 'react';
import type { EventPayload, ImgInstance, InteractiveEvent, PublicInstance } from '@kgx/react';
import type { HostCanvasProps, HostSurfacePointerEvent, UiContentHost } from '@kgx/host';
import { styleFor } from '@kgx/renderer-native';

interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A detached browser canvas that knows its engine bounds and can present into an engine image. */
type WebSurface = HTMLCanvasElement & {
  present(): void;
  presentPixels(
    width: number,
    height: number,
    pixels: Uint8Array,
    format?: 'rgba' | 'rgba-bottom-up',
  ): void;
  flush(): void;
};

const TRANSPARENT_PIXEL = new Uint8Array([0, 0, 0, 0]);

interface WebSurfaceController {
  readonly surface: WebSurface;
  hasPresented(): boolean;
  hasPendingPresent(): boolean;
  is2d(): boolean;
}

function createSurface(
  kind: HostCanvasProps['contextKind'],
  bounds: Bounds,
  image: () => ImgInstance | null,
): WebSurfaceController {
  const canvas = document.createElement('canvas');
  // WebGL frames are read back through a 2D scratch canvas in the same task they are drawn.
  let scratch: CanvasRenderingContext2D | null = null;
  let activeKind: '2d' | 'webgl' | null =
    kind === '2d' ? '2d' : kind === 'webgl' || kind === 'webgl2' ? 'webgl' : null;
  let presented = false;
  let pendingPresent = false;

  const protoGetContext = HTMLCanvasElement.prototype.getContext;
  Object.defineProperty(canvas, 'getContext', {
    configurable: true,
    writable: true,
    value(contextId: string, options?: Record<string, unknown>) {
      if (contextId === '2d') {
        activeKind = '2d';
        return Reflect.apply(protoGetContext, canvas, [
          '2d',
          { willReadFrequently: true, ...options },
        ]);
      }
      if (contextId === 'webgl' || contextId === 'webgl2' || contextId === 'experimental-webgl') {
        activeKind = 'webgl';
      }
      return Reflect.apply(
        protoGetContext,
        canvas,
        options === undefined ? [contextId] : [contextId, options],
      );
    },
  });

  const present = () => {
    const target = image();
    const { width, height } = canvas;
    if (!target) {
      pendingPresent = true;
      return;
    }
    if (width === 0 || height === 0 || activeKind === null) return;
    let reader: CanvasRenderingContext2D | null = null;
    if (activeKind === '2d') {
      reader = canvas.getContext('2d', { willReadFrequently: true });
    }
    if (!reader) {
      if (!scratch) {
        scratch = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      }
      reader = scratch;
      if (reader) {
        if (reader.canvas.width !== width) reader.canvas.width = width;
        if (reader.canvas.height !== height) reader.canvas.height = height;
        reader.clearRect(0, 0, width, height);
        reader.drawImage(canvas, 0, 0);
      }
    }
    if (!reader) return;
    const { data } = reader.getImageData(0, 0, width, height);
    target.setImagePixels(
      width,
      height,
      new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
      {
        format: 'rgba',
      },
    );
    presented = true;
    pendingPresent = false;
  };

  const presentPixels = (
    width: number,
    height: number,
    pixels: Uint8Array,
    format: 'rgba' | 'rgba-bottom-up' = 'rgba',
  ) => {
    const target = image();
    if (!target) {
      pendingPresent = true;
      return;
    }
    if (width <= 0 || height <= 0) return;
    target.setImagePixels(width, height, pixels, { format });
    presented = true;
    pendingPresent = false;
  };

  const surface = Object.assign(canvas, {
    present,
    presentPixels,
    flush() {
      present();
    },
  });
  // Layout comes from the engine, not the DOM: report the engine box.
  canvas.getBoundingClientRect = () => new DOMRect(bounds.x, bounds.y, bounds.width, bounds.height);
  return {
    surface: surface satisfies WebSurface,
    hasPresented: () => presented,
    hasPendingPresent: () => pendingPresent,
    is2d: () => activeKind === '2d',
  };
}

function assign<T>(ref: Ref<T> | undefined, value: T): void {
  if (typeof ref === 'function') ref(value);
  else if (ref) (ref as RefObject<T>).current = value;
}

export function WebKgxCanvas({
  canvas,
  style,
}: {
  readonly canvas: HostCanvasProps;
  readonly style: object;
}) {
  const containerRef = useRef<PublicInstance>(null);
  const imageRef = useRef<ImgInstance>(null);
  const bounds = useRef<Bounds>({ x: 0, y: 0, width: 0, height: 0 });
  const surfaceCtrlRef = useRef<WebSurfaceController | null>(null);
  surfaceCtrlRef.current ??= createSurface(
    canvas.contextKind,
    bounds.current,
    () => imageRef.current,
  );
  const props = useRef(canvas);
  props.current = canvas;

  useLayoutEffect(() => {
    const surface = surfaceCtrlRef.current?.surface;
    if (!surface) return;
    if (canvas.width !== undefined && surface.width !== canvas.width) surface.width = canvas.width;
    if (canvas.height !== undefined && surface.height !== canvas.height) {
      surface.height = canvas.height;
    }
  }, [canvas.width, canvas.height]);

  useLayoutEffect(() => {
    const ctrl = surfaceCtrlRef.current;
    const target = imageRef.current;
    if (ctrl && target) {
      if (ctrl.hasPendingPresent() || (ctrl.hasPresented() && ctrl.is2d())) {
        ctrl.surface.present();
      } else if (!ctrl.hasPresented()) {
        target.setImagePixels(1, 1, TRANSPARENT_PIXEL, { format: 'rgba' });
      }
    }
  }, []);

  useLayoutEffect(() => {
    const surface = surfaceCtrlRef.current?.surface ?? null;
    assign(canvas.canvasRef, surface);
    props.current.onCanvasReady?.(surface);
    return () => {
      props.current.onCanvasReady?.(null);
      assign(canvas.canvasRef, null);
    };
  }, [canvas.canvasRef]);

  const pointer = (event: InteractiveEvent): HostSurfacePointerEvent => {
    const b = bounds.current;
    const rect = { left: b.x, top: b.y, width: b.width, height: b.height };
    return {
      pointerId: 1,
      pointerType: 'mouse',
      button: event.button ?? 0,
      buttons: event.pressedButton !== undefined ? 1 << event.pressedButton : 0,
      altKey: event.modifiers?.alt === true,
      shiftKey: event.modifiers?.shift === true,
      ctrlKey: event.modifiers?.ctrl === true,
      metaKey: event.modifiers?.cmd === true,
      clientX: event.x ?? rect.left,
      clientY: event.y ?? rect.top,
      rect,
      setPointerCapture: () => undefined,
      hasPointerCapture: () => false,
      releasePointerCapture: () => undefined,
      preventDefault: () => event.preventDefault?.(),
      stopPropagation: () => event.stopPropagation?.(),
    };
  };

  const onLayout = (event: EventPayload) => {
    const b = bounds.current;
    b.x = event.x ?? 0;
    b.y = event.y ?? 0;
    b.width = Math.max(1, event.width ?? b.width);
    b.height = Math.max(1, event.height ?? b.height);
    props.current.onLayout?.({ width: b.width, height: b.height });
  };

  const onMouseDown = (event: InteractiveEvent) => {
    const info = pointer(event);
    props.current.onPointerDownEvent?.(info);
    const ratio = props.current.onClickRatio;
    if (ratio && info.rect.width > 0 && info.rect.height > 0) {
      ratio(
        Math.max(0, Math.min(1, (info.clientX - info.rect.left) / info.rect.width)),
        Math.max(0, Math.min(1, (info.clientY - info.rect.top) / info.rect.height)),
      );
    }
  };

  const onScroll = (event: InteractiveEvent) => {
    if (props.current.preventWheelScroll) {
      event.preventDefault?.();
      event.stopPropagation?.();
    }
    props.current.onWheelEvent?.({
      deltaX: event.deltaX ?? 0,
      deltaY: -(event.deltaY ?? 0),
      deltaMode: event.precise ? 0 : 1,
      zooms: event.modifiers?.ctrl === true || event.modifiers?.cmd === true,
      altKey: event.modifiers?.alt === true,
      shiftKey: event.modifiers?.shift === true,
      clientX: event.x ?? 0,
      clientY: event.y ?? 0,
      preventDefault: () => event.preventDefault?.(),
      stopPropagation: () => event.stopPropagation?.(),
    });
  };

  return (
    <div
      ref={containerRef}
      testId={canvas.id}
      role={canvas.ariaHidden ? 'presentation' : (canvas.role ?? 'img')}
      aria-label={canvas.ariaHidden ? undefined : canvas.ariaLabel}
      tabIndex={canvas.tabIndex}
      onLayout={onLayout}
      onMouseEnter={() => props.current.onPointerEnter?.()}
      onMouseLeave={() => props.current.onPointerLeave?.()}
      onMouseDown={onMouseDown}
      onMouseMove={(event: InteractiveEvent) => props.current.onPointerMoveEvent?.(pointer(event))}
      onMouseUp={(event: InteractiveEvent) => props.current.onPointerUpEvent?.(pointer(event))}
      onScroll={onScroll}
      preventDefaultEvents={canvas.preventWheelScroll ? ['scroll'] : undefined}
      stopPropagationEvents={canvas.preventWheelScroll ? ['scroll'] : undefined}
      style={{ display: 'flex', position: 'relative', overflow: 'hidden', ...style }}
    >
      <img ref={imageRef} objectFit="fill" style={{ width: '100%', height: '100%' }} />
    </div>
  );
}

/** Spread into the engine's content host when the engine runs in a browser. */
export const KGX_WEB_CANVAS_HOST = {
  renderCanvas: (props, context) => (
    <WebKgxCanvas canvas={props} style={styleFor(props.style, context)} />
  ),
} satisfies Pick<UiContentHost, 'renderCanvas'>;
