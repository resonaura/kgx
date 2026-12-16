/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { type UiStyleSpec } from '@kgx/ir';
import { composeStyles } from '../../../../styles/sheet.js';
import { Text } from '../../../elements.js';
import { formatHourCycleOption, toCalendarDateTime } from './date.js';
import { useAgendaContext, type AgendaEvent, type NormalizedAgendaEvent } from './types.js';

export function AgendaEventTitle({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ag = useAgendaContext();
  const compact = ag?.isCompact ?? false;
  return (
    <Text
      size={compact ? 10 : 12}
      weight={500}
      className={className}
      dataAttrs={{ slot: 'agenda-event-title' }}
      style={composeStyles({ typography: { truncate: true, lineHeight: 1.25 } }, style)}
    >
      {children}
    </Text>
  );
}

export function AgendaEventTime({
  event: rawEvent,
  className,
  style,
  children,
}: {
  readonly event?: NormalizedAgendaEvent | AgendaEvent;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ag = useAgendaContext();
  const timeZone = ag?.timeZone ?? 'UTC';
  const fmt = React.useMemo(
    () =>
      new Intl.DateTimeFormat(ag?.locale, {
        hour: 'numeric',
        minute: '2-digit',
        timeZone,
        ...formatHourCycleOption(ag?.hourCycle),
      }),
    [ag?.hourCycle, ag?.locale, timeZone],
  );

  let text = '';
  if (children === undefined && rawEvent) {
    const startDt = toCalendarDateTime(rawEvent.start, timeZone);
    const endDt = toCalendarDateTime(rawEvent.end, timeZone);
    text = `${fmt.format(startDt.toDate(timeZone))} \u2013 ${fmt.format(endDt.toDate(timeZone))}`;
  }

  return (
    <Text
      size={10}
      tone="muted"
      className={className}
      dataAttrs={{ slot: 'agenda-event-time' }}
      style={composeStyles({ typography: { truncate: true, lineHeight: 1.25 } }, style)}
    >
      {children ?? text}
    </Text>
  );
}
