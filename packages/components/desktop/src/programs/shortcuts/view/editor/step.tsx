/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { ActionMenu, Box, Button, Input, KgxIcon, Pressable, Text, type MenuEntry } from '@kgx/ui';
import {
  localizeMenu,
  useLocalize,
  useTranslation,
  type Message,
} from '../../../../locale/i18n.js';
import { phraseWords } from '../../../../locale/phrase.js';
import { Tool } from '../../../tools.js';
import { actionOf, type Action } from '../../actions/index.js';
import {
  copied,
  doubled,
  moved,
  spanOf,
  withCase,
  withElse,
  without,
  type Steps,
} from '../../library/steps.js';
import type { Step } from '../../library/types.js';
import { lineParts } from '../../names.js';
import type { Going, ShortcutsSession } from '../../session.js';
import { SIGNS } from '../../../stocks/icons.js';
import { Card, Face } from '../parts.js';
import { ParamField, ParamPill, type EditorPlace } from './param.js';

const ENDS: Readonly<Record<NonNullable<Action['block']>, Message>> = {
  if: 'End If',
  repeat: 'End Repeat',
  each: 'End Repeat',
  menu: 'End Menu',
};

function stepMenu(session: ShortcutsSession, step: Step, steps: Steps): readonly MenuEntry[] {
  const { id, block } = step;
  const action = actionOf(step.action);
  const span = spanOf(steps, id);
  const parts = steps.filter((one) => one.block === block);
  const extra: readonly MenuEntry[] =
    block === undefined
      ? []
      : action?.block === 'menu'
        ? [
            {
              label: 'Add Menu Item',
              onSelect: () => session.edit((all) => withCase(all, block, session.t('New Item'))),
            },
          ]
        : action?.block === 'if' && !parts.some(({ part }) => part === 'else')
          ? [
              {
                label: 'Add Otherwise',
                onSelect: () => session.edit((all) => withElse(all, block)),
              },
            ]
          : [];
  return [
    ...extra,
    { label: 'Duplicate', onSelect: () => session.edit((all) => doubled(all, id)) },
    {
      label: 'Move Up',
      disabled: !span || span.from === 0,
      onSelect: () => span && session.edit((all) => moved(all, id, span.from - 1)),
    },
    {
      label: 'Move Down',
      disabled: !span || span.to >= steps.length,
      onSelect: () => span && session.edit((all) => moved(all, id, span.to + 1)),
    },
    'separator',
    {
      label: 'Make Shortcut of This',
      disabled: !span,
      onSelect: () => {
        const some = span ? copied(steps.slice(span.from, span.to)) : [];
        session.create();
        session.edit(() => some);
      },
    },
    { label: 'Delete', destructive: true, onSelect: () => session.edit((all) => without(all, id)) },
  ];
}

/** The words of a step, with its parameters among them. */
function Sentence({
  action,
  ...place
}: EditorPlace & { readonly action: Action }): React.ReactElement {
  const t = useTranslation();
  const hidden = hiddenIn(action, place.step);
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          wrap: 'wrap',
          alignItems: 'center',
          gap: px(5),
          flexGrow: 1,
          width: px(0),
        },
      }}
    >
      {lineParts(t(action.line)).map((part, at) => {
        if (typeof part === 'string') {
          const text = part.trim();
          return text === '' ? null : (
            <Text key={at} size={13} weight={500}>
              {text}
            </Text>
          );
        }
        const param = action.params.find(({ id }) => id === part.param);
        return param && !hidden.has(param.id) ? (
          <ParamPill key={at} {...place} param={param} />
        ) : null;
      })}
    </Box>
  );
}

/** Parameters that have no sense beside what the others are. */
function hiddenIn(action: Action, step: Step): ReadonlySet<string> {
  return new Set(
    action.params.flatMap(({ id, unless }) => {
      if (!unless) return [];
      const other = action.params.find((one) => one.id === unless.param);
      const [word = other?.initial] = step.values[unless.param] ?? [];
      return typeof word === 'string' && unless.is.includes(word) ? [id] : [];
    }),
  );
}

export interface StepCardProps extends EditorPlace {
  readonly steps: Steps;
  readonly going: Going | undefined;
}

/** A step on the canvas. */
export function StepCard({ steps, going, ...place }: StepCardProps): React.ReactElement {
  const { session, step } = place;
  const t = useTranslation();
  const localize = useLocalize();
  const [menu, setMenu] = React.useState(false);
  const [more, setMore] = React.useState(false);
  const action = actionOf(step.action);
  const here = going?.step === step.id;
  const failed = here && going.state === 'failed';
  const runs = here && going.state === 'running';
  if (!action)
    return (
      <Card marked="hueRed">
        <Text size={13}>
          {t('This version does not know the action “{name}”.', { name: step.action })}
        </Text>
        <Button size="sm" onClick={() => session.edit((all) => without(all, step.id))}>
          {t('Delete')}
        </Button>
      </Card>
    );
  const remove = (
    <Tool
      label={`${t('Delete')}: ${t(action.name)}`}
      icon="x"
      action={() => session.edit((all) => without(all, step.id))}
    />
  );
  if (step.part !== undefined) {
    const title = step.values.title?.[0];
    return (
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(9),
            width: pct(100),
            minHeight: px(36),
            padding: insets(2, 8, 2, 12),
          },
          corners: corners(12, 'superellipse', 1.4),
          material: new SolidMaterial(colorToken('textPrimary', 0.045)),
        }}
      >
        <Face glyph={action.glyph} hue={action.hue} size={20} />
        {step.part === 'case' ? (
          <Input
            size="sm"
            fullWidth
            aria-label={t('Menu Item')}
            value={typeof title === 'string' ? title : ''}
            onChange={(next) =>
              session.edit((all) =>
                all.map((one) =>
                  one.id === step.id ? { ...one, values: { ...one.values, title: [next] } } : one,
                ),
              )
            }
          />
        ) : (
          <Text size={13} weight={600} tone="muted" style={{ layout: { flexGrow: 1 } }}>
            {t(step.part === 'else' ? 'Otherwise' : ENDS[action.block ?? 'if'])}
          </Text>
        )}
        {step.part !== 'end' && remove}
      </Box>
    );
  }
  const inLine = new Set(
    lineParts(action.line).flatMap((part) => (typeof part === 'string' ? [] : [part.param])),
  );
  const hidden = hiddenIn(action, step);
  const below = action.params.filter(({ id }) => !inLine.has(id) && !hidden.has(id));
  const large = below.filter(
    ({ kind }) => kind === 'code' || (kind === 'lines' && inLine.size === 0),
  );
  const small = below.filter((param) => !large.includes(param));
  return (
    <Card {...(failed ? { marked: 'hueRed' as const } : runs ? { marked: 'accent' as const } : {})}>
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(10),
            width: pct(100),
          },
        }}
      >
        <Face glyph={action.glyph} hue={action.hue} size={24} />
        <Sentence {...place} action={action} />
        {small.length > 0 && (
          <Tool
            label={t(more ? 'Show Less' : 'Show More')}
            on={more}
            icon={more ? SIGNS.up : SIGNS.down}
            action={() => setMore(!more)}
          />
        )}
        <ActionMenu
          open={menu}
          onOpenChange={setMenu}
          aria-label={`${t('More')}: ${t(action.name)}`}
          items={localizeMenu(stepMenu(session, step, steps), localize)}
          trigger={
            <Tool
              label={`${t('More')}: ${t(action.name)}`}
              icon={SIGNS.options}
              on={menu}
              action={() => setMenu(!menu)}
            />
          }
        />
        {remove}
      </Box>
      {large.map((param) => (
        <ParamField key={param.id} {...place} param={param} />
      ))}
      {more && small.map((param) => <ParamField key={param.id} {...place} param={param} />)}
      {failed && going.problem !== undefined && (
        <Box
          style={{
            layout: { display: 'flex', direction: 'row', gap: px(6), alignItems: 'center' },
          }}
          role="alert"
        >
          <KgxIcon name="warning" size={14} color={colorToken('hueRed')} />
          <Text size={12} weight={500} style={{ typography: { color: colorToken('hueRed') } }}>
            {phraseWords(going.problem, t)}
          </Text>
        </Box>
      )}
      {failed &&
        step.action !== '' &&
        (action.id === 'javascript' || action.id === 'command') &&
        !session.library.scripts && (
          <Pressable
            ariaLabel={t('Settings…')}
            onActivate={() => session.set({ dialog: { kind: 'settings' } })}
          >
            <Text size={12} weight={600} style={{ typography: { color: colorToken('accent') } }}>
              {t('Settings…')}
            </Text>
          </Pressable>
        )}
    </Card>
  );
}
