// SPDX-License-Identifier: Apache-2.0. Copyright 2026 Andrii Vynohadov.
import { corners, px } from '@kgx/ir';
import { Box, Canvas, useKgxUi } from '@kgx/ui';
import * as React from 'react';
import { useTranslation } from '../../locale/i18n.js';

const isDocHidden = (): boolean => typeof document !== 'undefined' && Boolean(document.hidden);

export const DigitalClock = React.memo(function DigitalClock({
  size,
  digital,
  code,
  isDay,
  mono,
  dark,
  showSeconds,
}: {
  readonly size: number;
  readonly digital: string;
  readonly code?: string;
  readonly isDay: boolean;
  readonly mono: boolean;
  readonly dark: boolean;
  readonly showSeconds: boolean;
}): React.ReactElement {
  const t = useTranslation();
  const { viewport } = useKgxUi();
  const [now, setNow] = React.useState(() => Date.now());
  const timeText = digital;
  React.useEffect(() => {
    if (!showSeconds) return undefined;
    const ms = viewport.reducedMotion ? 1000 : 50;
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = (): void => {
      if (timer !== null || isDocHidden()) return;
      timer = setInterval(() => setNow(Date.now()), ms);
    };
    const stop = (): void => {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
    };
    const onVisibility = (): void => {
      if (isDocHidden()) {
        stop();
      } else {
        setNow(Date.now());
        start();
      }
    };
    start();
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', onVisibility);
    }
    return () => {
      stop();
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }, [showSeconds, viewport.reducedMotion]);
  const draw = React.useCallback(
    (ctx: CanvasRenderingContext2D, dim: { readonly width: number; readonly height: number }) => {
      const s = Math.min(dim.width, dim.height) || size;
      const ink = mono ? (dark ? '245,245,247' : '20,20,22') : isDay ? '20,20,22' : '245,245,247';
      ctx.clearRect(0, 0, s, s);
      ctx.save();
      const rr = Math.min(24, s / 2);
      ctx.beginPath();
      ctx.moveTo(rr, 0);
      ctx.arcTo(s, 0, s, s, rr);
      ctx.arcTo(s, s, 0, s, rr);
      ctx.arcTo(0, s, 0, 0, rr);
      ctx.arcTo(0, 0, s, 0, rr);
      ctx.closePath();
      ctx.clip();
      if (!mono) {
        ctx.fillStyle = isDay ? '#FFFFFF' : '#2C2C2E';
        ctx.fillRect(0, 0, s, s);
      }
      const seconds = (now % 60000) / 1000;
      ctx.lineWidth = s * 0.012;
      ctx.lineCap = 'round';
      for (let i = 0; i < 60; i += 1) {
        const half = s * 0.445,
          r = s * 0.075;
        const straight = 2 * (half - r),
          arc = (Math.PI * r) / 2,
          quarter = straight + arc;
        const distance = ((i * 4 * quarter) / 60 + straight / 2) % (4 * quarter);
        const side = Math.floor(distance / quarter),
          u = distance % quarter;
        const theta = -Math.PI / 2 + Math.max(0, u - straight) / r;
        const x = u < straight ? -half + r + u : half - r + r * Math.cos(theta);
        const y = u < straight ? -half : -half + r + r * Math.sin(theta);
        const a = (side * Math.PI) / 2;
        const ox = x * Math.cos(a) - y * Math.sin(a),
          oy = x * Math.sin(a) + y * Math.cos(a);
        const length = Math.hypot(ox, oy);
        const age = (seconds - i + 60) % 60;
        const pulse = age < 1 ? age : Math.exp(-(age - 1) / 12);
        ctx.strokeStyle = `rgba(${ink}, ${showSeconds ? 0.2 + 0.75 * pulse : 0.2})`;
        ctx.beginPath();
        ctx.moveTo(s / 2 + ox, s / 2 + oy);
        ctx.lineTo(
          s / 2 + ox * (1 - (s * 0.035) / length),
          s / 2 + oy * (1 - (s * 0.035) / length),
        );
        ctx.stroke();
      }
      ctx.fillStyle = `rgb(${ink})`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (code) {
        ctx.font = `600 ${s * 0.075}px -apple-system, sans-serif`;
        ctx.globalAlpha = 0.48;
        ctx.fillText(code, s / 2, s * 0.22);
        ctx.globalAlpha = 1;
      }
      ctx.save();
      ctx.translate(s / 2, s * (code ? 0.54 : 0.5));
      ctx.scale(0.68, 1);
      ctx.font = `900 ${s * 0.44}px ui-rounded, -apple-system, sans-serif`;
      ctx.textAlign = 'left';
      const split = timeText.indexOf(':');
      const hours = timeText.slice(0, split);
      const minutes = timeText.slice(split + 1);
      const bounds = ctx.measureText(timeText);
      const digits = ctx.measureText(hours + minutes);
      const colon = ctx.measureText(':');
      const x = (bounds.actualBoundingBoxLeft - bounds.actualBoundingBoxRight) / 2;
      const y = (digits.actualBoundingBoxAscent - digits.actualBoundingBoxDescent) / 2;
      const colonY = (colon.actualBoundingBoxAscent - colon.actualBoundingBoxDescent) / 2;
      ctx.fillText(hours, x, y);
      ctx.fillText(':', x + ctx.measureText(hours).width, colonY);
      ctx.fillText(minutes, x + ctx.measureText(hours + ':').width, y);
      ctx.restore();
      ctx.restore();
    },
    [size, mono, dark, isDay, now, showSeconds, code, timeText],
  );
  return (
    <Box
      dataKind="clock-digital"
      style={{
        layout: { width: px(size), height: px(size) },
        corners: corners(24, 'superellipse', 1.6),
      }}
    >
      <Canvas
        width={size}
        height={size}
        onDraw={draw}
        aria-label={t('Digital clock {time}', { time: digital })}
      />
    </Box>
  );
});
