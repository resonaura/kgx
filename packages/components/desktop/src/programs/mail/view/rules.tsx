/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import { Input, Row, Stack } from '@kgx/ui';
import {
  localizeItems,
  useLocalize,
  useTranslation,
  type Message as Words,
} from '../../../locale/i18n.js';
import { Choice, Pick, SignButton, useMail } from './parts.js';
import {
  ASPECTS,
  CATEGORIES,
  FLAGS,
  type Action,
  type Aspect,
  type Condition,
  type Deed,
  type How,
} from '../library/types.js';
import {
  ASPECT_NAMES,
  CATEGORY_NAMES,
  DEED_NAMES,
  FLAG_NAMES,
  HOW_NAMES,
  ROLE_NAMES,
} from '../names.js';
import type { MailSession } from '../session.js';

const sign = (path: string) => ({
  body: `<path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" d="${path}"/>`,
  width: 24,
  height: 24,
});
const PLUS = sign('M12 5.5V18.5M5.5 12H18.5');
const MINUS = sign('M5.5 12H18.5');

const TEXTS: readonly Aspect[] = ['from', 'to', 'subject', 'text'];
const howsOf = (what: Aspect): readonly How[] =>
  TEXTS.includes(what)
    ? ['has', 'lacks', 'is', 'not', 'starts', 'ends']
    : what === 'date'
      ? ['newer', 'older']
      : ['is', 'not'];
const YES: Readonly<Partial<Record<How, Words>>> = { is: 'yes', not: 'no' };
const DAYS = [1, 7, 14, 30, 90, 365] as const;

/** Lines that can be added after each other and taken away again. */
function Lines<Item>({
  items,
  fresh,
  draw,
  onChange,
}: {
  readonly items: readonly Item[];
  readonly fresh: Item;
  readonly draw: (item: Item, change: (next: Item) => void) => React.ReactNode;
  readonly onChange: (items: readonly Item[]) => void;
}): React.ReactElement {
  const t = useTranslation();
  return (
    <Stack gapPx={8}>
      {items.map((item, at) => (
        <Row key={at} align="center" gapPx={6}>
          {draw(item, (next) => onChange(items.with(at, next)))}
          <SignButton
            icon={MINUS}
            label={t('Remove')}
            onPress={() => {
              if (items.length > 1) onChange(items.filter((_, other) => other !== at));
            }}
          />
          <SignButton
            icon={PLUS}
            label={t('Add')}
            onPress={() => onChange(items.toSpliced(at + 1, 0, fresh))}
          />
        </Row>
      ))}
    </Stack>
  );
}

const grow = { layout: { flexGrow: 1, flexShrink: 1, width: px(0), minWidth: px(0) } } as const;

export const NEW_CONDITION: Condition = { what: 'from', how: 'has', value: '' };
/** Whether a condition says all that it has to. */
export const isWhole = ({ what, value }: Condition): boolean =>
  !(TEXTS.includes(what) || what === 'account' || what === 'category') || value.trim() !== '';

export function Conditions({
  session,
  all,
  when,
  onAll,
  onChange,
}: {
  readonly session: MailSession;
  readonly all: boolean;
  readonly when: readonly Condition[];
  readonly onAll: (all: boolean) => void;
  readonly onChange: (when: readonly Condition[]) => void;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const { accounts } = useMail(session);
  const start = (what: Aspect): Condition => ({
    what,
    how: howsOf(what)[0] ?? 'is',
    value:
      what === 'date'
        ? '7'
        : what === 'account'
          ? (accounts[0]?.id ?? '')
          : what === 'category'
            ? 'primary'
            : '',
  });
  return (
    <Stack gapPx={10}>
      <Pick<'all' | 'any'>
        label={t('Contains messages that match')}
        selection={all ? 'all' : 'any'}
        options={[
          { value: 'all', label: t('all of the following conditions') },
          { value: 'any', label: t('any of the following conditions') },
        ]}
        onSelectionChange={(next) => onAll(next === 'all')}
      />
      <Lines
        items={when}
        fresh={NEW_CONDITION}
        onChange={onChange}
        draw={(one, change) => {
          const { what, how, value } = one;
          const text = TEXTS.includes(what);
          const choice =
            what === 'account'
              ? accounts.map(({ id, name }) => ({ value: id, label: localize(name) }))
              : what === 'category'
                ? CATEGORIES.map((id) => ({ value: id, label: t(CATEGORY_NAMES[id]) }))
                : what === 'date'
                  ? DAYS.map((days) => ({
                      value: String(days),
                      label: t('{count} days', { count: days }),
                    }))
                  : null;
          return (
            <>
              <Choice<Aspect>
                label={t('Value')}
                value={what}
                options={localizeItems(
                  ASPECTS.map((id) => ({ value: id, label: ASPECT_NAMES[id] })),
                  localize,
                )}
                onChange={(next) => change(start(next))}
              />
              <Choice<How>
                label={t('Value')}
                value={how}
                options={howsOf(what).map((id) => ({
                  value: id,
                  label: t((!text && choice === null ? YES[id] : undefined) ?? HOW_NAMES[id]),
                }))}
                onChange={(next) => change({ ...one, how: next })}
              />
              {text && (
                <Input
                  style={grow}
                  aria-label={t('Value')}
                  value={value}
                  onChange={(next) => change({ ...one, value: next })}
                />
              )}
              {choice && (
                <Choice<string>
                  label={t('Value')}
                  value={value}
                  options={choice}
                  onChange={(next) => change({ ...one, value: next })}
                />
              )}
            </>
          );
        }}
      />
    </Stack>
  );
}

const DEEDS: readonly Deed[] = ['move', 'flag', 'read', 'category', 'forward', 'trash', 'stop'];
export const NEW_DEED: Action = { do: 'flag', value: 'red' };
export const isWholeDeed = (deed: Action): boolean =>
  !['move', 'forward'].includes(deed.do) || deed.value.trim() !== '';

export function Deeds({
  session,
  deeds,
  onChange,
}: {
  readonly session: MailSession;
  readonly deeds: readonly Action[];
  readonly onChange: (deeds: readonly Action[]) => void;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const { accounts, mailboxes } = useMail(session);
  const boxes = mailboxes
    .filter(({ role }) => role !== 'drafts' && role !== 'sent')
    .map(({ id, name, role, account }) => {
      const own = role ? t(ROLE_NAMES[role]) : localize(name);
      const from = accounts.find((one) => one.id === account);
      return {
        value: id,
        label: accounts.length > 1 && from ? `${own} – ${localize(from.name)}` : own,
      };
    });
  const first = (deed: Deed): string =>
    deed === 'move'
      ? (boxes[0]?.value ?? '')
      : deed === 'flag'
        ? 'red'
        : deed === 'category'
          ? 'primary'
          : '';
  return (
    <Lines
      items={deeds}
      fresh={NEW_DEED}
      onChange={onChange}
      draw={(one, change) => {
        const choice =
          one.do === 'move'
            ? boxes
            : one.do === 'flag'
              ? FLAGS.map((id) => ({ value: id, label: t(FLAG_NAMES[id]) }))
              : one.do === 'category'
                ? CATEGORIES.map((id) => ({ value: id, label: t(CATEGORY_NAMES[id]) }))
                : null;
        return (
          <>
            <Choice<Deed>
              label={t('Value')}
              value={one.do}
              options={DEEDS.map((id) => ({ value: id, label: t(DEED_NAMES[id]) }))}
              onChange={(next) => change({ do: next, value: first(next) })}
            />
            {choice && (
              <Choice<string>
                label={t('Value')}
                value={one.value}
                options={choice}
                onChange={(value) => change({ ...one, value })}
              />
            )}
            {one.do === 'forward' && (
              <Input
                style={grow}
                type="email"
                aria-label={t('Address')}
                placeholder={t('Address')}
                value={one.value}
                onChange={(value) => change({ ...one, value })}
              />
            )}
          </>
        );
      }}
    />
  );
}
