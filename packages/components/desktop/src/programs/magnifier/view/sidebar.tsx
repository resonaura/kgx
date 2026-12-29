/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import {
  Box,
  ContextMenu,
  Image,
  KgxIcon,
  Pressable,
  ScrollView,
  Text,
  useUiLanguage,
} from '@kgx/ui';
import { localizeMenu, useLocalize, useTranslation } from '../../../locale/i18n.js';
import { Item } from '../../photos/view/sidebar.js';
import { column } from '../../tools.js';
import { shotMenu } from '../menus.js';
import type { Shot } from '../model/keep.js';
import { sourceIcon, sourceName } from '../names.js';
import type { MagnifierSession } from '../session.js';
import { useKept, useOptics, useView } from './hooks.js';

function Head({ children }: { readonly children: string }): React.ReactElement {
  return (
    <Box style={{ layout: { padding: insets(12, 10, 4, 10), flexShrink: 0 } }}>
      <Text size={11} weight={600} tone="muted">
        {children}
      </Text>
    </Box>
  );
}

function Taken({
  session,
  shot,
  on,
  beside,
}: {
  readonly session: MagnifierSession;
  readonly shot: Shot;
  readonly on: boolean;
  readonly beside: boolean;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const { locale } = useUiLanguage();
  const when = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
    shot.made,
  );
  return (
    <ContextMenu items={localizeMenu(shotMenu(session, shot), localize)}>
      <Pressable
        ariaLabel={t('Snapshot from {when}', { when })}
        ariaSelected={on}
        onActivate={() => session.open(shot)}
        style={{
          layout: {
            ...column.layout,
            gap: px(5),
            width: pct(100),
            padding: insets(6),
            flexShrink: 0,
          },
          corners: corners(12, 'superellipse', 1.4),
          material: new SolidMaterial(on ? colorToken('selectionHighlight') : transparentColor),
          states: on
            ? {}
            : { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.06)) } },
        }}
      >
        <Box
          style={{
            layout: { position: 'relative', width: pct(100), height: px(112), overflow: 'hidden' },
            corners: corners(8, 'superellipse', 1.4),
            border: {
              width: beside ? 2 : 1,
              color: colorToken(beside ? 'accent' : 'borderSubtle'),
            },
          }}
        >
          <Image
            src={shot.small}
            alt=""
            objectFit="cover"
            style={{ layout: { width: pct(100), height: pct(100) } }}
          />
        </Box>
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              justifyContent: 'between',
              gap: px(6),
              width: pct(100),
              padding: insets(0, 2),
            },
          }}
        >
          <Text
            size={11}
            tone="secondary"
            style={{ layout: { flexGrow: 1, minWidth: px(0) }, typography: { truncate: true } }}
          >
            {when}
          </Text>
          {beside && <KgxIcon icon="copy" size={12} color={colorToken('accent')} />}
        </Box>
      </Pressable>
    </ContextMenu>
  );
}

/** What it can look through, and what was taken with it. */
export function MagnifierSidebar({
  session,
}: {
  readonly session: MagnifierSession;
}): React.ReactElement {
  const t = useTranslation();
  const { sources, open } = useOptics(session);
  const { shots } = useKept(session);
  const { shot, beside } = useView(session);
  return (
    <ScrollView style={{ layout: { height: pct(100), width: pct(100) } }}>
      <Box style={{ layout: { ...column.layout, padding: insets(0, 8, 12, 8), width: pct(100) } }}>
        <Head>{t('Look Through')}</Head>
        {sources.map((one) => (
          <Item
            key={one.id}
            label={sourceName(one, t)}
            icon={sourceIcon(one)}
            on={shot === null && one.id === open}
            onPress={() => session.choose(one.id)}
          />
        ))}
        <Head>{t('Snapshots')}</Head>
        {shots.length === 0 ? (
          <Box style={{ layout: { padding: insets(4, 10) } }}>
            <Text size={12} tone="muted">
              {t('Pictures that you take are shown here. They are kept in Pictures.')}
            </Text>
          </Box>
        ) : (
          shots.map((one) => (
            <Taken
              key={one.path}
              session={session}
              shot={one}
              on={one.path === shot}
              beside={one.path === beside}
            />
          ))
        )}
      </Box>
    </ScrollView>
  );
}
