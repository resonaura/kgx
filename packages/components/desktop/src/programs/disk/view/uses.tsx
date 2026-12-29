/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { SemanticColorToken } from '@kgx/ir';
import { Section, Stack, Text } from '@kgx/ui';
import type {
  StorageFind,
  StoragePort,
  StorageReport,
  StorageUse,
  StorageVolume,
} from '../../../core/storage.js';
import { useTranslation, type Message } from '../../../locale/i18n.js';
import type { Piece } from '../plan/bar.js';
import { UsageBar, useBytes, useStorage } from './parts.js';

const USE_NAMES: Readonly<Record<StorageUse, readonly [Message, SemanticColorToken]>> = {
  applications: ['Applications', 'hueRed'],
  documents: ['Documents', 'hueOrange'],
  pictures: ['Pictures', 'hueYellow'],
  music: ['Music', 'hueRose'],
  videos: ['Videos', 'hueViolet'],
  downloads: ['Downloads', 'hueGreen'],
  trash: ['Trash', 'hueTeal'],
  system: ['YuzuOS', 'textMuted'],
  other: ['Other Files', 'hueBlue'],
};

function useReport(
  storage: StoragePort,
  volume: StorageVolume | undefined,
): StorageReport | undefined {
  const [report, setReport] = React.useState<StorageReport>();
  const id = volume?.path === undefined ? undefined : volume.id;
  const used = volume?.used;
  React.useEffect(() => {
    if (id === undefined || !storage.report) return;
    const stopper = new AbortController();
    storage.report(id, stopper.signal).then(
      (next) => {
        if (!stopper.signal.aborted) setReport(next);
      },
      // The bar without the kinds of files is still true.
      () => undefined,
    );
    return () => stopper.abort();
  }, [storage, id, used]);
  return report;
}

function VolumeUses({
  storage,
  find: { volume },
}: {
  readonly storage: StoragePort;
  readonly find: StorageFind & { readonly volume: StorageVolume };
}): React.ReactElement {
  const t = useTranslation();
  const bytes = useBytes();
  const report = useReport(storage, volume);
  const { used = 0, free = volume.bytes - used } = volume;
  const uses: readonly Piece[] = report
    ? report.uses.map(({ use, bytes: size }) => ({
        key: use,
        name: use,
        word: USE_NAMES[use][0],
        bytes: size,
        hue: USE_NAMES[use][1],
      }))
    : [{ key: 'used', name: 'Used', word: 'Used', bytes: used, hue: 'hueBlue' }];
  return (
    <Section
      header={volume.name}
      footer={
        report?.complete === false ? t('There are more files than were looked at.') : undefined
      }
    >
      <Stack gapPx={10}>
        <Text size={12} tone="secondary">
          {t('{used} of {all} used', { used: bytes(used), all: bytes(volume.bytes) })}
        </Text>
        <UsageBar
          pieces={[
            ...uses,
            { key: 'free', name: 'Free', word: 'Free', bytes: free, hue: 'border' },
          ]}
        />
      </Stack>
    </Section>
  );
}

/** What takes the room of each volume that is open: the page of the settings. */
export function StorageUses({ storage }: { readonly storage: StoragePort }): React.ReactElement {
  const t = useTranslation();
  const { disks, reading } = useStorage({ storage });
  const finds = disks.flatMap((disk) =>
    disk.parts.flatMap((part) =>
      part.volumes.flatMap((volume) =>
        volume.used === undefined || part.inner ? [] : [{ disk, part, volume }],
      ),
    ),
  );
  if (finds.length === 0)
    return <Text tone="muted">{t(reading ? 'Looking for disks…' : 'No Disks')}</Text>;
  return (
    <>
      {finds.map((find) => (
        <VolumeUses key={find.volume.id} storage={storage} find={find} />
      ))}
    </>
  );
}
