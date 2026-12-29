/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, px, SolidMaterial } from '@kgx/ir';
import { Box, LabeledContent, Picker, Section, Text, Toggle } from '@kgx/ui';
import type { DisplaysPort } from '../core/ports.js';
import { useTranslation } from '../locale/i18n.js';
import { usePort } from '../view/context.js';
import {
  around,
  moveDisplay,
  type Display,
  type DisplayChange,
  type DisplayMode,
  type DisplayTurn,
  type Point,
} from './arrange.js';
import { ResolutionTrial } from './trial.js';

const BOARD = { width: 500, height: 210, margin: 26 };
/** A press that went less than this chose a display, and did not move it. */
const SLOP = 4;
const STEP = 40;
const ARROWS: Readonly<Record<string, Point>> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

interface Drag {
  readonly id: string;
  readonly from: Point;
  readonly by: Point;
}

/** The displays as they stand, each of which can be dragged to another place. */
function Board({
  displays,
  chosen,
  choose,
  place,
}: {
  readonly displays: readonly Display[];
  readonly chosen: string;
  readonly choose: (id: string) => void;
  readonly place: (displays: readonly Display[]) => void;
}) {
  const t = useTranslation();
  const [drag, pull] = React.useState<Drag>();
  const all = around(displays);
  const unit = Math.min(
    (BOARD.width - 2 * BOARD.margin) / all.width,
    (BOARD.height - 2 * BOARD.margin) / all.height,
  );
  const left = (BOARD.width - all.width * unit) / 2;
  const top = (BOARD.height - all.height * unit) / 2;
  const move = ({ id, frame }: Display, by: Point): void =>
    place(moveDisplay(displays, id, { x: frame.x + by.x, y: frame.y + by.y }));
  return (
    <Box
      dataKind="displays-board"
      style={{
        layout: {
          position: 'relative',
          width: px(BOARD.width),
          height: px(BOARD.height),
          overflow: 'hidden',
          flexShrink: 0,
        },
      }}
    >
      {displays.map((display, index) => {
        const { id, frame } = display;
        const by = drag?.id === id ? drag.by : { x: 0, y: 0 };
        const name = display.name ?? t('displayNumber', { number: index + 1 });
        return (
          <Box
            key={id}
            role="option"
            dataKind="displays-one"
            ariaLabel={name}
            ariaSelected={chosen === id}
            tabIndex={0}
            onPointerDownEvent={(event) => {
              if (event.button !== 0) return;
              // The window behind it is not to come along.
              event.stopPropagation?.();
              event.setPointerCapture();
              choose(id);
              pull({ id, from: { x: event.clientX, y: event.clientY }, by: { x: 0, y: 0 } });
            }}
            onPointerMoveEvent={(event) =>
              pull(
                (now) =>
                  now && {
                    ...now,
                    by: { x: event.clientX - now.from.x, y: event.clientY - now.from.y },
                  },
              )
            }
            onPointerUpEvent={() => {
              if (drag && Math.hypot(drag.by.x, drag.by.y) > SLOP)
                move(display, { x: drag.by.x / unit, y: drag.by.y / unit });
              pull(undefined);
            }}
            onPointerCancel={() => pull(undefined)}
            onKeyDown={(event) => {
              const arrow = ARROWS[event.key];
              if (event.key === 'Enter' || event.key === ' ') choose(id);
              if (!arrow) return;
              event.preventDefault();
              choose(id);
              move(display, { x: arrow.x * STEP, y: arrow.y * STEP });
            }}
            style={{
              layout: {
                position: 'absolute',
                inset: {
                  left: px(left + (frame.x - all.x) * unit + by.x),
                  top: px(top + (frame.y - all.y) * unit + by.y),
                },
                width: px(Math.max(24, frame.width * unit - 2)),
                height: px(Math.max(18, frame.height * unit - 2)),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
                zIndex: drag?.id === id ? 2 : 1,
              },
              corners: corners(8, 'superellipse'),
              material: new SolidMaterial(colorToken(chosen === id ? 'accent' : 'surfaceHover')),
              border: { width: 1, style: 'solid', color: colorToken('separator') },
              cursor: 'grab',
              selectNone: true,
            }}
          >
            {index === 0 && (
              <Box
                ariaHidden
                style={{
                  layout: {
                    position: 'absolute',
                    inset: { left: px(0), top: px(0), right: px(0) },
                    height: px(7),
                  },
                  material: new SolidMaterial(colorToken('textPrimary', 0.35)),
                }}
              />
            )}
            <Text
              size={11}
              weight={600}
              style={{
                typography: {
                  truncate: true,
                  color: colorToken(chosen === id ? 'accentForeground' : 'textPrimary'),
                },
              }}
            >
              {name}
            </Text>
          </Box>
        );
      })}
    </Box>
  );
}

const TURNS: readonly DisplayTurn[] = [0, 90, 180, 270];
const modeKey = ({ width, height, refresh }: DisplayMode): string =>
  `${width}x${height}@${refresh}`;

/** The size of the interface, the resolution and the way of the picture. */
function Picture({
  display: { scale, scales = [], mode, modes = [], turn = 0 },
  change,
}: {
  readonly display: Display;
  readonly change: (change: DisplayChange) => void;
}) {
  const t = useTranslation();
  const all = new Map([...modes, ...(mode ? [mode] : [])].map((each) => [modeKey(each), each]));
  const sorted = [...all.values()].toSorted(
    (a, b) => b.width - a.width || b.height - a.height || b.refresh - a.refresh,
  );
  return (
    <>
      {scales.length > 1 && (
        <Picker
          label={t('displayScale')}
          selection={String(scale)}
          options={scales.map((each) => ({
            value: String(each),
            label: `${Math.round(each * 100)}%`,
          }))}
          onSelectionChange={(next) => change({ scale: Number(next) })}
        />
      )}
      {mode && sorted.length > 1 && (
        <Picker
          label={t('displayMode')}
          selection={modeKey(mode)}
          options={sorted.map((each) => ({
            value: modeKey(each),
            label: t('displayModeAt', {
              width: each.width,
              height: each.height,
              rate: Number((each.refresh / 1000).toFixed(2)),
            }),
          }))}
          onSelectionChange={(next) => {
            const wanted = all.get(next);
            if (wanted) change({ mode: wanted });
          }}
        />
      )}
      <Picker
        label={t('displayTurn')}
        selection={String(turn)}
        options={TURNS.map((degrees) => ({
          value: String(degrees),
          label: degrees === 0 ? t('displayNoTurn') : t('displayDegrees', { degrees }),
        }))}
        onSelectionChange={(next) => {
          const wanted = TURNS.find((degrees) => String(degrees) === next);
          if (wanted !== undefined) change({ turn: wanted });
        }}
      />
    </>
  );
}

/** Where the displays stand, and which of them is the main one. */
export function DisplaysArrangement({ port }: { readonly port: DisplaysPort }) {
  const t = useTranslation();
  const { displays } = usePort(port);
  const [picked, choose] = React.useState('');
  /** A resolution that the person has yet to agree to, and how all stood without it. */
  const [trial, attempt] = React.useState<{
    readonly id: string;
    readonly mode: string;
    readonly before: readonly Display[];
  }>();
  const chosen = displays.find(({ id }) => id === picked) ?? displays[0];
  if (!chosen) return null;
  const index = displays.indexOf(chosen);
  const { frame, scale } = chosen;
  const several = displays.length > 1;
  const change = (wanted: DisplayChange): void => {
    if (wanted.mode) attempt({ id: chosen.id, mode: modeKey(wanted.mode), before: displays });
    port.change?.(chosen.id, wanted);
  };
  // The host may refuse it. Then there is nothing to ask about.
  const tried =
    trial &&
    displays.some(({ id, mode }) => id === trial.id && mode && modeKey(mode) === trial.mode)
      ? trial
      : undefined;
  return (
    <>
      {several && (
        <Section footer={t('displaysHint')}>
          <Board displays={displays} chosen={chosen.id} choose={choose} place={port.arrange} />
        </Section>
      )}
      <Section header={chosen.name ?? t('displayNumber', { number: index + 1 })}>
        {several && (
          <Toggle
            label={t('displayMain')}
            description={t('displayMainHint')}
            isOn={index === 0}
            isDisabled={index === 0}
            onIsOnChange={() => port.setMain(chosen.id)}
          />
        )}
        <LabeledContent
          label={t('displayLooks')}
          value={t('displaySize', {
            width: Math.round(frame.width),
            height: Math.round(frame.height),
          })}
        />
        <LabeledContent
          label={t('displayPixels')}
          value={t('displaySize', {
            width: Math.round(frame.width * scale),
            height: Math.round(frame.height * scale),
          })}
        />
        {port.change && <Picture display={chosen} change={change} />}
      </Section>
      {tried && (
        <ResolutionTrial
          keep={() => attempt(undefined)}
          back={() => {
            attempt(undefined);
            port.arrange(tried.before);
          }}
        />
      )}
    </>
  );
}
