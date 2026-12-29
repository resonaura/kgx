/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
  transparentColor,
} from '@kgx/ir';
import {
  Box,
  Button,
  FileChooser,
  KgxIcon,
  type FileSidebarSection,
  type FileSystemAdapter,
} from '@kgx/ui';
import { fileFilterOf, type FileDialogRequest, type FileDialogsPort } from '../core/dialogs.js';
import type { Volume } from '../core/ports.js';
import { withThumbnails } from '../programs/media/shown.js';
import { usePortSelector, useShell, useShellSelector } from './context.js';
import { localizePlaces } from '../programs/explorer/places.js';
import { useTranslation, useLocalize } from '../locale/i18n.js';

const NO_VOLUMES: readonly Volume[] = [];
const none = (): readonly Volume[] => NO_VOLUMES;
const never = () => () => undefined;

const DEFAULT_PLACES: readonly FileSidebarSection[] = [
  {
    title: 'Favorites',
    items: [
      { id: 'Desktop', label: 'Desktop', icon: 'monitor' },
      { id: 'Documents', label: 'Documents', icon: 'file' },
      { id: 'Downloads', label: 'Downloads', icon: 'download' },
      { id: 'Music', label: 'Music', icon: 'music' },
      { id: 'Pictures', label: 'Pictures', icon: 'image' },
      { id: 'Videos', label: 'Videos', icon: 'film' },
    ],
  },
];

function pickerLocations(
  base: readonly FileSidebarSection[] | undefined,
  volumes: readonly Volume[],
  trashId: string | undefined,
): readonly FileSidebarSection[] {
  const source = base && base.length > 0 ? base : DEFAULT_PLACES;
  const disks = volumes.flatMap((volume) =>
    volume.path !== undefined
      ? [
          {
            id: volume.path,
            label: volume.name,
            icon: volume.kind === 'network' ? ('globe' as const) : ('hard-drive' as const),
          },
        ]
      : [],
  );
  const cleaned = source
    .map((section, index) => ({
      ...section,
      items: [
        ...section.items.filter(
          ({ id }) => id !== 'Applications' && id !== 'Trash' && id !== trashId,
        ),
        ...(index === source.length - 1 ? disks : []),
      ],
    }))
    .filter(({ items }) => items.length > 0);
  return cleaned;
}

function resolveDefaultLocation(
  request: FileDialogRequest,
  dialogs: FileDialogsPort,
  locations: readonly FileSidebarSection[],
): string {
  if (request.folder) return request.folder;
  const all = locations.flatMap(({ items }) => items);
  const preferred = all.find(({ id }) => id === dialogs.home) ?? all[0];
  return preferred?.id ?? dialogs.home ?? dialogs.disk.rootId;
}

function SheetBody({
  dialogs,
  request,
  width,
  height,
}: {
  readonly dialogs: FileDialogsPort;
  readonly request: FileDialogRequest;
  readonly width: number;
  readonly height: number;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const volumes = React.useSyncExternalStore(
    dialogs.volumes?.subscribe ?? never,
    dialogs.volumes?.state ?? none,
    dialogs.volumes?.state ?? none,
  );
  const disk = React.useMemo<FileSystemAdapter>(
    () => withThumbnails(dialogs.disk, dialogs.media),
    [dialogs.disk, dialogs.media],
  );
  const locations = React.useMemo(
    () => localizePlaces(pickerLocations(dialogs.places, volumes, dialogs.disk.trashId), localize),
    [dialogs.places, volumes, dialogs.disk.trashId, localize],
  );
  const initialLocation = React.useMemo(
    () => resolveDefaultLocation(request, dialogs, locations),
    [request, dialogs, locations],
  );
  const [currentDir, setCurrentDir] = React.useState(initialLocation);
  const [importing, setImporting] = React.useState(false);

  const filters = React.useMemo(() => (request.filters ?? []).map(fileFilterOf), [request.filters]);

  const importFromHost = React.useCallback(async () => {
    if (!dialogs.importToDirectory || importing) return;
    setImporting(true);
    try {
      const target =
        currentDir.startsWith('/') || !dialogs.home.startsWith('/') ? currentDir : dialogs.home;
      const imported = await dialogs.importToDirectory(target, request.hostAccept);
      const [first] = imported;
      if (first !== undefined) {
        dialogs.respond(request.multiple ? imported : [first]);
      }
    } finally {
      setImporting(false);
    }
  }, [dialogs, importing, currentDir, request.hostAccept, request.multiple]);

  const leadingActions =
    dialogs.importToDirectory && request.purpose === 'open' ? (
      <Button size="sm" isDisabled={importing} onPress={() => void importFromHost()}>
        <KgxIcon name="upload" size={12} />
        {importing ? t('Importing…') : t('From Computer…')}
      </Button>
    ) : undefined;

  return (
    <Box
      dataKind="system-file-dialog-sheet"
      stopPropagation
      style={{
        layout: {
          width: px(width),
          height: px(height),
          overflow: 'hidden',
        },
        corners: corners(18, 'superellipse', 1.4),
        material: new SolidMaterial(colorToken('surface')),
        border: { width: 0.5, style: 'solid', color: colorToken('borderSubtle') },
        shadows: [
          { offsetX: 0, offsetY: 28, blurRadius: 72, color: rgba(0, 0, 0, 0.52) },
          { offsetX: 0, offsetY: 2, blurRadius: 12, color: rgba(0, 0, 0, 0.28) },
        ],
        pointerEvents: 'auto',
      }}
    >
      <FileChooser
        key={request.id}
        fileSystem={disk}
        locations={locations}
        purpose={request.purpose}
        multiple={request.multiple === true}
        defaultLocation={initialLocation}
        {...(request.defaultName !== undefined ? { defaultName: request.defaultName } : {})}
        {...(request.prompt !== undefined ? { action: request.prompt } : {})}
        filters={filters}
        {...(request.defaultFilter !== undefined ? { defaultFilter: request.defaultFilter } : {})}
        sidebarWidth={204}
        height={height}
        backdrop
        leadingActions={leadingActions}
        onLocationChange={setCurrentDir}
        style={{
          corners: corners(0),
          border: { width: 0, style: 'none', color: transparentColor },
        }}
        onDone={(choice) => {
          if (!choice) return dialogs.respond(null);
          const { directoryId, entries, name: written } = choice;
          if (written !== undefined) {
            const joined =
              directoryId === '/' ? `/${written}` : `${directoryId.replace(/\/+$/, '')}/${written}`;
            return dialogs.respond([joined]);
          }
          dialogs.respond(entries.map(({ id }) => id));
        }}
      />
    </Box>
  );
}

function ActiveFileDialog({
  dialogs,
}: {
  readonly dialogs: FileDialogsPort;
}): React.ReactElement | null {
  const request = usePortSelector(dialogs, (state) => state);
  const { dark, screen } = useShellSelector(
    (state) => ({
      dark: state.wishes.dark,
      screen: state.desktop.screens[0]?.frame ?? { x: 0, y: 0, width: 1280, height: 800 },
    }),
    (a, b) =>
      a.dark === b.dark && a.screen.width === b.screen.width && a.screen.height === b.screen.height,
  );
  if (!request) return null;
  const width = Math.min(880, Math.max(520, Math.round(screen.width - 72)));
  const height = Math.min(540, Math.max(380, Math.round(screen.height - 108)));
  return (
    <Box
      dataKind="system-file-dialog-backdrop"
      onBackdropPress={() => dialogs.respond(null)}
      style={{
        layout: {
          position: 'absolute',
          inset: insets(0),
          width: pct(100),
          height: pct(100),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 8200,
        },
        material: new SolidMaterial(rgba(0, 0, 0, dark ? 0.36 : 0.2)),
        pointerEvents: 'auto',
      }}
    >
      <SheetBody dialogs={dialogs} request={request} width={width} height={height} />
    </Box>
  );
}

/** Unified macOS-style OS file open / folder / save panel presented over the desktop. */
export const SystemFileDialog = React.memo(function SystemFileDialog(): React.ReactElement | null {
  const { dialogs } = useShell().ports;
  if (!dialogs) return null;
  return <ActiveFileDialog dialogs={dialogs} />;
});
