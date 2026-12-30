/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { insets, type UiStyleSpec } from '@kgx/ir';
import { composeStyles } from '../../../../styles/sheet.js';
import { useRetroLook } from '../../../../tokens/retro.js';
import { Heading, Row } from '../../../elements.js';
import { KgxIcon } from '../../../icons/lucide.js';
import { Button } from '../../../kit/button.js';
import { SegmentedControl } from '../../../kit/segments.js';
import { formatMonthHeading, today } from '../../../date/model.js';
import { agendaLabels } from './date.js';
import { useAgendaContext, type AgendaView } from './types.js';
import { useSay } from '../../../provider/language.js';

export function AgendaHeader({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ag = useAgendaContext();
  const retro = useRetroLook();
  const compact = ag?.isCompact ?? false;
  return (
    <Row
      justify="between"
      align="center"
      gapPx={compact ? 8 : 12}
      wrap
      className={className}
      dataAttrs={{ slot: 'agenda-header' }}
      style={composeStyles(
        retro
          ? {
              layout: { padding: compact ? insets(6, 10) : insets(8, 12) },
              ...retro.headerBar,
              typography: { color: retro.headerTextColor },
            }
          : {
              layout: {
                padding: compact ? insets(12, 12, 4, 12) : insets(16, 16, 4, 16),
              },
            },
        style,
      )}
    >
      {children}
    </Row>
  );
}

export function AgendaHeading({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ag = useAgendaContext();
  const retro = useRetroLook();
  const d = ag?.date ?? today();
  const label = ag?.heading ?? formatMonthHeading(d.year, d.month, ag?.locale);
  const compact = ag?.isCompact ?? false;
  return (
    <Heading
      level={2}
      size={compact ? 14 : retro?.kind === 'classic' ? 14 : 20}
      weight={
        retro?.kind === 'classic'
          ? 700
          : retro?.kind === 'metro' || retro?.kind === 'acryl'
            ? 400
            : retro?.kind === 'fluent'
              ? 600
              : 500
      }
      className={className}
      dataAttrs={{ slot: 'agenda-heading' }}
      style={composeStyles(
        {
          layout: { flexGrow: 1 },
          typography: {
            tabularNums: true,
            ...(retro ? { color: retro.headerTextColor } : {}),
            ...(retro?.kind === 'metro' || retro?.kind === 'acryl' || retro?.kind === 'fluent'
              ? { fontFamily: 'display' }
              : {}),
          },
        },
        style,
      )}
    >
      {children ?? label}
    </Heading>
  );
}

export function AgendaNavigation({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row
      align="center"
      gapPx={4}
      className={className}
      dataAttrs={{ slot: 'agenda-navigation' }}
      style={style}
    >
      {children}
    </Row>
  );
}

export function AgendaNavButton({
  slot = 'previous',
  'aria-label': ariaLabel,
  className,
  style,
  children,
}: {
  readonly slot?: 'previous' | 'next';
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  const ag = useAgendaContext();
  const label = ariaLabel ?? t(slot === 'next' ? 'Next' : 'Previous');
  return (
    <Button
      size="sm"
      variant="plain"
      isIconOnly
      aria-label={label}
      className={className}
      style={style}
      onPress={() => (slot === 'next' ? ag?.goToNext() : ag?.goToPrevious())}
    >
      {children ?? <KgxIcon name={slot === 'next' ? 'chevron-right' : 'chevron-left'} size={15} />}
    </Button>
  );
}

export function AgendaTodayButton({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  const ag = useAgendaContext();
  return (
    <Button
      size="sm"
      variant="outline"
      className={className}
      style={style}
      onPress={() => ag?.goToToday()}
    >
      {children ?? ag?.labels.today ?? t('Today')}
    </Button>
  );
}

export function AgendaViewSelector({
  views,
  size = 'sm',
  className,
  style,
}: {
  readonly views?: readonly AgendaView[];
  readonly size?: 'sm' | 'md' | 'lg';
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const t = useSay();
  const ag = useAgendaContext();
  const currentView = ag?.view ?? 'week';
  const list: readonly AgendaView[] =
    views ??
    ag?.views ??
    (currentView === '3day' ? ['day', '3day', 'week', 'month'] : ['day', 'week', 'month']);
  const viewLabels = ag?.labels.views ?? agendaLabels(t).views;

  return (
    <SegmentedControl<AgendaView>
      aria-label={t('Calendar view')}
      size={size}
      className={className}
      style={style}
      value={currentView}
      onValueChange={(next) => ag?.setView(next)}
      items={list.map((v) => ({ value: v, label: viewLabels[v] }))}
    />
  );
}
