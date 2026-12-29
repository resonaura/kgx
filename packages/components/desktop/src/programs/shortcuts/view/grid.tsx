/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Button, ContextMenu, KgxIcon, Pressable, ScrollView, Text } from '@kgx/ui';
import { localizeMenu, useLocalize, useTranslation } from '../../../locale/i18n.js';
import { GLYPHS } from '../glyphs.js';
import type { Shortcut } from '../library/types.js';
import { shortcutMenu } from '../menus.js';
import { countName } from '../names.js';
import type { ShortcutsSession } from '../session.js';
import { Empty, gradientOf, OnHue, Ring, useLibrary, useLook } from './parts.js';

const GAP = 14;
const EDGE = 20;
const LEAST = 158;
const HEIGHT = 112;

/** How wide a tile is where so much room is there. */
export function tileWidth(width: number): number {
  const room = width - EDGE * 2;
  const many = Math.max(1, Math.floor((room + GAP) / (LEAST + GAP)));
  return Math.floor((room - GAP * (many - 1)) / many);
}

/** Starts what the tile is of, or stops it; while it runs the ring goes round. */
function Play({
  session,
  shortcut,
  near,
}: {
  readonly session: ShortcutsSession;
  readonly shortcut: Shortcut;
  readonly near: boolean;
}): React.ReactElement {
  const t = useTranslation();
  const going = useLook(session).going.get(shortcut.id);
  const runs = going?.state === 'running';
  const label = `${t(runs ? 'Stop' : 'Run')}: ${shortcut.name}`;
  return (
    <Pressable
      ariaLabel={label}
      title={label}
      onActivate={() => session.toggle(shortcut.id)}
      style={{
        layout: {
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: px(30),
          height: px(30),
          flexShrink: 0,
        },
        corners: corners(15, 'round'),
        material: new SolidMaterial(colorToken('textPrimary', near || runs ? 0.2 : 0)),
        opacity: near || runs || going?.state === 'failed' ? 1 : 0.75,
        states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.32)) } },
      }}
    >
      {runs && (
        <Box
          style={{
            layout: { position: 'absolute', inset: { left: px(0), top: px(0) } },
            pointerEvents: 'none',
          }}
        >
          <Ring share={going.share} />
        </Box>
      )}
      <KgxIcon
        icon={GLYPHS[runs ? 'stop' : going?.state === 'failed' ? 'alert' : 'play']}
        size={runs ? 13 : 16}
        color={colorToken('textPrimary')}
      />
    </Pressable>
  );
}

function Tile({
  session,
  shortcut,
  width,
  chosen,
}: {
  readonly session: ShortcutsSession;
  readonly shortcut: Shortcut;
  readonly width: number;
  readonly chosen: boolean;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const [near, setNear] = React.useState(false);
  const { id, name, hue, glyph, steps } = shortcut;
  return (
    <ContextMenu
      aria-label={name}
      items={localizeMenu(shortcutMenu(session, shortcut), localize)}
      style={{ layout: { width: px(width) } }}
    >
      <Box
        dataKind="shortcut-tile"
        onPointerEnter={() => setNear(true)}
        onPointerLeave={() => setNear(false)}
        style={{
          layout: { position: 'relative', width: px(width), height: px(HEIGHT) },
          corners: corners(20, 'superellipse', 1.5),
          material: gradientOf(hue),
          border: {
            width: 2,
            style: 'solid',
            color: chosen ? colorToken('accent') : colorToken('textPrimary', 0.05),
          },
        }}
      >
        <OnHue hue={hue}>
          <Pressable
            ariaLabel={`${name}, ${countName(steps.length, t)}`}
            ariaSelected={chosen}
            onActivate={() => (chosen ? session.open(id) : session.set({ chosen: id }))}
            style={{
              layout: {
                position: 'absolute',
                inset: insets(0),
                display: 'flex',
                direction: 'column',
                justifyContent: 'between',
                alignItems: 'start',
                padding: insets(12, 13),
              },
              corners: corners(20, 'superellipse', 1.5),
            }}
          >
            <KgxIcon icon={GLYPHS[glyph]} size={26} color={colorToken('textPrimary')} />
            <Box
              style={{
                layout: { display: 'flex', direction: 'column', gap: px(1), width: pct(100) },
              }}
            >
              <Text
                size={13.5}
                weight={600}
                style={{
                  layout: { width: pct(100) },
                  typography: { align: 'left', maxLines: 2, color: colorToken('textPrimary') },
                }}
              >
                {name}
              </Text>
              <Text
                size={11}
                weight={500}
                style={{ typography: { align: 'left', color: colorToken('textPrimary', 0.75) } }}
              >
                {countName(steps.length, t)}
              </Text>
            </Box>
          </Pressable>
          <Box style={{ layout: { position: 'absolute', inset: { right: px(9), top: px(9) } } }}>
            <Play session={session} shortcut={shortcut} near={near} />
          </Box>
        </OnHue>
      </Box>
    </ContextMenu>
  );
}

const EMPTY = {
  share: ['share', 'Shortcuts here take what you share from other programs.'],
  quick: ['bolt', 'Shortcuts here are offered for files in Files, under Quick Actions.'],
  menu: ['menu', 'Shortcuts here are at hand in the menu bar.'],
} as const;

export function ShortcutsGrid({
  session,
  width,
}: {
  readonly session: ShortcutsSession;
  readonly width: number;
}): React.ReactElement {
  const t = useTranslation();
  useLibrary(session);
  const { place, query, chosen } = useLook(session);
  const shown = session.shown();
  if (shown.length === 0) {
    const [glyph, text] =
      query.trim() !== ''
        ? (['list', 'No shortcut has such a name.'] as const)
        : place === 'share' || place === 'quick' || place === 'menu'
          ? EMPTY[place]
          : ([
              'spark',
              'A shortcut does several things at once. Make one of your own, or take one from the gallery.',
            ] as const);
    return (
      <Empty
        glyph={glyph}
        title={t(query.trim() !== '' ? 'No Results' : 'No Shortcuts')}
        text={t(text)}
      >
        {query.trim() === '' && (
          <Box
            style={{
              layout: { display: 'flex', direction: 'row', gap: px(8), padding: insets(8, 0) },
            }}
          >
            <Button variant="primary" onClick={() => void session.create()}>
              {t('New Shortcut')}
            </Button>
            <Button onClick={() => session.go('gallery')}>{t('Gallery')}</Button>
          </Box>
        )}
      </Empty>
    );
  }
  const wide = tileWidth(width);
  return (
    <ScrollView style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}>
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            wrap: 'wrap',
            gap: px(GAP),
            padding: insets(6, EDGE, 24, EDGE),
          },
        }}
      >
        {shown.map((shortcut) => (
          <Tile
            key={shortcut.id}
            session={session}
            shortcut={shortcut}
            width={wide}
            chosen={chosen === shortcut.id}
          />
        ))}
      </Box>
    </ScrollView>
  );
}
