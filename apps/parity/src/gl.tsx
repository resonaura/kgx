/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useLayoutEffect, useRef, type CSSProperties } from 'react';

type Context = WebGL2RenderingContext & { endFrameEXP: () => void };

/** Stands in for `expo-gl`: the same view with the browser's own context in it. */
export function GLView({
  onContextCreate,
  style,
}: {
  readonly onContextCreate: (context: Context) => void;
  readonly style?: CSSProperties;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const create = useRef(onContextCreate);
  useLayoutEffect(() => {
    const view = canvas.current;
    if (!view) return;
    view.width = view.clientWidth * devicePixelRatio;
    view.height = view.clientHeight * devicePixelRatio;
    // The picture is taken between two frames.
    const context = view.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true });
    if (context) create.current(Object.assign(context, { endFrameEXP: () => undefined }));
  }, []);
  return <canvas ref={canvas} style={{ display: 'block', ...style }} />;
}
