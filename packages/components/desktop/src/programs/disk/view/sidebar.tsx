/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, ContextMenu, KgxIcon, Pressable, ScrollView, Text } from '@kgx/ui';
import type { DiskPlace, StorageDisk, StorageFind } from '../../../core/storage.js';
import { localizeMenu, useLocalize, useTranslation, type Message } from '../../../locale/i18n.js';
import { deedsMenu } from '../menus.js';
import { nameOf } from '../names.js';
import type { DiskSession } from '../session.js';
import { SIGNS, signOf } from '../signs.js';
import { useLook, useStorage } from './parts.js';

const SECTIONS: readonly (readonly [DiskPlace, Message])[] = [
  ['internal', 'Internal'],
  ['external', 'External'],
  ['image', 'Disk Images'],
];

interface Line {
  readonly find: StorageFind;
  readonly depth: number;
  readonly holds: boolean;
}

/** The lines of a disk: itself, its containers and their volumes, or only the volumes. */
export function linesOf(
  disk: StorageDisk,
  devices: boolean,
  folded: readonly string[],
): readonly Line[] {
  const parts = disk.parts.filter(({ inner }) => devices || !inner);
  if (!devices)
    return parts.flatMap((part) =>
      part.volumes.map((volume) => ({ find: { disk, part, volume }, depth: 0, holds: false })),
    );
  const head: Line = { find: { disk }, depth: 0, holds: parts.length > 0 };
  if (folded.includes(disk.id)) return [head];
  return [
    head,
    ...parts.flatMap((part): readonly Line[] => {
      const volumes = part.volumes.map((volume) => ({ disk, part, volume }));
      const [only] = volumes;
      // A part with one volume is that volume, as nothing else could be told of it.
      if (only && volumes.length === 1 && part.format !== 'btrfs')
        return [{ find: only, depth: 1, holds: false }];
      const own: Line = { find: { disk, part }, depth: 1, holds: volumes.length > 0 };
      if (folded.includes(part.id)) return [own];
      return [own, ...volumes.map((find) => ({ find, depth: 2, holds: false }))];
    }),
  ];
}

function DiskLine({
  session,
  line,
  on,
  folded,
}: {
  readonly session: DiskSession;
  readonly line: Line;
  readonly on: boolean;
  readonly folded: boolean;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const { find, depth, holds } = line;
  const id = session.idOf(find);
  const name = nameOf(find);
  const { volume, disk } = find;
  const closed = volume !== undefined && volume.path === undefined;
  const opens = volume ? volume.path !== undefined && !volume.system : !find.part;
  const may = opens && disk.ejectable;
  return (
    <ContextMenu
      aria-label={name}
      style={{ layout: { width: pct(100) } }}
      items={localizeMenu(deedsMenu(session, find), localize)}
    >
      <Box style={{ layout: { position: 'relative', width: pct(100), height: px(30) } }}>
        <Pressable
          ariaLabel={closed ? `${name}, ${t('Not Mounted')}` : name}
          ariaSelected={on}
          onActivate={() => session.set({ chosen: id })}
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              gap: px(8),
              width: pct(100),
              height: px(30),
              padding: insets(0, may ? 32 : 9, 0, 22 + depth * 15),
            },
            corners: corners(9, 'superellipse', 1.4),
            material: new SolidMaterial(on ? colorToken('selectionHighlight') : transparentColor),
            opacity: closed || find.part?.inner ? 0.5 : 1,
            states: on
              ? {}
              : { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.06)) } },
          }}
        >
          <KgxIcon
            icon={volume?.locked ? SIGNS.lock : signOf(find)}
            size={17}
            color={colorToken('accent')}
          />
          <Text
            size={13}
            weight={500}
            style={{
              layout: { flexGrow: 1, width: px(0) },
              typography: { truncate: true, align: 'left' },
            }}
          >
            {name}
          </Text>
        </Pressable>
        {holds && (
          <Small
            label={t(folded ? 'Expand' : 'Collapse')}
            left={4 + depth * 15}
            icon={folded ? SIGNS.folded : SIGNS.unfolded}
            action={() => session.fold(id)}
          />
        )}
        {may && (
          <Small
            label={t('Eject')}
            right={5}
            icon={SIGNS.eject}
            action={() => session.attempt(() => session.storage.eject(disk.id))}
          />
        )}
      </Box>
    </ContextMenu>
  );
}

function Small({
  label,
  icon,
  left,
  right,
  action,
}: {
  readonly label: string;
  readonly icon: (typeof SIGNS)[keyof typeof SIGNS];
  readonly left?: number;
  readonly right?: number;
  readonly action: () => void;
}): React.ReactElement {
  return (
    <Pressable
      ariaLabel={label}
      title={label}
      onActivate={action}
      style={{
        layout: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'absolute',
          inset: {
            top: px(5),
            ...(left === undefined ? {} : { left: px(left) }),
            ...(right === undefined ? {} : { right: px(right) }),
          },
          width: px(20),
          height: px(20),
        },
        corners: corners(6, 'round'),
        states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.1)) } },
      }}
    >
      <KgxIcon icon={icon} size={14} color={colorToken('textSecondary')} />
    </Pressable>
  );
}

export function DiskSidebar({ session }: { readonly session: DiskSession }): React.ReactElement {
  const t = useTranslation();
  const { disks } = useStorage(session);
  const { devices, folded } = useLook(session);
  const { found } = session;
  const chosen = found && session.idOf(found);
  return (
    <ScrollView
      style={{ layout: { height: pct(100), minHeight: px(0), padding: insets(0, 10, 12, 10) } }}
    >
      {SECTIONS.map(([place, title]) => {
        const lines = disks
          .filter((disk) => disk.place === place)
          .flatMap((disk) => linesOf(disk, devices, folded));
        if (lines.length === 0) return null;
        return (
          <Box key={place} role="group" ariaLabel={t(title)}>
            <Box style={{ layout: { padding: insets(10, 6, 4, 9) } }}>
              <Text size={11} weight={600} tone="muted">
                {t(title)}
              </Text>
            </Box>
            {lines.map((line) => {
              const id = session.idOf(line.find);
              return (
                <DiskLine
                  key={id}
                  session={session}
                  line={line}
                  on={id === chosen}
                  folded={folded.includes(id)}
                />
              );
            })}
          </Box>
        );
      })}
    </ScrollView>
  );
}
