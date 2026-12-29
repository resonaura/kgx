/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import { Box, Input, Row, SegmentedControl, Select, Stack, Stepper, Text, Toggle } from '@kgx/ui';
import { PAPERS, type PaperId, type Printer } from '../../../core/printing.js';
import { useLocalize, useTranslation, type Message } from '../../../locale/i18n.js';
import type { FilterBook } from '../../filters/filter.js';
import { FilterSelect } from '../../filters/select.js';
import { PER_SHEET, type PerSheet } from '../paper/arrange.js';
import { MOST_COPIES, SCALES, type PrintChoice } from './choice.js';

const NAMES = 116;

export function Line({
  label,
  children,
}: {
  readonly label: Message;
  readonly children: React.ReactNode;
}): React.ReactElement {
  const t = useTranslation();
  return (
    <Row align="center" gapPx={10} style={{ layout: { minHeight: px(28) } }}>
      <Box style={{ layout: { width: px(NAMES), flexShrink: 0 } }}>
        <Text size={12} tone="secondary" style={{ typography: { align: 'right' } }}>
          {t(label)}
        </Text>
      </Box>
      <Row align="center" gapPx={8} style={{ layout: { flexGrow: 1, width: px(0) } }}>
        {children}
      </Row>
    </Row>
  );
}

/** A whole number that is typed or stepped. */
function Count({
  label,
  value,
  min,
  max,
  onChange,
}: {
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly onChange: (value: number) => void;
}): React.ReactElement {
  const [text, setText] = React.useState<string | null>(null);
  const done = (): void => {
    const typed = Math.round(Number(text));
    if (text !== null && text.trim() !== '' && Number.isFinite(typed))
      onChange(Math.min(max, Math.max(min, typed)));
    setText(null);
  };
  return (
    <>
      <Box style={{ layout: { width: px(58), flexShrink: 0 } }}>
        <Input
          fullWidth
          aria-label={label}
          value={text ?? String(value)}
          onChange={setText}
          onSubmit={done}
          onBlur={done}
        />
      </Box>
      <Stepper aria-label={label} value={value} min={min} max={max} onChange={onChange} />
    </>
  );
}

export interface OptionsProps {
  readonly printer: Printer | undefined;
  readonly choice: PrintChoice;
  readonly landscape: boolean;
  readonly range: string | null;
  readonly set: (patch: Partial<PrintChoice>) => void;
  readonly setRange: (range: string | null) => void;
  readonly filters: FilterBook | undefined;
}

/** The names of a sheet; its size is told beside names that nobody knows by heart. */
export function usePaperItems(printer: Printer | undefined): readonly {
  readonly value: PaperId;
  readonly label: string;
}[] {
  const localize = useLocalize();
  const known = printer?.papers.length ? printer.papers : PAPERS.map(({ id }) => id);
  return PAPERS.filter(({ id }) => known.includes(id)).map(({ id, name }) => ({
    value: id,
    label: localize(name),
  }));
}

export function Options(props: OptionsProps): React.ReactElement {
  const t = useTranslation();
  const { printer, choice, landscape, range, set, setRange, filters } = props;
  const { copies, sides, color, paper, scale, perSheet } = choice;
  const papers = usePaperItems(printer);
  return (
    <Stack gapPx={9}>
      <Line label="Copies">
        <Count
          label={t('Copies')}
          value={copies}
          min={1}
          max={MOST_COPIES}
          onChange={(next) => set({ copies: next })}
        />
      </Line>
      <Line label="Pages">
        <SegmentedControl<'all' | 'some'>
          aria-label={t('Pages')}
          size="sm"
          value={range === null ? 'all' : 'some'}
          items={[
            { value: 'all', label: t('All') },
            { value: 'some', label: t('Range') },
          ]}
          onChange={(next) => setRange(next === 'all' ? null : '1')}
        />
        {range !== null && (
          <Box style={{ layout: { flexGrow: 1, width: px(0) } }}>
            <Input
              fullWidth
              aria-label={t('Pages')}
              placeholder="1-3, 5"
              value={range}
              onChange={setRange}
            />
          </Box>
        )}
      </Line>
      {printer?.duplex !== false && (
        <Line label="Double-Sided">
          <Select<PrintChoice['sides']>
            aria-label={t('Double-Sided')}
            value={sides}
            items={[
              { value: 'one', label: t('Off') },
              { value: 'long', label: t('On (Long Edge)') },
              { value: 'short', label: t('On (Short Edge)') },
            ]}
            onChange={(next) => set({ sides: next })}
          />
        </Line>
      )}
      {printer?.color !== false && (
        <Line label="Print in Color">
          <Toggle
            aria-label={t('Print in Color')}
            isOn={color}
            onIsOnChange={(next) => set({ color: next })}
          />
        </Line>
      )}
      <Line label="Paper Size">
        <Select<PaperId>
          aria-label={t('Paper Size')}
          value={paper}
          items={papers}
          onChange={(next) => set({ paper: next })}
        />
      </Line>
      <Line label="Orientation">
        <SegmentedControl<'portrait' | 'landscape'>
          aria-label={t('Orientation')}
          size="sm"
          value={landscape ? 'landscape' : 'portrait'}
          items={[
            { value: 'portrait', label: t('Portrait'), disabled: perSheet !== 1 },
            { value: 'landscape', label: t('Landscape'), disabled: perSheet !== 1 },
          ]}
          onChange={(next) => set({ landscape: next === 'landscape' })}
        />
      </Line>
      <Line label="Scale">
        <SegmentedControl<'fit' | 'own'>
          aria-label={t('Scale')}
          size="sm"
          value={scale === 'fit' || perSheet !== 1 ? 'fit' : 'own'}
          items={[
            { value: 'fit', label: t('Fit') },
            { value: 'own', label: '%', disabled: perSheet !== 1 },
          ]}
          onChange={(next) => set({ scale: next === 'fit' ? 'fit' : 100 })}
        />
        {scale !== 'fit' && perSheet === 1 && (
          <Count
            label={t('Scale')}
            value={scale}
            {...SCALES}
            onChange={(next) => set({ scale: next })}
          />
        )}
      </Line>
      <Line label="Pages per Sheet">
        <Select<string>
          aria-label={t('Pages per Sheet')}
          value={String(perSheet)}
          items={PER_SHEET.map((one) => ({ value: String(one), label: String(one) }))}
          onChange={(next) =>
            set({
              perSheet: PER_SHEET.find((one) => String(one) === next) ?? (1 satisfies PerSheet),
            })
          }
        />
      </Line>
      {filters && (
        <Line label="Filter">
          <FilterSelect
            book={filters}
            value={choice.filter}
            onChange={(next) => set({ filter: next?.id ?? null })}
          />
        </Line>
      )}
    </Stack>
  );
}
