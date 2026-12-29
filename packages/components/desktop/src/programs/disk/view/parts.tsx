/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Pressable, Row, Text } from '@kgx/ui';
import type { StorageState } from '../../../core/storage.js';
import { useTranslation } from '../../../locale/i18n.js';
import { useSystemTimeLocale } from '../../../locale/system.js';
import { Formats } from '../../monitor/model/formats.js';
import type { Piece } from '../plan/bar.js';
import type { DiskLook, DiskSession } from '../session.js';

export const useLook = ({ view }: DiskSession): DiskLook =>
  React.useSyncExternalStore(view.subscribe, view.state, view.state);
export const useStorage = ({ storage }: Pick<DiskSession, 'storage'>): StorageState =>
  React.useSyncExternalStore(storage.subscribe, storage.state, storage.state);

export function useBytes(): (bytes: number | undefined) => string {
  const system = useSystemTimeLocale();
  return React.useMemo(() => {
    const formats = new Formats(system);
    return (bytes) => formats.bytes(bytes ?? null);
  }, [system]);
}

/** How full something is, each piece in its colour, with what they are below. */
export function UsageBar({
  pieces,
  height = 22,
}: {
  readonly pieces: readonly Piece[];
  readonly height?: number;
}): React.ReactElement {
  const t = useTranslation();
  const bytes = useBytes();
  const all = Math.max(
    1,
    pieces.reduce((sum, piece) => sum + piece.bytes, 0),
  );
  const words = (piece: Piece): string => (piece.word ? t(piece.word) : piece.name);
  return (
    <Box style={{ layout: { width: pct(100), flexShrink: 0 } }}>
      <Box
        role="img"
        ariaLabel={pieces.map((piece) => `${words(piece)}: ${bytes(piece.bytes)}`).join(', ')}
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            gap: px(1.5),
            width: pct(100),
            height: px(height),
            overflow: 'hidden',
          },
          corners: corners(height * 0.32, 'superellipse', 1.4),
          material: new SolidMaterial(colorToken('textPrimary', 0.08)),
        }}
      >
        {pieces
          .filter(({ key, bytes: size }) => key !== 'free' && size > 0)
          .map((piece) => (
            <Box
              key={piece.key}
              style={{
                layout: {
                  // Also a small one can be seen.
                  width: pct(Math.max(0.6, (piece.bytes / all) * 100)),
                  height: pct(100),
                  flexShrink: 1,
                },
                material: new SolidMaterial(colorToken(piece.hue)),
              }}
            />
          ))}
      </Box>
      <Row gapPx={18} wrap style={{ layout: { padding: insets(11, 0, 0, 0) } }}>
        {pieces.map((piece) => (
          <Row key={piece.key} align="start" gapPx={7}>
            <Box
              style={{
                layout: {
                  width: px(10),
                  height: px(10),
                  flexShrink: 0,
                  margin: insets(3, 0, 0, 0),
                },
                corners: corners(3, 'round'),
                material: new SolidMaterial(
                  piece.key === 'free' ? colorToken('textPrimary', 0.16) : colorToken(piece.hue),
                ),
              }}
            />
            <Box>
              <Text size={12} weight={500}>
                {words(piece)}
              </Text>
              <Text size={11} tone="muted" style={{ typography: { tabularNums: true } }}>
                {bytes(piece.bytes)}
              </Text>
            </Box>
          </Row>
        ))}
      </Row>
    </Box>
  );
}

/** One side of a choice between two or more, such as a line of a table that can be chosen. */
export function PlainRow({
  label,
  on,
  onPress,
  children,
}: {
  readonly label: string;
  readonly on: boolean;
  readonly onPress: (more: boolean) => void;
  readonly children: React.ReactNode;
}): React.ReactElement {
  return (
    <Pressable
      ariaLabel={label}
      ariaSelected={on}
      onActivate={() => onPress(true)}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(10),
          width: pct(100),
          height: px(28),
          padding: insets(0, 10),
        },
        corners: corners(7, 'superellipse', 1.4),
        material: new SolidMaterial(
          colorToken(on ? 'selectionHighlight' : 'textPrimary', on ? 1 : 0),
        ),
      }}
    >
      {children}
    </Pressable>
  );
}
