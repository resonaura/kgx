/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { AccessBox, HostSurfacePointerEvent } from '@kgx/host';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import { Box, Text } from '@kgx/ui';
import type { VoiceOver } from '../engine.js';
import type { OpenLists } from '../lists.js';
import type { VoiceOverSettings } from '../settings.js';
import { brailleLines, brailleOf } from '../speak/braille.js';
import { BrailleDots } from './dots.js';

const INK = colorToken('infoForeground');
const BRAILLE = 20;
const ROWS = 9;

/** How far the hand has moved the panel, and where it was left. */
function useDrag(
  left: (x: number, y: number) => void,
): readonly [{ x: number; y: number }, Record<string, (event: HostSurfacePointerEvent) => void>] {
  const [moved, setMoved] = React.useState({ x: 0, y: 0 });
  const from = React.useRef<{ x: number; y: number } | null>(null);
  const by = (event: HostSurfacePointerEvent) => ({
    x: event.clientX - (from.current?.x ?? event.clientX),
    y: event.clientY - (from.current?.y ?? event.clientY),
  });
  return [
    moved,
    {
      onPointerDownEvent: (event) => {
        from.current = { x: event.clientX, y: event.clientY };
        event.setPointerCapture();
      },
      onPointerMoveEvent: (event) => {
        if (from.current) setMoved(by(event));
      },
      onPointerUpEvent: (event) => {
        if (!from.current) return;
        const { x, y } = by(event);
        from.current = null;
        setMoved({ x: 0, y: 0 });
        if (x !== 0 || y !== 0) left(x, y);
      },
    },
  ];
}

/** What is said now, in letters and in braille. It can be pulled to another place. */
export function CaptionPanel({
  reader,
  settings,
  screen,
}: {
  readonly reader: VoiceOver;
  readonly settings: VoiceOverSettings;
  readonly screen: AccessBox;
}): React.ReactElement | null {
  const { line } = reader.teller.voice;
  const said = React.useSyncExternalStore(line.subscribe, line.state, line.state);
  const { caption, captionAt, captionClear, captionSize, braille, brailleText, cells, dots } =
    settings;
  const width = Math.min(screen.width - 40, Math.max(420, captionSize * 34));
  const shown = braille ? brailleLines(brailleOf(said, dots), cells)[0] : undefined;
  const dotted = Math.min(BRAILLE, ((width - 32) / cells) * (dots === 8 ? 4 / 3 : 1));
  // The words are those of the first line of braille too, for who reads along.
  const letters = caption || (braille && brailleText);
  const height = (letters ? captionSize * 1.35 * 2 + 24 : 12) + (braille ? dotted + 16 : 0);
  const home = {
    x: screen.x + (screen.width - width) / 2,
    y: screen.y + screen.height - height - 110,
  };
  const at = captionAt ?? home;
  const inside = (x: number, y: number) => ({
    x: Math.min(screen.x + screen.width - 80, Math.max(screen.x + 80 - width, x)),
    y: Math.min(screen.y + screen.height - height, Math.max(screen.y, y)),
  });
  const [moved, drag] = useDrag((x, y) =>
    reader.store.change({ captionAt: inside(at.x + x, at.y + y) }),
  );
  if (!caption && !braille) return null;
  const now = inside(at.x + moved.x, at.y + moved.y);
  return (
    <Box
      ariaHidden
      dataKind="voiceover-caption"
      {...drag}
      style={{
        layout: {
          position: 'absolute',
          display: 'flex',
          direction: 'column',
          justifyContent: 'center',
          gap: px(8),
          inset: { left: px(now.x), top: px(now.y) },
          width: px(width),
          height: px(height),
          padding: insets(8, 16),
          overflow: 'hidden',
        },
        corners: corners(12, 'round'),
        border: { width: 1, color: colorToken('infoForeground', 0.35) },
        material: new SolidMaterial(colorToken('shadow', 1 - captionClear / 100)),
        cursor: 'grab',
      }}
    >
      {letters && (
        <Text
          size={captionSize}
          weight={500}
          style={{
            typography: { color: INK, maxLines: 2, lineHeight: 1.35 },
            layout: { flexShrink: 0 },
          }}
        >
          {said}
        </Text>
      )}
      {shown !== undefined && (
        <Box dataKind="voiceover-braille" style={{ layout: { height: px(dotted), flexShrink: 0 } }}>
          <BrailleDots cells={shown} size={dotted} dots={dots} />
        </Box>
      )}
    </Box>
  );
}

/** The rotor, or the commands: lists that are gone through with the arrows. */
export function ListPanel({
  reader,
  open,
  screen,
}: {
  readonly reader: VoiceOver;
  readonly open: OpenLists;
  readonly screen: AccessBox;
}): React.ReactElement | null {
  const list = open.lists[open.list];
  if (!list) return null;
  const first = Math.max(0, Math.min(open.row - Math.floor(ROWS / 2), list.rows.length - ROWS));
  const rows = list.rows.slice(first, first + ROWS);
  const width = Math.min(460, screen.width - 40);
  const height = 52 + rows.length * 32 + 12;
  const many = open.lists.length > 1;
  return (
    <Box
      ariaHidden
      dataKind="voiceover-list"
      style={{
        layout: {
          position: 'absolute',
          display: 'flex',
          direction: 'column',
          inset: {
            left: px(screen.x + (screen.width - width) / 2),
            top: px(screen.y + Math.max(40, (screen.height - height) / 2.4)),
          },
          width: px(width),
          height: px(height),
          padding: insets(0, 8, 12, 8),
          overflow: 'hidden',
        },
        corners: corners(18, 'round'),
        border: { width: 1, color: colorToken('infoForeground', 0.35) },
        material: new SolidMaterial(colorToken('shadow', 0.88)),
      }}
    >
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: px(16),
            height: px(52),
            flexShrink: 0,
          },
        }}
      >
        {many && <Arrow sign="‹" onPress={() => reader.list('left')} />}
        <Text size={17} weight={700} style={{ typography: { color: INK } }}>
          {list.title}
        </Text>
        {many && <Arrow sign="›" onPress={() => reader.list('right')} />}
      </Box>
      {rows.map(({ label, detail }, index) => {
        const chosen = first + index === open.row;
        return (
          <Box
            key={first + index}
            onPress={() => reader.list('go', first + index)}
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                gap: px(12),
                height: px(32),
                flexShrink: 0,
                padding: insets(0, 12),
              },
              corners: corners(8, 'round'),
              ...(chosen ? { material: new SolidMaterial(INK) } : {}),
            }}
          >
            <Text
              size={14}
              weight={chosen ? 600 : 400}
              style={{
                layout: { flexGrow: 1, width: px(0), minWidth: px(0) },
                typography: { color: chosen ? colorToken('shadow', 1) : INK, truncate: true },
              }}
            >
              {label}
            </Text>
            {detail !== undefined && (
              <Text
                size={13}
                style={{
                  typography: {
                    color: chosen ? colorToken('shadow', 1) : colorToken('infoForeground', 0.7),
                  },
                  layout: { flexShrink: 0 },
                }}
              >
                {detail}
              </Text>
            )}
          </Box>
        );
      })}
    </Box>
  );
}

const Arrow = ({ sign, onPress }: { readonly sign: string; readonly onPress: () => void }) => (
  <Box
    onPress={onPress}
    style={{ layout: { padding: insets(4, 12) }, corners: corners(8, 'round'), cursor: 'pointer' }}
  >
    <Text size={20} weight={600} style={{ typography: { color: INK } }}>
      {sign}
    </Text>
  </Box>
);
