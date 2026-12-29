/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, Pressable, ScrollView, SearchField, SegmentedControl, Text } from '@kgx/ui';
import { useLocalize, useTranslation } from '../../../../locale/i18n.js';
import { ACTIONS, CATEGORIES, CATEGORY_NAMES, type Action } from '../../actions/index.js';
import { nameIn } from './param.js';
import type { ShortcutsSession } from '../../session.js';
import { Face, useLook } from '../parts.js';
import { Pulled } from '../pull.js';

/** What a pulled action is called among other things that are pulled. */
export const PULLED_ACTION = 'action:';

function Offer({
  session,
  action,
}: {
  readonly session: ShortcutsSession;
  readonly action: Action;
}): React.ReactElement {
  const t = useTranslation();
  const name = t(action.name);
  return (
    <Pulled id={`${PULLED_ACTION}${action.id}`} whole>
      <Pressable
        ariaLabel={`${t('Add')}: ${name}`}
        title={t(action.about)}
        onActivate={() => session.insert(action.id)}
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(9),
            width: pct(100),
            height: px(32),
            padding: insets(0, 7),
          },
          corners: corners(9, 'superellipse', 1.4),
          material: new SolidMaterial(transparentColor),
          states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.07)) } },
        }}
      >
        <Face glyph={action.glyph} hue={action.hue} size={22} />
        <Text
          size={13}
          style={{
            layout: { flexGrow: 1, width: px(0) },
            typography: { truncate: true, align: 'left' },
          }}
        >
          {name}
        </Text>
      </Pressable>
    </Pulled>
  );
}

/** Everything that a shortcut can do, to press or to pull onto the canvas. */
export function ActionLibrary({
  session,
}: {
  readonly session: ShortcutsSession;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const { find } = useLook(session);
  const [by, setBy] = React.useState<'categories' | 'apps'>('categories');
  const wanted = find.trim().toLocaleLowerCase();
  const found =
    wanted === ''
      ? null
      : ACTIONS.filter(({ name, about }) =>
          `${t(name)} ${name} ${t(about)}`.toLocaleLowerCase().includes(wanted),
        );
  const nameOf = (app: string): string =>
    app === 'haus' ? 'Haus' : localize(nameIn(session, 'apps', app));
  const groups: readonly {
    readonly id: string;
    readonly name: string;
    readonly actions: readonly Action[];
  }[] =
    found !== null
      ? [{ id: 'found', name: t('Results'), actions: found }]
      : by === 'categories'
        ? CATEGORIES.map((id) => ({
            id,
            name: t(CATEGORY_NAMES[id]),
            actions: ACTIONS.filter(({ category }) => category === id),
          }))
        : [...new Set(ACTIONS.flatMap(({ app }) => app ?? []))].map((id) => ({
            id,
            name: nameOf(id),
            actions: ACTIONS.filter(({ app }) => app === id),
          }));
  return (
    <Box
      style={{
        layout: { display: 'flex', direction: 'column', gap: px(8), flexGrow: 1, minHeight: px(0) },
      }}
    >
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'column',
            gap: px(8),
            padding: insets(0, 10),
            flexShrink: 0,
          },
        }}
      >
        <SearchField
          aria-label={t('Search Actions')}
          placeholder={t('Search Actions')}
          value={find}
          onChange={(next) => session.set({ find: next })}
        />
        {found === null && (
          <SegmentedControl<'categories' | 'apps'>
            aria-label={t('Actions by')}
            size="sm"
            value={by}
            items={[
              { value: 'categories', label: t('Categories') },
              { value: 'apps', label: t('Apps') },
            ]}
            onChange={setBy}
          />
        )}
      </Box>
      <ScrollView
        style={{ layout: { flexGrow: 1, minHeight: px(0), padding: insets(0, 8, 14, 8) } }}
      >
        {groups.map(({ id, name, actions }) => (
          <React.Fragment key={id}>
            <Text
              size={11}
              weight={600}
              tone="muted"
              role="heading"
              style={{ layout: { padding: insets(10, 7, 4, 7) } }}
            >
              {name}
            </Text>
            {actions.map((action) => (
              <Offer key={action.id} session={session} action={action} />
            ))}
          </React.Fragment>
        ))}
        {found?.length === 0 && (
          <Text size={12} tone="muted" style={{ layout: { padding: insets(6, 7) } }}>
            {t('No action has such a name.')}
          </Text>
        )}
      </ScrollView>
    </Box>
  );
}
