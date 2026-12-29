/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, px, SolidMaterial, transparentColor } from '@kgx/ir';
import {
  AlertDialog,
  Button,
  EmojiButton,
  Input,
  KgxIcon,
  Picker,
  Pressable,
  Row,
  Stack,
  Text,
  Toggle,
} from '@kgx/ui';
import { localizeItems, useLocalize, useTranslation, type Message } from '../../../locale/i18n.js';
import { phraseWords } from '../../../locale/phrase.js';
import { Ask } from '../../ask.js';
import { Words } from '../../media/fields.js';
import { LIST_SIGNS, SIGNS } from '../icons.js';
import { listOf } from '../library/change.js';
import {
  COLORS,
  NEW_LIST,
  NO_RULES,
  PRIORITIES,
  type DateRule,
  type SmartRules,
} from '../library/types.js';
import { PRIORITY_NAMES } from '../menus.js';
import type { RemindersSession } from '../session.js';
import { ListSign, sectionName, useLook, useReminders } from './parts.js';

const DATE_NAMES: readonly { readonly value: DateRule; readonly label: Message }[] = [
  { value: 'any', label: 'Any' },
  { value: 'today', label: 'Today' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'week', label: 'Next 7 Days' },
  { value: 'none', label: 'No Date' },
];
const MATCHES: readonly { readonly value: 'all' | 'any'; readonly label: Message }[] = [
  { value: 'all', label: 'All filters' },
  { value: 'any', label: 'Any filter' },
];

function RulesFields({
  session,
  rules,
  onChange,
}: {
  readonly session: RemindersSession;
  readonly rules: SmartRules;
  readonly onChange: (rules: SmartRules) => void;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const { lists } = useReminders(session);
  const own = lists.filter((list) => !list.rules);
  return (
    <Stack gapPx={10}>
      <Picker
        label={t('Matching')}
        selection={rules.all ? 'all' : 'any'}
        options={localizeItems(MATCHES, localize)}
        onSelectionChange={(value) => onChange({ ...rules, all: value === 'all' })}
      />
      <Words
        words={rules.tags}
        label={t('Add Tag…')}
        onChange={(tags) => onChange({ ...rules, tags: tags.map((tag) => tag.replace(/^#/, '')) })}
      />
      <Picker
        label={t('Date')}
        selection={rules.date}
        options={localizeItems(DATE_NAMES, localize)}
        onSelectionChange={(date) => onChange({ ...rules, date })}
      />
      <Picker
        label={t('Priority')}
        selection={String(rules.priorities[0] ?? 'any')}
        options={[
          { value: 'any', label: t('Any') },
          ...localizeItems(
            PRIORITIES.map((one) => ({ value: String(one), label: PRIORITY_NAMES[one] })),
            localize,
          ),
        ]}
        onSelectionChange={(value) =>
          onChange({ ...rules, priorities: PRIORITIES.filter((one) => String(one) === value) })
        }
      />
      <Picker
        label={t('List')}
        selection={rules.lists[0] ?? 'any'}
        options={[
          { value: 'any', label: t('Any List') },
          ...own.map(({ id, name }) => ({ value: id, label: localize(name) })),
        ]}
        onSelectionChange={(value) => onChange({ ...rules, lists: value === 'any' ? [] : [value] })}
      />
      <Toggle
        label={t('Flagged')}
        isOn={rules.flagged}
        onIsOnChange={(flagged) => onChange({ ...rules, flagged })}
      />
    </Stack>
  );
}

function ListEditor({
  session,
  id,
  smart,
  within,
  onClose,
}: {
  readonly session: RemindersSession;
  readonly id: string | null;
  readonly smart: boolean;
  readonly within: number;
  readonly onClose: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const list = id === null ? undefined : listOf(session.library, id);
  const [name, setName] = React.useState(list ? localize(list.name) : '');
  const [color, setColor] = React.useState(list?.color ?? NEW_LIST.color);
  const [icon, setIcon] = React.useState(list?.icon ?? (smart ? 'smart' : NEW_LIST.icon));
  const [groceries, setGroceries] = React.useState(list?.groceries ?? false);
  const [rules, setRules] = React.useState<SmartRules>(list?.rules ?? NO_RULES);
  const done = (): void => {
    if (name.trim() === '') return;
    // A name that was not touched stays one that every language says its own way.
    const kept = list && localize(list.name) === name.trim() ? list.name : name.trim();
    session.writeList(id, { name: kept, color, icon, groceries, ...(smart ? { rules } : {}) });
  };
  const signs = [
    ...(smart ? [['smart', SIGNS.smart] as const] : []),
    ...Object.entries(LIST_SIGNS),
  ];
  const title: Message = list ? 'List Info' : smart ? 'New Smart List' : 'New List';
  return (
    <Ask
      title={t(title)}
      confirm={list ? 'Save' : 'Create'}
      disabled={name.trim() === ''}
      within={within}
      width={400}
      onConfirm={done}
      onClose={onClose}
    >
      <Row gapPx={12} align="center">
        <ListSign list={{ color, icon, ...(smart ? { rules } : {}) }} size={40} />
        <Input
          autoFocus
          fullWidth
          aria-label={t('List Name')}
          placeholder={t('List Name')}
          value={name}
          onChange={setName}
          onSubmit={done}
        />
      </Row>
      <Row wrap gapPx={9} role="radiogroup" ariaLabel={t('Colour')}>
        {COLORS.map((one) => (
          <Pressable
            key={one}
            role="radio"
            ariaChecked={one === color}
            ariaLabel={localize(one.replace('hue', ''))}
            onActivate={() => setColor(one)}
            style={{
              layout: { width: px(26), height: px(26) },
              corners: corners(99, 'round'),
              material: new SolidMaterial(colorToken(one)),
              border: {
                width: 3,
                style: 'solid',
                color: one === color ? colorToken('textPrimary', 0.45) : transparentColor,
              },
            }}
          />
        ))}
      </Row>
      <Row wrap gapPx={7} align="center" role="radiogroup" ariaLabel={t('List badge')}>
        {signs.map(([one, source]) => (
          <Pressable
            key={one}
            role="radio"
            ariaChecked={one === icon}
            ariaLabel={one}
            onActivate={() => setIcon(one)}
            style={{
              layout: {
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: px(30),
                height: px(30),
              },
              corners: corners(99, 'round'),
              material: new SolidMaterial(colorToken('textPrimary', one === icon ? 0.2 : 0.07)),
            }}
          >
            <KgxIcon icon={source} size={17} />
          </Pressable>
        ))}
        <EmojiButton
          label={t('Emoji')}
          value={LIST_SIGNS[icon] || icon === 'smart' ? '🙂' : icon}
          onSelect={setIcon}
        />
      </Row>
      {smart ? (
        <RulesFields session={session} rules={rules} onChange={setRules} />
      ) : (
        <Toggle
          label={t('Groceries')}
          description={t('What is written here finds its section of the shop by itself.')}
          isOn={groceries}
          onIsOnChange={setGroceries}
        />
      )}
    </Ask>
  );
}

function NameAsk({
  title,
  label,
  first,
  onDone,
  onClose,
}: {
  readonly title: string;
  readonly label: string;
  readonly first: string;
  readonly onDone: (name: string) => void;
  readonly onClose: () => void;
}): React.ReactElement {
  const [name, setName] = React.useState(first);
  const done = (): void => {
    if (name.trim() !== '') onDone(name.trim());
  };
  return (
    <Ask
      title={title}
      confirm={first === '' ? 'Create' : 'Save'}
      disabled={name.trim() === ''}
      onConfirm={done}
      onClose={onClose}
    >
      <Input
        autoFocus
        fullWidth
        aria-label={label}
        placeholder={label}
        value={name}
        onChange={setName}
        onSubmit={done}
      />
    </Ask>
  );
}

/** What the program asks at the moment. */
export function RemindersDialogs({
  session,
  height,
}: {
  readonly session: RemindersSession;
  readonly height: number;
}): React.ReactElement | null {
  const t = useTranslation();
  const localize = useLocalize();
  const { dialog, notice } = useLook(session);
  const { lists, groups } = useReminders(session);
  const close = (): void => session.set({ dialog: null });
  switch (dialog?.kind) {
    case 'list':
      return (
        <ListEditor
          session={session}
          id={dialog.list}
          smart={dialog.smart}
          within={height}
          onClose={close}
        />
      );
    case 'group':
      return (
        <NameAsk
          title={dialog.group === null ? t('New Group') : t('Rename Group')}
          label={t('Group Name')}
          first={groups.find(({ id }) => id === dialog.group)?.name ?? ''}
          onDone={(name) => session.writeGroup(dialog.group, name)}
          onClose={close}
        />
      );
    case 'section': {
      const section = lists
        .find(({ id }) => id === dialog.list)
        ?.sections.find(({ id }) => id === dialog.section);
      return (
        <NameAsk
          title={section ? t('Rename Section') : t('New Section')}
          label={t('Section Name')}
          first={section ? sectionName(section, t) : ''}
          onDone={(name) => session.writeSection(dialog.list, dialog.section, name)}
          onClose={close}
        />
      );
    }
    case 'remove-list': {
      const list = lists.find(({ id }) => id === dialog.list);
      return (
        <Ask
          destructive
          title={t('Delete “{name}”?', { name: localize(list?.name ?? '') })}
          {...(list?.rules
            ? {}
            : { description: t('This will delete all reminders in this list.') })}
          confirm="Delete"
          onConfirm={() => session.removeList(dialog.list)}
          onClose={close}
        />
      );
    }
    case 'remove':
      return (
        <Ask
          destructive
          title={t('Delete Reminder and Subtasks?')}
          confirm="Delete"
          onConfirm={() => session.erase(dialog.ids)}
          onClose={close}
        />
      );
    default:
  }
  if (notice === null) return null;
  const dismiss = (): void => session.set({ notice: null });
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) dismiss();
      }}
      title={t('Reminders')}
      actions={
        <Row justify="end">
          <Button variant="primary" onClick={dismiss}>
            {t('OK')}
          </Button>
        </Row>
      }
    >
      <Text size={13}>{phraseWords(notice, t)}</Text>
    </AlertDialog>
  );
}
