/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useSystemTimeLocale, formatSystemDate } from '../../../locale/system.js';
import * as React from 'react';
import { colorToken, corners, insets, px, rgba, SolidMaterial } from '@kgx/ir';
import { ActionMenu, Box, KgxIcon, Pressable, Text } from '@kgx/ui';
import { Tool } from '../../tools.js';
import { showNumber } from '../model/numbers.js';
import { CURRENCY, KINDS, unitsOf, type Unit } from '../model/units.js';
import type { CalculatorSession } from '../session.js';
import { fit } from './display.js';

const LONG = 14;

/** A long list in parts, for a menu that does not scroll. */
function inParts(
  units: readonly Unit[],
  chosen: string,
  choose: (id: string) => void,
): React.ComponentProps<typeof ActionMenu>['items'] {
  const item = ({ id, name, sign }: Unit) => ({
    label: name === sign ? name : `${name} (${sign})`,
    checked: id === chosen,
    onSelect: () => choose(id),
  });
  if (units.length <= LONG) return units.map(item);
  const others = units.slice(LONG - 3);
  const parts = Array.from({ length: Math.ceil(others.length / LONG) }, (_, at) =>
    others.slice(at * LONG, (at + 1) * LONG),
  );
  return [
    ...units.slice(0, LONG - 3).map(item),
    'separator',
    ...parts.map((part) => ({
      label: `${part[0]?.id ?? ''} – ${part.at(-1)?.id ?? ''}`,
      submenu: part.map(item),
    })),
  ];
}

function Side({
  session,
  side,
  width,
}: {
  readonly session: CalculatorSession;
  readonly side: 'from' | 'to';
  readonly width: number;
}) {
  const [open, setOpen] = React.useState(false);
  const { exchange } = session.state;
  const { rates } = session.shown.state();
  const units = unitsOf(exchange.kind, rates);
  const id = exchange[side];
  const unit = units.find((one) => one.id === id);
  const typed = side === 'from';
  const { converted } = session;
  const number = typed
    ? session.text.large
    : converted === null
      ? '—'
      : showNumber(converted, session.state);
  const shown = fit(number, width - 100, 28);
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(6),
          height: px(38),
        },
      }}
    >
      <ActionMenu
        aria-label={typed ? 'Convert From' : 'Convert To'}
        align="start"
        open={open}
        onOpenChange={setOpen}
        items={inParts(units, id, (next) => session.turnUnit(side, next))}
        trigger={
          <Pressable
            ariaLabel={`${typed ? 'From' : 'To'}: ${unit?.name ?? id}`}
            title={unit?.name ?? id}
            disabled={units.length === 0}
            onActivate={() => setOpen(!open)}
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                gap: px(2),
                height: px(26),
                padding: insets(0, 6),
                flexShrink: 0,
              },
              corners: corners(13, 'round'),
              material: new SolidMaterial(
                open ? colorToken('selectionHighlight') : rgba(0, 0, 0, 0),
              ),
              states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
            }}
          >
            <Text size={13} weight={600} tone="secondary">
              {unit?.sign ?? id}
            </Text>
            <KgxIcon icon="chevrons-up-down" size={11} />
          </Pressable>
        }
      />
      <Pressable
        ariaLabel={typed ? `Typed: ${number}` : `Converted: ${number}. Type here`}
        onActivate={() => {
          if (!typed) session.swap();
        }}
        style={{
          layout: {
            flexGrow: 1,
            minWidth: px(0),
            height: px(38),
            padding: insets(0),
            display: 'flex',
            direction: 'row',
            justifyContent: 'end',
            alignItems: 'center',
          },
          material: new SolidMaterial(rgba(0, 0, 0, 0)),
          cursor: 'default',
        }}
      >
        <Text
          size={shown.size}
          tone={typed ? 'primary' : 'secondary'}
          style={{ typography: { tabularNums: true, whiteSpace: 'nowrap' } }}
        >
          {shown.text}
        </Text>
      </Pressable>
    </Box>
  );
}

/** One size in two units. What is typed is above. */
export function Converter({
  session,
  width,
}: {
  readonly session: CalculatorSession;
  readonly width: number;
}) {
  const system = useSystemTimeLocale();
  const [open, setOpen] = React.useState(false);
  const { exchange } = session.state;
  const { problem, loading, rates } = session.shown.state();
  const money = exchange.kind === CURRENCY;
  return (
    <Box style={{ layout: { display: 'flex', direction: 'column' } }}>
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'between',
            height: px(28),
          },
        }}
      >
        <ActionMenu
          aria-label="Kind of Unit"
          open={open}
          onOpenChange={setOpen}
          items={KINDS.map((kind) => ({
            label: kind,
            checked: kind === exchange.kind,
            onSelect: () => session.turnKind(kind),
          }))}
          trigger={
            <Pressable
              ariaLabel={`Kind of Unit: ${exchange.kind}`}
              onActivate={() => setOpen(!open)}
              style={{
                layout: {
                  display: 'flex',
                  direction: 'row',
                  alignItems: 'center',
                  gap: px(3),
                  height: px(26),
                  padding: insets(0, 8),
                },
                corners: corners(13, 'round'),
                material: new SolidMaterial(rgba(0, 0, 0, 0)),
                states: {
                  hover: { material: new SolidMaterial(colorToken('selectionHighlight')) },
                },
              }}
            >
              <Text size={13} weight={600}>
                {exchange.kind}
              </Text>
              <KgxIcon icon="chevron-down" size={11} />
            </Pressable>
          }
        />
        <Tool label="Swap" icon="refresh" action={session.swap} />
      </Box>
      {money && problem !== null ? (
        <Pressable
          ariaLabel={`${problem} Try Again`}
          onActivate={session.askRates}
          style={{
            layout: { padding: insets(8), minHeight: px(76) },
            material: new SolidMaterial(rgba(0, 0, 0, 0)),
          }}
        >
          <Text size={13} tone="secondary">
            {problem} Try again.
          </Text>
        </Pressable>
      ) : (
        <>
          <Side session={session} side="from" width={width} />
          <Side session={session} side="to" width={width} />
        </>
      )}
      <Box style={{ layout: { height: px(14), padding: insets(0, 6) } }}>
        {money && (loading || rates) && (
          <Text size={10} tone="muted">
            {loading || !rates
              ? 'The rates are coming…'
              : `Rates of ${formatSystemDate(system, new Date(rates.at))}`}
          </Text>
        )}
      </Box>
    </Box>
  );
}
