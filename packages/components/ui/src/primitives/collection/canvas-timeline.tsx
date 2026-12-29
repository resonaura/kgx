/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { pct, px, type UiStyleSpec } from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Box, CanvasSurface } from '../elements.js';
import { useSay } from '../provider/language.js';

/** Scheduled periodic view re-rendering children on an explicit interval while honoring `reducedMotion`. */
export function TimelineView({
  intervalMs = 1000,
  paused = false,
  children,
}: {
  readonly intervalMs?: number;
  readonly paused?: boolean;
  readonly children: (ctx: { readonly date: Date }) => React.ReactNode;
}): React.ReactElement {
  const { viewport } = useKgxUi();
  const [now, setNow] = React.useState(() => new Date());

  React.useEffect(() => {
    if (paused || viewport.reducedMotion || intervalMs <= 0) return undefined;
    const timer = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs, paused, viewport.reducedMotion]);

  return <>{children({ date: now })}</>;
}

const useIsoLayoutEffect =
  typeof document !== 'undefined' ? React.useLayoutEffect : React.useEffect;

/** Immediate-mode 2D vector drawing canvas over `CanvasSurface`. */
export function Canvas({
  width = 320,
  height = 180,
  onDraw,
  'aria-label': ownAriaLabel,
  className,
  style,
}: {
  readonly width?: number;
  readonly height?: number;
  readonly onDraw: (
    ctx: CanvasRenderingContext2D,
    size: { readonly width: number; readonly height: number },
  ) => void;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Drawing canvas');
  const { viewport } = useKgxUi();
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const [measured, setMeasured] = React.useState({ width, height });

  const dpr = Math.max(1, viewport.dpr);
  const pixelWidth = Math.max(1, Math.round(measured.width * dpr));
  const pixelHeight = Math.max(1, Math.round(measured.height * dpr));

  useIsoLayoutEffect(() => {
    const el = canvasRef.current;
    if (!el || typeof el.getContext !== 'function') return;
    if (el.width !== pixelWidth) el.width = pixelWidth;
    if (el.height !== pixelHeight) el.height = pixelHeight;
    const ctx2d = el.getContext('2d');
    if (!ctx2d) return;
    ctx2d.save();
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx2d.clearRect(0, 0, measured.width, measured.height);
    onDraw(ctx2d, measured);
    ctx2d.restore();
    const presentable = el as HTMLCanvasElement & { flush?: () => void; present?: () => void };
    if (typeof presentable.present === 'function') presentable.present();
    else presentable.flush?.();
  }, [dpr, measured, onDraw, pixelHeight, pixelWidth]);

  const handleSize = React.useCallback((b: { readonly width: number; readonly height: number }) => {
    const nextW = Math.round(b.width);
    const nextH = Math.round(b.height);
    if (nextW > 0 && nextH > 0) {
      setMeasured((prev) =>
        prev.width === nextW && prev.height === nextH ? prev : { width: nextW, height: nextH },
      );
    }
  }, []);

  return (
    <Box
      className={className}
      dataKind="canvas"
      onLayout={handleSize}
      style={composeStyles({ layout: { width: px(width), height: px(height) } }, style)}
    >
      <CanvasSurface
        canvasRef={canvasRef}
        contextKind="2d"
        width={pixelWidth}
        height={pixelHeight}
        ariaLabel={ariaLabel}
        onLayout={handleSize}
        style={{ layout: { width: pct(100), height: pct(100) } }}
      />
    </Box>
  );
}
