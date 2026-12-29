/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, parseColorInput, px, rgba, SolidMaterial } from '@kgx/ir';
import { AppIcon } from '@kgx/shell';
import { Box, KgxIcon, Text } from '@kgx/ui';
import type { SearchHit, SearchIcon } from '../../core/search.js';
import { useApps } from '../context.js';
import { useTranslation } from '../../locale/i18n.js';

export const ROW = 46;
const TITLE = 26;

type Line =
  | { readonly kind: 'title'; readonly text: string }
  | { readonly kind: 'hit'; readonly hit: SearchHit };

function linesOf(hits: readonly SearchHit[]): readonly Line[] {
  let group = '';
  return hits.flatMap((hit): readonly Line[] => {
    const line: Line = { kind: 'hit', hit };
    if (hit.group === group) return [line];
    group = hit.group;
    return [{ kind: 'title', text: group }, line];
  });
}
const heightOf = ({ kind }: Line): number => (kind === 'title' ? TITLE : ROW);

export const listHeight = (hits: readonly SearchHit[]): number =>
  linesOf(hits).reduce((sum, line) => sum + heightOf(line), 0);

export const HitIcon = React.memo(function HitIcon({
  icon,
  size,
}: {
  readonly icon: SearchIcon;
  readonly size: number;
}) {
  const apps = useApps();
  if ('app' in icon) {
    const { icon: picture, name } = apps.of(icon.app);
    return <AppIcon icon={picture} name={name} size={size} />;
  }
  const inside =
    'name' in icon ? (
      <KgxIcon name={icon.name} size={Math.round(size * 0.55)} color={colorToken('textPrimary')} />
    ) : 'glyph' in icon ? (
      <Text style={{ typography: { size: Math.round(size * 0.7), lineHeight: 1 } }}>
        {icon.glyph}
      </Text>
    ) : null;
  return (
    <Box
      ariaHidden
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          width: px(size),
          height: px(size),
          flexShrink: 0,
        },
        corners: corners(size * 0.26, 'superellipse', 1.4),
        ...('color' in icon
          ? { material: new SolidMaterial(parseColorInput(icon.color, rgba(0, 0, 0))) }
          : 'name' in icon
            ? { material: new SolidMaterial(colorToken('textPrimary', 0.08)) }
            : {}),
      }}
    >
      {inside}
    </Box>
  );
});

export interface ResultsProps {
  readonly id: string;
  readonly hits: readonly SearchHit[];
  readonly chosen: SearchHit | undefined;
  readonly height: number;
  readonly onChoose: (id: string) => void;
  readonly onRun: (hit: SearchHit) => void;
}

/** What was found, by groups. The lines move under the frame, so that the chosen one is in it. */
export function Results({ id, hits, chosen, height, onChoose, onRun }: ResultsProps) {
  const t = useTranslation();
  const { lines, all } = React.useMemo(() => {
    const next = linesOf(hits);
    return { lines: next, all: next.reduce((sum, line) => sum + heightOf(line), 0) };
  }, [hits]);
  const [top, setTop] = React.useState(0);
  let y = 0;
  let place = { from: 0, to: 0 };
  for (const [index, line] of lines.entries()) {
    const size = heightOf(line);
    if (line.kind === 'hit' && line.hit === chosen) {
      // The title of a group comes into sight with its first line.
      const title = lines[index - 1]?.kind === 'title' ? TITLE : 0;
      place = { from: y - title, to: y + size };
    }
    y += size;
  }
  const most = Math.max(0, all - height);
  /** The wheel leaves the chosen line where it is; the arrows bring it back into sight. */
  const [seen, setSeen] = React.useState(chosen?.id);
  let shown = Math.min(top, most);
  if (seen !== chosen?.id) {
    shown = Math.max(place.to - height, Math.min(shown, place.from));
    setSeen(chosen?.id);
  }
  if (shown !== top) setTop(shown);
  /** The pointer chooses when it moves, and not when the lines move under it. */
  const pointer = React.useRef('');
  return (
    <Box
      id={id}
      role="listbox"
      ariaLabel={t('Results')}
      onWheelEvent={({ deltaY }) => setTop(Math.max(0, Math.min(most, shown + deltaY)))}
      style={{
        layout: { position: 'relative', height: px(height), overflow: 'hidden' },
        selectNone: true,
      }}
    >
      <Box
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px(0), right: px(0), top: px(-shown) },
          },
        }}
      >
        {lines.map((line) =>
          line.kind === 'title' ? (
            <Box
              key={`title:${line.text}`}
              style={{
                layout: {
                  display: 'flex',
                  direction: 'row',
                  alignItems: 'center',
                  height: px(TITLE),
                  padding: insets(4, 12, 0, 12),
                },
              }}
            >
              <Text tone="secondary" size={11} weight={600}>
                {line.text}
              </Text>
            </Box>
          ) : (
            <Box
              key={line.hit.id}
              id={`${id}-${line.hit.id}`}
              role="option"
              dataKind="search-hit"
              ariaLabel={line.hit.detail ? `${line.hit.title}, ${line.hit.detail}` : line.hit.title}
              ariaSelected={line.hit === chosen}
              onPointerMoveEvent={({ clientX, clientY }) => {
                const now = `${clientX} ${clientY}`;
                if (pointer.current === now) return;
                const first = pointer.current === '';
                pointer.current = now;
                if (!first && line.hit !== chosen) onChoose(line.hit.id);
              }}
              onPress={() => onRun(line.hit)}
              style={{
                layout: {
                  display: 'flex',
                  direction: 'row',
                  alignItems: 'center',
                  gap: px(10),
                  height: px(ROW),
                  padding: insets(0, 12),
                },
                corners: corners(12, 'round'),
                cursor: 'default',
                ...(line.hit === chosen
                  ? { material: new SolidMaterial(colorToken('textPrimary', 0.1)) }
                  : {}),
              }}
            >
              <HitIcon icon={line.hit.icon} size={30} />
              <Box
                style={{
                  layout: {
                    display: 'flex',
                    direction: 'column',
                    flexGrow: 1,
                    flexShrink: 1,
                    minWidth: px(0),
                  },
                }}
              >
                <Text
                  tone="primary"
                  size={14}
                  weight={500}
                  style={{ typography: { truncate: true } }}
                >
                  {line.hit.title}
                </Text>
                {line.hit.detail && (
                  <Text tone="secondary" size={11} style={{ typography: { truncate: true } }}>
                    {line.hit.detail.replaceAll(/\s+/g, ' ')}
                  </Text>
                )}
              </Box>
            </Box>
          ),
        )}
      </Box>
    </Box>
  );
}
