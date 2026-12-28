/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Button, KgxIcon, LabeledContent, Row, Section, Text, Picker } from '@kgx/ui';
import { useTranslation } from '../locale/i18n.js';

export function Choice<T extends string>({
  radio,
  label,
  value,
  items,
  select,
  name,
  disabled,
}: {
  label: string;
  value: T;
  items: readonly T[];
  select: (next: T) => void;
  name: (key: T) => string;
  disabled?: boolean;
  radio?: boolean;
}) {
  return (
    <Picker<T>
      pickerStyle={radio ? 'inline' : 'menu'}
      label={label}
      selection={value}
      disabled={disabled}
      options={items.map((v) => ({ value: v, label: name(v) }))}
      onSelectionChange={select}
    />
  );
}
export function OrderedList<T extends string>({
  title,
  values,
  items,
  change,
  name,
  primary,
  detail,
  onAdd,
}: {
  title: string;
  values: readonly T[];
  items: readonly T[];
  change: (values: T[]) => void;
  name: (id: T) => string;
  primary?: boolean;
  /** A few words on each, beside its name. */
  detail?: (id: T) => string;
  /** Opens a list of its own, for more items than a menu holds. */
  onAdd?: () => void;
}) {
  const t = useTranslation();
  const free = items.filter((item) => !values.includes(item));
  const move = (from: number, to: number) => {
    const next = [...values];
    next.splice(to, 0, ...next.splice(from, 1));
    change(next);
  };
  return (
    <Section header={title}>
      {values.map((v, i) => (
        <LabeledContent key={v} label={name(v)}>
          <Row gapPx={4}>
            {detail?.(v) && (
              <Text size={12} tone="secondary">
                {detail(v)}
              </Text>
            )}
            {primary && i === 0 && (
              <Text size={12} tone="secondary">
                {t('primary')}
              </Text>
            )}
            <Button
              size="sm"
              variant="ghost"
              aria-label={t('up') + ' ' + name(v)}
              disabled={!i}
              onClick={() => move(i, i - 1)}
              icon={<KgxIcon name="chevron-up" size={14} />}
            />
            <Button
              size="sm"
              variant="ghost"
              aria-label={t('down') + ' ' + name(v)}
              disabled={i === values.length - 1}
              onClick={() => move(i, i + 1)}
              icon={<KgxIcon name="chevron-down" size={14} />}
            />
            <Button
              size="sm"
              variant="ghost"
              aria-label={t('remove') + ' ' + name(v)}
              disabled={values.length === 1}
              onClick={() => change(values.filter((other) => other !== v))}
              icon={<KgxIcon name="minus" size={14} />}
            />
          </Row>
        </LabeledContent>
      ))}
      {onAdd && free.length > 0 && (
        <Row justify="end">
          <Button size="sm" onClick={onAdd}>
            {t('add') + '…'}
          </Button>
        </Row>
      )}
      {!onAdd && free.length > 0 && (
        <Picker<string>
          label={t('add')}
          selection=""
          options={[
            { value: '', label: '＋' },
            ...free.map((value) => ({ value, label: name(value) })),
          ]}
          onSelectionChange={(v) => {
            const add = free.find((x) => x === v);
            if (add) change([...values, add]);
          }}
        />
      )}
    </Section>
  );
}
