/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, px } from '@kgx/ir';
import { Box, Input, Row, Select, Stack, Text } from '@kgx/ui';
import { FORMATS, type StorageDisk } from '../../../core/storage.js';
import { useTranslation } from '../../../locale/i18n.js';
import { Ask } from '../../ask.js';
import { Tool, Tools } from '../../tools.js';
import { formatName } from '../names.js';
import {
  add,
  change,
  deedsOf,
  freeIn,
  isSame,
  nameFits,
  planOf,
  remove,
  resize,
  type Plan,
} from '../plan/parts.js';
import type { DiskSession } from '../session.js';
import { SIGNS } from '../signs.js';
import { useBytes } from './parts.js';
import { Pie } from './pie.js';

const GB = 1_000_000_000;
const inGb = (bytes: number): string => String(Math.round((bytes / GB) * 100) / 100);

function Line({
  label,
  children,
}: {
  readonly label: string;
  readonly children: React.ReactNode;
}): React.ReactElement {
  return (
    <Row align="center" gapPx={10}>
      <Box style={{ layout: { width: px(64), flexShrink: 0 } }}>
        <Text size={12} tone="secondary" style={{ typography: { align: 'right' } }}>
          {label}
        </Text>
      </Box>
      <Box style={{ layout: { flexGrow: 1, width: px(0) } }}>{children}</Box>
    </Row>
  );
}

/** A size that is typed: it counts when the person is done with it. */
function SizeField({
  bytes,
  disabled,
  onChange,
}: {
  readonly bytes: number;
  readonly disabled: boolean;
  readonly onChange: (bytes: number) => void;
}): React.ReactElement {
  const t = useTranslation();
  const [text, setText] = React.useState<string | null>(null);
  const done = (): void => {
    if (text !== null) onChange(Number(text.replace(',', '.')) * GB);
    setText(null);
  };
  return (
    <Input
      fullWidth
      aria-label={t('Size')}
      disabled={disabled}
      value={text ?? inGb(bytes)}
      onChange={setText}
      onSubmit={done}
      onBlur={done}
    />
  );
}

export function PartitionDialog({
  session,
  disk,
  within,
  onClose,
}: {
  readonly session: DiskSession;
  readonly disk: StorageDisk;
  readonly within: number;
  readonly onClose: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const bytes = useBytes();
  const [plan, setPlan] = React.useState<Plan>(() => planOf(disk));
  const [chosen, choose] = React.useState<string | null>(disk.parts[0]?.id ?? null);
  const [sure, setSure] = React.useState(false);
  const slice = plan.slices.find(({ key }) => key === chosen);
  const fresh = slice?.id === undefined;
  const more = add(plan, chosen, t('Untitled'));
  const good = plan.slices.every(
    ({ id, name, format }) => id !== undefined || nameFits(name, format),
  );
  const { lost, made, resized } = deedsOf(disk, plan);
  const names = (all: readonly { readonly name: string }[]): string =>
    all.map(({ name }) => `“${name}”`).join(', ');
  const free = freeIn(plan);

  if (sure)
    return (
      <Ask
        title={t('Partition “{name}”?', { name: disk.name })}
        description={
          lost.length > 0
            ? t('All files on the parts that go will be lost. This cannot be undone.')
            : t('The files on the parts that stay are kept.')
        }
        confirm="Partition"
        destructive
        width={440}
        onConfirm={() => {
          const { partition } = session.storage;
          if (!partition) return;
          const parts = plan.slices.map(({ id, name, format, start, bytes: size }) => ({
            ...(id === undefined ? {} : { id }),
            name,
            format,
            start,
            bytes: size,
          }));
          void session.run(
            { text: 'Partitioning “{name}”', values: { name: disk.name } },
            (watch) => partition(disk.id, parts, watch),
          );
        }}
        onClose={() => setSure(false)}
      >
        <Stack gapPx={6}>
          {lost.length > 0 && (
            <Text size={12} tone="critical">
              {t('Erased: {names}', { names: names(lost) })}
            </Text>
          )}
          {made.length > 0 && <Text size={12}>{t('Added: {names}', { names: names(made) })}</Text>}
          {resized.length > 0 && (
            <Text size={12}>{t('Resized: {names}', { names: names(resized) })}</Text>
          )}
        </Stack>
      </Ask>
    );
  return (
    <Ask
      title={t('Partition “{name}”', { name: disk.name })}
      confirm="Apply…"
      width={600}
      within={within}
      disabled={!good || plan.slices.length === 0 || isSame(disk, plan)}
      onConfirm={() => setSure(true)}
      onClose={onClose}
    >
      <Row align="center" gapPx={22}>
        <Stack gapPx={8} align="center">
          <Pie plan={plan} chosen={chosen} words={bytes} onChoose={choose} onChange={setPlan} />
          <Tools>
            <Tool
              label={t('Add Partition')}
              icon={SIGNS.plus}
              action={
                more &&
                (() => {
                  choose(`new-${plan.next}`);
                  setPlan(more);
                })
              }
            />
            <Tool
              label={t('Remove Partition')}
              icon={SIGNS.minus}
              action={
                slice &&
                (() => {
                  const rest = remove(plan, slice.key);
                  choose(rest.slices[0]?.key ?? null);
                  setPlan(rest);
                })
              }
            />
          </Tools>
        </Stack>
        <Stack gapPx={10} style={{ layout: { flexGrow: 1, width: px(0) } }}>
          {slice ? (
            <>
              <Line label={t('Name')}>
                <Input
                  fullWidth
                  aria-label={t('Name')}
                  disabled={!fresh}
                  value={slice.name}
                  onChange={(name) => setPlan(change(plan, slice.key, { name }))}
                />
              </Line>
              <Line label={t('Format')}>
                <Select
                  aria-label={t('Format')}
                  disabled={!fresh}
                  value={slice.format}
                  items={FORMATS.map((one) => ({ value: one, label: formatName(one) }))}
                  onChange={(format) => setPlan(change(plan, slice.key, { format }))}
                />
              </Line>
              <Line label={t('Size')}>
                <Row align="center" gapPx={8}>
                  <Box style={{ layout: { flexGrow: 1, width: px(0) } }}>
                    <SizeField
                      key={slice.key}
                      bytes={slice.bytes}
                      disabled={slice.fixed}
                      onChange={(size) => setPlan(resize(plan, slice.key, size))}
                    />
                  </Box>
                  <Text size={12} tone="secondary">
                    {t('GB')}
                  </Text>
                </Row>
              </Line>
              <Text size={11} tone="muted" style={{ layout: { padding: insets(4, 0, 0, 74) } }}>
                {slice.fixed
                  ? t('This partition cannot be resized.')
                  : fresh
                    ? nameFits(slice.name, slice.format)
                      ? t('It is empty at first.')
                      : t('This format cannot have such a name.')
                    : t('It cannot be smaller than {size}, as its files need that.', {
                        size: bytes(slice.least),
                      })}
              </Text>
            </>
          ) : (
            <Text size={12} tone="muted">
              {t('Choose a part of the disk, or add one.')}
            </Text>
          )}
          {free > 0 && (
            <Text size={12} tone="secondary">
              {t('Free: {size}', { size: bytes(free) })}
            </Text>
          )}
        </Stack>
      </Row>
    </Ask>
  );
}
