/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { grabCrop, pullCrop, pullShaped, type CropGrab } from '../crop.js';
import { hitTestMarkup, moveMarkupItem } from '../markup/draw.js';
import { handleAt, pullHandle, settled } from '../markup/handles.js';
import { shapeOf } from '../markup/sketch.js';
import { isPickTool, lineOf, type PickTool } from '../select/tools.js';
import { type ViewerSession, type ViewerState } from '../session.js';
import type { CropRect, MarkupItem, MarkupPoint } from '../types.js';
import type { StageBrush } from './brush.js';
import { createMarkupDraft, extendMarkupDraft } from './draw.js';

interface Pull {
  readonly start: MarkupPoint;
  readonly move: (at: MarkupPoint) => void;
  readonly end?: () => void;
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

function normPoint(event: HostSurfacePointerEvent): MarkupPoint {
  return {
    x: clamp01((event.clientX - event.rect.left) / Math.max(1, event.rect.width)),
    y: clamp01((event.clientY - event.rect.top) / Math.max(1, event.rect.height)),
  };
}

/** What the pointer does on the picture: choose, draw, move, compare or cut. */
export function useStagePointer(
  session: ViewerSession,
  state: ViewerState,
  displayW: number,
  displayH: number,
  brush?: StageBrush,
) {
  const pull = React.useRef<Pull | null>(null);
  const [draft, setDraft] = React.useState<MarkupItem | null>(null);
  /** The line of a choice while it is drawn. */
  const [line, setLine] = React.useState<readonly MarkupPoint[] | null>(null);
  const reach = { x: 9 / displayW, y: 9 / displayH };
  const aspect = displayW / displayH;

  const cut = (start: MarkupPoint, from: CropRect): Pull => {
    const wide = { x: 14 / displayW, y: 14 / displayH };
    const grab: CropGrab = grabCrop(from, start, wide);
    const { cropShape } = state;
    // The picture is wider than it is high, and its parts are counted by themselves.
    const shape = cropShape === null ? null : cropShape / aspect;
    return {
      start,
      move: (at) =>
        session.set({
          cropDraft:
            shape === null
              ? pullCrop(from, grab, start, at)
              : pullShaped(from, grab, start, at, shape),
        }),
    };
  };

  const pick = (tool: PickTool, start: MarkupPoint, more: boolean): Pull => {
    if (tool === 'alpha') {
      session.pickAlike(start, 0.04, more);
      return {
        start,
        // The further it is pulled, the more is alike.
        move: (at) =>
          session.pickAlike(
            start,
            Math.min(1, 0.04 + Math.hypot(at.x - start.x, (at.y - start.y) / aspect) * 1.4),
            more,
          ),
        end: () => session.settlePick(),
      };
    }
    let way: readonly MarkupPoint[] = [start];
    return {
      start,
      move: (at) => {
        way = lineOf(tool, start, way, at);
        setLine(way);
      },
      end: () => {
        if (way.length > 2) session.pickLine(way, more, tool === 'smart-lasso');
        else session.setPick(null);
      },
    };
  };

  const presses = React.useRef({ count: 0, at: 0, x: 0, y: 0 });
  const pressesOf = (event: HostSurfacePointerEvent): number => {
    const last = presses.current;
    const now = performance.now();
    const again =
      now - last.at < 420 && Math.hypot(event.clientX - last.x, event.clientY - last.y) < 6;
    const count = again ? last.count + 1 : 1;
    presses.current = { count, at: now, x: event.clientX, y: event.clientY };
    return count;
  };

  /** Chooses words: a second press takes the whole word, and a third one its line. */
  const read = (event: HostSurfacePointerEvent, start: MarkupPoint, count: number): Pull | null => {
    if (!session.beginWords(start, count, event.shiftKey === true)) return null;
    return { start, move: (at) => session.pullWords(at), end: () => session.endWords() };
  };

  const hold = (start: MarkupPoint): Pull | null => {
    const chosen = session.activeMarkup().find(({ id }) => id === state.selectedMarkupId);
    const handle = chosen ? handleAt(chosen, start, reach, aspect) : null;
    if (chosen && handle)
      return {
        start,
        move: (at) => session.replaceMarkup(chosen.id, pullHandle(chosen, handle, at, aspect)),
        end: () => session.settle(),
      };
    const hit = hitTestMarkup(session.activeMarkup(), start.x, start.y);
    session.set({ selectedMarkupId: hit?.id ?? null });
    if (!hit) return null;
    if (hit.kind === 'mark') {
      // It stays on its words. A pull from it chooses words, as from anywhere on them.
      let begun = false;
      return {
        start,
        move: (at) => {
          if (!begun && Math.hypot((at.x - start.x) * displayW, (at.y - start.y) * displayH) < 4)
            return;
          if (!begun) session.set({ selectedMarkupId: null });
          if (!begun) session.beginWords(start, 1, false);
          begun = true;
          session.pullWords(at);
        },
        end: () => begun && session.endWords(),
      };
    }
    return {
      start,
      move: (at) =>
        session.replaceMarkup(hit.id, moveMarkupItem(hit, at.x - start.x, at.y - start.y)),
      end: () => session.settle(),
    };
  };

  const down = (event: HostSurfacePointerEvent): void => {
    const at = normPoint(event);
    event.setPointerCapture();
    const isImage = state.kind === 'image';
    if (brush && isImage) {
      let way: readonly MarkupPoint[] = [at];
      setLine(way);
      pull.current = {
        start: at,
        move: (to) => {
          way = brush.size === 0 ? [to] : [...way, to];
          setLine(way);
        },
        end: () => brush.use(way, brush.size / 2 / displayW),
      };
      return;
    }
    if (state.comparing && isImage) {
      session.set({ splitPos: at.x });
      pull.current = { start: at, move: (to) => session.set({ splitPos: to.x }) };
      return;
    }
    if (state.cropping && isImage) {
      pull.current = cut(at, state.cropDraft);
      return;
    }
    if (!isImage && state.kind !== 'pdf') return;
    const { tool } = state.markupStyle;
    const count = pressesOf(event);
    const holds = !state.markupOpen || tool === 'select';
    // A second press on a mark opens what is written about it.
    if (count === 2 && holds && state.selectedMarkupId && session.editNote(state.selectedMarkupId))
      return;
    if (!isImage && holds) {
      pull.current = (state.marking ? null : hold(at)) ?? read(event, at, count);
      return;
    }
    if (!state.markupOpen) return;
    if (isPickTool(tool)) {
      if (isImage) pull.current = pick(tool, at, event.shiftKey === true);
      return;
    }
    if (tool === 'select') {
      pull.current = hold(at);
      return;
    }
    if (tool === 'text' || tool === 'note') {
      session.set({ textPrompt: { kind: tool, x: at.x, y: at.y, value: '' } });
      return;
    }
    if (tool === 'signature') {
      session.stampSignature(at, aspect);
      return;
    }
    const first = createMarkupDraft(state, at);
    if (!first) return;
    let now = first;
    setDraft(first);
    pull.current = {
      start: at,
      move: (to) => {
        now = extendMarkupDraft(now, at, to, aspect);
        setDraft(now);
      },
      end: () => {
        session.addMarkup(
          tool === 'sketch' && now.kind === 'pen' ? shapeOf(now, aspect) : settled(now),
        );
        // What was drawn is held next, to put it right. A pen goes on writing.
        if (now.kind !== 'pen' && now.kind !== 'highlighter')
          session.setMarkupStyle({ tool: 'select' });
      },
    };
  };

  const up = (): void => {
    const { current } = pull;
    pull.current = null;
    current?.end?.();
    setDraft(null);
    setLine(null);
  };

  return {
    draft,
    line,
    down,
    move: (event: HostSurfacePointerEvent) => {
      if (pull.current) pull.current.move(normPoint(event));
      // Shows how much the brush would take.
      else if (brush && brush.size > 0) setLine([normPoint(event)]);
    },
    leave: () => {
      if (!pull.current) setLine(null);
    },
    up,
  };
}
