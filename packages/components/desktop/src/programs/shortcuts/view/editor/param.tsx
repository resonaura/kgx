/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import { ActionMenu, Box, KgxPopover, Pressable, Text, TextInput, type MenuEntry } from '@kgx/ui';
import { useLocalize, useTranslation } from '../../../../locale/i18n.js';
import type { Param, Source } from '../../actions/index.js';
import { valuesAt, variablesIn } from '../../library/steps.js';
import type { Ref, Step, Words } from '../../library/types.js';
import { refName, valueText } from '../../names.js';
import type { ShortcutsSession } from '../../session.js';
import { WordsField } from './words.js';

export interface EditorPlace {
  readonly session: ShortcutsSession;
  readonly step: Step;
  readonly at: number;
}

const EVERYWHERE: readonly Ref[] = [{ of: 'input' }, { of: 'clipboard' }, { of: 'date' }];

/** The things of a list that the system or the program itself has. */
export function choicesOf(
  session: ShortcutsSession,
  source: Source,
): readonly { readonly id: string; readonly name: string }[] {
  const { host } = session;
  switch (source) {
    case 'apps':
      return host.apps();
    case 'networks':
      return host.networks();
    case 'devices':
      return host.devices();
    case 'sounds':
      return host.sounds();
    case 'scenes':
      return session.view.state().scenes;
    case 'things':
      return session.view.state().things;
    case 'shortcuts':
      return session.library.shortcuts.filter(({ id }) => id !== session.view.state().open);
    case 'variables':
      return variablesIn(session.steps).map((name) => ({ id: name, name }));
    default:
      return [];
  }
}
export const nameIn = (session: ShortcutsSession, source: string, id: string): string => {
  const sources = [
    'apps',
    'networks',
    'devices',
    'sounds',
    'scenes',
    'things',
    'shortcuts',
    'variables',
  ] as const;
  const known = sources.find((one) => one === source);
  return (known && choicesOf(session, known).find((one) => one.id === id)?.name) ?? id;
};

function setValue({ session, step }: EditorPlace, id: string, words: Words): void {
  session.edit((steps) =>
    steps.map((one) =>
      one.id === step.id ? { ...one, values: { ...one.values, [id]: words } } : one,
    ),
  );
}

function Pill({
  label,
  name,
  filled,
  bound,
  action,
}: {
  readonly label: string;
  readonly name: string;
  readonly filled: boolean;
  readonly bound: boolean;
  readonly action: () => void;
}): React.ReactElement {
  return (
    <Pressable
      ariaLabel={`${label}: ${name}`}
      onActivate={action}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          height: px(23),
          maxWidth: px(260),
          padding: insets(0, 8),
        },
        corners: corners(7, 'superellipse', 1.4),
        material: new SolidMaterial(
          bound ? colorToken('accent', 0.16) : colorToken('textPrimary', 0.07),
        ),
        states: { hover: { material: new SolidMaterial(colorToken('accent', 0.24)) } },
      }}
    >
      <Text
        size={13}
        weight={filled ? 600 : 500}
        style={{
          typography: {
            truncate: true,
            color: filled ? colorToken('accent') : colorToken('textMuted'),
          },
        }}
      >
        {name}
      </Text>
    </Pressable>
  );
}

/** A parameter in the sentence of its step. A press shows what it can be. */
export function ParamPill({
  param,
  ...place
}: EditorPlace & { readonly param: Param }): React.ReactElement {
  const { session, step, at } = place;
  const t = useTranslation();
  const localize = useLocalize();
  const [open, setOpen] = React.useState(false);
  const { steps } = session;
  const words = step.values[param.id];
  const named = { name: (source: string, id: string) => localize(nameIn(session, source, id)) };
  const text = valueText(step.action, param.id, words, steps, t, named).replaceAll('\n', ' ');
  const refs = [...valuesAt(steps, at), ...EVERYWHERE];
  const bound = words?.some((word) => typeof word !== 'string') === true;
  const pill = (
    <Pill
      label={t(param.name)}
      name={text || t(param.name)}
      filled={text !== ''}
      bound={bound}
      action={() => setOpen(!open)}
    />
  );
  if (param.kind === 'choice' || (param.kind === 'from' && param.source)) {
    const all =
      param.choices?.map(([id, name]) => ({ id, name: localize(name) })) ??
      choicesOf(session, param.source ?? 'apps');
    const [chosen] = words ?? (param.initial === undefined ? [] : [param.initial]);
    const items: readonly MenuEntry[] = [
      ...(all.length === 0 ? [{ type: 'label', label: t('Nothing to choose here') } as const] : []),
      ...all.map(({ id, name }): MenuEntry => ({
        label: localize(name),
        checked: chosen === id,
        onSelect: () => setValue(place, param.id, [id]),
      })),
      ...(param.kind === 'from'
        ? [
            'separator' as const,
            ...refs.map((ref): MenuEntry => ({
              label: refName(ref, steps, t),
              onSelect: () => setValue(place, param.id, [ref]),
            })),
          ]
        : []),
    ];
    return (
      <ActionMenu
        open={open}
        onOpenChange={setOpen}
        items={items}
        aria-label={t(param.name)}
        trigger={pill}
      />
    );
  }
  const [only] = words ?? [];
  return (
    <KgxPopover
      viewportLayer
      open={open}
      onOpenChange={setOpen}
      placement="bottom"
      align="start"
      trigger={pill}
    >
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'column',
            gap: px(8),
            width: px(320),
            padding: insets(10),
          },
        }}
      >
        <Text size={11} weight={600} tone="muted">
          {t(param.name)}
        </Text>
        <WordsField
          autoFocus
          label={t(param.name)}
          words={words ?? (param.initial === undefined ? [] : [param.initial])}
          steps={steps}
          refs={refs}
          lines={param.kind === 'lines'}
          number={param.kind === 'number'}
          onChange={(next) => setValue(place, param.id, next)}
          onSubmit={() => setOpen(false)}
        />
        {words?.length === 1 && typeof only === 'object' && (
          <Box
            style={{
              layout: { display: 'flex', direction: 'row', alignItems: 'center', gap: px(8) },
            }}
          >
            <Text size={12} tone="muted">
              {t('Get Value for Key')}
            </Text>
            <TextInput
              ariaLabel={t('Key')}
              placeholder={t('Whole value')}
              value={only.key ?? ''}
              onChange={(key) => {
                const { key: _key, ...ref } = only;
                setValue(place, param.id, [key.trim() === '' ? ref : { ...ref, key: key.trim() }]);
              }}
              style={{
                layout: { flexGrow: 1, width: px(0), height: px(26), padding: insets(0, 8) },
                corners: corners(7),
                material: new SolidMaterial(colorToken('controlFill')),
                typography: { size: 12 },
              }}
            />
          </Box>
        )}
      </Box>
    </KgxPopover>
  );
}

/** A parameter below the sentence, with its field at once. */
export function ParamField({
  param,
  ...place
}: EditorPlace & { readonly param: Param }): React.ReactElement {
  const t = useTranslation();
  const { session, step, at } = place;
  const inside = param.kind === 'choice' || param.kind === 'from';
  const { steps } = session;
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: inside ? 'row' : 'column',
          alignItems: inside ? 'center' : 'stretch',
          gap: px(inside ? 8 : 4),
        },
      }}
    >
      <Text size={11.5} weight={500} tone="muted">
        {t(param.name)}
      </Text>
      {inside ? (
        <ParamPill {...place} param={param} />
      ) : (
        <WordsField
          label={t(param.name)}
          words={step.values[param.id] ?? (param.initial === undefined ? [] : [param.initial])}
          steps={steps}
          refs={param.kind === 'code' ? [] : valuesAt(steps, at)}
          lines={param.kind === 'lines' || param.kind === 'code'}
          code={param.kind === 'code'}
          number={param.kind === 'number'}
          onChange={(next) => setValue(place, param.id, next)}
        />
      )}
    </Box>
  );
}
