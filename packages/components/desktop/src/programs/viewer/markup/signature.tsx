/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
  transparentColor,
} from '@kgx/ir';
import type { HostSurfacePointerEvent } from '@kgx/host';
import {
  AlertDialog,
  Box,
  Button,
  CanvasSurface,
  Input,
  Row,
  SegmentedControl,
  Stack,
  Text,
} from '@kgx/ui';
import { asCanvasLike, presentCanvas } from '../../media/types.js';
import type { ViewerSession } from '../session.js';
import type { MarkupPoint } from '../types.js';
import { useTranslation } from '../../../locale/i18n.js';
import type { FoundInk } from './ink.js';
import { SignatureScan } from './scan.js';

const PAD_W = 360;
const PAD_H = 150;

/** Where the person writes a signature. */
export function SignaturePadDialog({
  session,
}: {
  readonly session: ViewerSession;
}): React.ReactElement {
  const t = useTranslation();
  const [strokes, setStrokes] = React.useState<readonly (readonly MarkupPoint[])[]>([]);
  const [label, setLabel] = React.useState<string>(t('My Signature'));
  const [way, setWay] = React.useState<'draw' | 'camera'>('draw');
  const [found, setFound] = React.useState<FoundInk | null>(null);
  const [held, setHeld] = React.useState(false);
  const drawing = React.useRef<MarkupPoint[] | null>(null);
  const canvasRef = React.useRef<unknown>(null);

  const paint = React.useCallback(
    (node: unknown, list: readonly (readonly MarkupPoint[])[] = strokes) => {
      const canvas = asCanvasLike(node);
      if (!canvas) return;
      if (canvas.width !== PAD_W) canvas.width = PAD_W;
      if (canvas.height !== PAD_H) canvas.height = PAD_H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#fcfcfa';
      ctx.fillRect(0, 0, PAD_W, PAD_H);
      // Baseline guide
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(20, PAD_H - 34);
      ctx.lineTo(PAD_W - 20, PAD_H - 34);
      ctx.stroke();

      if (way === 'camera') {
        if (!found) return presentCanvas(canvas);
        const scale = Math.min((PAD_W - 40) / found.aspect, PAD_H - 30);
        const [wide, high] = [scale * found.aspect, scale];
        const [left, top] = [(PAD_W - wide) / 2, (PAD_H - high) / 2];
        ctx.fillStyle = '#141720';
        ctx.beginPath();
        for (const line of found.outlines) {
          line.forEach(({ x, y }, at) => {
            if (at === 0) ctx.moveTo(left + x * wide, top + y * high);
            else ctx.lineTo(left + x * wide, top + y * high);
          });
          ctx.closePath();
        }
        ctx.fill('evenodd');
        return presentCanvas(canvas);
      }
      ctx.strokeStyle = '#141720';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const stroke of list) {
        if (stroke.length < 2) continue;
        ctx.beginPath();
        const first = stroke[0]!;
        ctx.moveTo(first.x * PAD_W, first.y * PAD_H);
        for (let i = 1; i < stroke.length; i += 1) {
          const pt = stroke[i]!;
          ctx.lineTo(pt.x * PAD_W, pt.y * PAD_H);
        }
        ctx.stroke();
      }
      presentCanvas(canvas);
    },
    [strokes, way, found],
  );

  React.useLayoutEffect(() => {
    paint(canvasRef.current, strokes);
  }, [paint, strokes]);

  const toPoint = (event: HostSurfacePointerEvent): MarkupPoint => ({
    x: Math.max(
      0.02,
      Math.min(0.98, (event.clientX - event.rect.left) / Math.max(1, event.rect.width)),
    ),
    y: Math.max(
      0.02,
      Math.min(0.98, (event.clientY - event.rect.top) / Math.max(1, event.rect.height)),
    ),
  });

  const close = (): void => session.set({ signaturePadOpen: false });
  const name = label.trim() || t('Signature');
  const empty = way === 'draw' ? strokes.length === 0 : found === null;
  const save = (): void => {
    if (way === 'camera') {
      if (found) session.addSignature(found.outlines, name, found.aspect, true);
      return;
    }
    if (strokes.length === 0) return;
    session.addSignature(strokes, name);
  };

  return (
    <AlertDialog
      open
      dismissible
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={t('Create Signature')}
      description={t('Draw your signature below. It can be stamped onto any PDF page or image.')}
      style={{ layout: { maxWidth: px(402) } }}
      actions={
        <Row justify="between" style={{ layout: { width: pct(100) } }}>
          {way === 'draw' ? (
            <Button variant="secondary" disabled={empty} onClick={() => setStrokes([])}>
              {t('Clear')}
            </Button>
          ) : (
            <Button variant="secondary" disabled={empty} onClick={() => setHeld(!held)}>
              {held ? t('Try Again') : t('Hold')}
            </Button>
          )}
          <Row gapPx={8}>
            <Button onClick={close}>{t('Cancel')}</Button>
            <Button variant="primary" disabled={empty} onClick={save}>
              {t('Done')}
            </Button>
          </Row>
        </Row>
      }
    >
      <Stack gapPx={10}>
        <SegmentedControl<'draw' | 'camera'>
          even
          aria-label={t('Create Signature')}
          items={[
            { value: 'draw', label: t('Draw') },
            { value: 'camera', label: t('Camera') },
          ]}
          value={way}
          onChange={setWay}
        />
        {way === 'camera' && (
          <SignatureScan width={PAD_W} height={200} held={held} onFound={setFound} />
        )}
        <Box
          style={{
            layout: { width: px(PAD_W), height: px(PAD_H), overflow: 'hidden' },
            corners: corners(10, 'round'),
            border: { width: 1, style: 'solid', color: colorToken('separator') },
            material: new SolidMaterial(rgba(252, 252, 250)),
          }}
        >
          <CanvasSurface
            canvasRef={canvasRef}
            onCanvasReady={(node) => paint(node, strokes)}
            width={PAD_W}
            height={PAD_H}
            ariaLabel={t('Signature drawing pad')}
            style={{
              layout: { width: px(PAD_W), height: px(PAD_H) },
              material: new SolidMaterial(transparentColor),
              cursor: 'default',
            }}
            onPointerDownEvent={(event) => {
              if (way === 'camera') return;
              event.setPointerCapture();
              const pt = toPoint(event);
              drawing.current = [pt];
              setStrokes((prev) => [...prev, [pt]]);
            }}
            onPointerMoveEvent={(event) => {
              if (!drawing.current) return;
              const pt = toPoint(event);
              drawing.current.push(pt);
              const next = [...strokes.slice(0, -1), [...drawing.current]];
              paint(canvasRef.current, next);
            }}
            onPointerUpEvent={() => {
              if (!drawing.current) return;
              const finished = [...drawing.current];
              drawing.current = null;
              setStrokes((prev) => [...prev.slice(0, -1), finished]);
            }}
          />
        </Box>
        <Row gapPx={8} align="center">
          <Text size={12} tone="secondary">
            {t('Label')}
          </Text>
          <Input
            aria-label={t('Signature label')}
            value={label}
            onChange={setLabel}
            style={{ layout: { flexGrow: 1, padding: insets(2, 8) } }}
          />
        </Row>
      </Stack>
    </AlertDialog>
  );
}

/** Inline modal prompt for placing styled Text or Sticky Note annotations onto images & PDFs. */
export function TextAnnotationDialog({
  session,
}: {
  readonly session: ViewerSession;
}): React.ReactElement | null {
  const t = useTranslation();
  const prompt = session.state().textPrompt;
  const [value, setValue] = React.useState(prompt?.value ?? '');
  if (!prompt) return null;
  const close = (): void => session.set({ textPrompt: null });
  const commit = (): void => {
    const text = value.trim();
    if (prompt.id !== undefined) {
      session.writeNote(prompt.id, text);
      close();
      return;
    }
    if (!text) {
      close();
      return;
    }
    const { markupStyle } = session.state();
    const id = `mk-${Date.now().toString(36)}`;
    if (prompt.kind === 'note') {
      session.addMarkup({
        id,
        kind: 'note',
        x: prompt.x,
        y: prompt.y,
        text,
        color: '#ffcc00',
        strokeWidth: 2,
        opacity: 1,
      });
    } else {
      session.addMarkup({
        id,
        kind: 'text',
        x: prompt.x,
        y: prompt.y,
        text,
        fontSize: markupStyle.fontSize,
        color: markupStyle.color,
        strokeWidth: markupStyle.strokeWidth,
        opacity: markupStyle.opacity,
        ...(markupStyle.filled ? { background: 'rgba(20, 22, 28, 0.72)' } : {}),
      });
    }
    close();
  };

  return (
    <AlertDialog
      open
      dismissible
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={
        prompt.id !== undefined
          ? prompt.kind === 'note'
            ? t('Note')
            : t('Text')
          : prompt.kind === 'note'
            ? t('Add Sticky Note')
            : t('Add Text Annotation')
      }
      actions={
        <Row justify="end" gapPx={8}>
          <Button onClick={close}>{t('Cancel')}</Button>
          <Button
            variant="primary"
            disabled={!value.trim() && prompt.id === undefined}
            onClick={commit}
          >
            {prompt.id === undefined ? t('Add') : t('Save')}
          </Button>
        </Row>
      }
    >
      <Input
        autoFocus
        fullWidth
        aria-label={prompt.kind === 'note' ? t('Note text') : t('Annotation text')}
        placeholder={prompt.kind === 'note' ? t('Write a review comment…') : t('Type label text…')}
        value={value}
        onChange={setValue}
        onSubmit={commit}
      />
    </AlertDialog>
  );
}
