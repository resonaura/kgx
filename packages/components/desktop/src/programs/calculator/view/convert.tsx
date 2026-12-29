/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useSystemTimeLocale, formatSystemDate, systemLocale } from '../../../locale/system.js';
import * as React from 'react';
import { colorToken, corners, insets, px, rgba, SolidMaterial } from '@kgx/ir';
import { ActionMenu, Box, KgxIcon, Pressable, Text } from '@kgx/ui';
import { Tool } from '../../tools.js';
import { showNumber } from '../model/numbers.js';
import { CURRENCY, KINDS, unitsOf, type Unit } from '../model/units.js';
import type { CalculatorSession } from '../session.js';
import { fit } from './display.js';
import { useLocalize, useTranslation } from '../../../locale/i18n.js';

const LONG = 14;

/** A long list in parts, for a menu that does not scroll. */
function inParts(
  units: readonly Unit[],
  chosen: string,
  choose: (id: string) => void,
  nameOf: (unit: Unit) => string,
): React.ComponentProps<typeof ActionMenu>['items'] {
  const item = (unit: Unit) => {
    const name = nameOf(unit);
    return {
      label: name === unit.sign ? name : `${name} (${unit.sign})`,
      checked: unit.id === chosen,
      onSelect: () => choose(unit.id),
    };
  };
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

/** Money has its names from the language itself, and the other units from the program. */
function useUnitName(kind: string): (unit: Unit) => string {
  const locale = systemLocale(useSystemTimeLocale());
  const localize = useLocalize();
  return React.useMemo(() => {
    if (kind !== CURRENCY) return ({ name }: Unit) => localize(name);
    const money = new Intl.DisplayNames([locale], { type: 'currency' });
    return ({ id }: Unit) => money.of(id) ?? id;
  }, [kind, locale, localize]);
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
  const localize = useLocalize();
  const nameOf = useUnitName(session.state.exchange.kind);
  const t = useTranslation();
  const [open, setOpen] = React.useState(false);
  const { exchange } = session.state;
  const { rates } = session.shown.state();
  const units = unitsOf(exchange.kind, rates);
  const id = exchange[side];
  const unit = units.find((one) => one.id === id);
  const typed = side === 'from';
  const { converted } = session;
  const number = typed
    ? localize(session.text.large)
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
        aria-label={typed ? t('Convert From') : t('Convert To')}
        align="start"
        open={open}
        onOpenChange={setOpen}
        items={inParts(units, id, (next) => session.turnUnit(side, next), nameOf)}
        trigger={
          <Pressable
            ariaLabel={t(typed ? 'From: {unit}' : 'To: {unit}', {
              unit: unit ? nameOf(unit) : id,
            })}
            title={unit ? nameOf(unit) : id}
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
        ariaLabel={
          typed ? t('Typed: {number}', { number }) : t('Converted: {number}. Type here', { number })
        }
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
  const localize = useLocalize();
  const t = useTranslation();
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
          aria-label={t('Kind of Unit')}
          open={open}
          onOpenChange={setOpen}
          items={KINDS.map((kind) => ({
            label: localize(kind),
            checked: kind === exchange.kind,
            onSelect: () => session.turnKind(kind),
          }))}
          trigger={
            <Pressable
              ariaLabel={t('Kind of Unit: {name}', { name: localize(exchange.kind) })}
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
                {localize(exchange.kind)}
              </Text>
              <KgxIcon icon="chevron-down" size={11} />
            </Pressable>
          }
        />
        <Tool label={t('Swap')} icon="refresh" action={session.swap} />
      </Box>
      {money && problem !== null ? (
        <Pressable
          ariaLabel={t('{problem} Try Again', { problem: localize(problem) })}
          onActivate={session.askRates}
          style={{
            layout: { padding: insets(8), minHeight: px(76) },
            material: new SolidMaterial(rgba(0, 0, 0, 0)),
          }}
        >
          <Text size={13} tone="secondary">
            {t('{problem} Try again.', { problem: localize(problem) })}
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
              ? t('The rates are coming…')
              : t('Rates of {date}', { date: formatSystemDate(system, new Date(rates.at)) })}
          </Text>
        )}
      </Box>
    </Box>
  );
}
