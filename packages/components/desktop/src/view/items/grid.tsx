/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, rgba, SolidMaterial } from '@kgx/ir';
import { EntryArt } from '../../programs/media/art/icon.js';
import { VolumeIcon } from '../../programs/media/art/volume.js';
import { ShareDialog } from '../../programs/media/share.js';
import { QuickView } from '../../programs/media/quickview.js';
import { useLocalize } from '../../locale/i18n.js';
import { stacked } from './stacks.js';
import { geometry, useMarquee } from './selection.js';
import { useCommands } from './commands.js';
import { Ground } from '../ground.js';
import type { Slides } from '../slides.js';
import { FileArt } from '../../programs/media/art/paper.js';
import { Box, FileIcon, Pressable, Text, ContextMenu } from '@kgx/ui';
import type { Screen } from '@kgx/spaces';
import { settingsOf } from '../../core/settings.js';
import { useShell, useShellSelector } from '../context.js';
import { visibleEntries, type DesktopEntry, type DesktopItemsPort } from './list.js';

export function DesktopGrid({
  screen,
  port,
  slides,
  showItems = true,
}: {
  readonly slides?: Slides;
  readonly screen: Screen;
  readonly port: DesktopItemsPort;
  readonly showItems?: boolean;
}) {
  const shell = useShell();
  const media = React.useMemo(
    () =>
      port.media && {
        ...port.media,
        sharing: {
          ...port.media.sharing,
          settings: settingsOf(shell),
          ...(shell.ports.nearby ? { nearby: shell.ports.nearby } : {}),
          ...(port.actions ? { copy: (id: string) => port.actions?.copy([id]) } : {}),
        },
      },
    [shell, port],
  );
  const desk = useShellSelector(({ wishes }) => wishes.desk);
  const [entries, setEntries] = React.useState<readonly DesktopEntry[]>([]);
  const [sharing, share] = React.useState<DesktopEntry>();
  const [preview, look] = React.useState<string>();
  const [selection, select] = React.useState<readonly string[]>([]);
  const [expanded, expand] = React.useState<string>();
  const t = useLocalize();
  const [error, setError] = React.useState<string>();
  const [page, setPage] = React.useState(0);
  const enabled = desk.showDrives || desk.showExternal || desk.showServers || desk.showFiles;
  React.useEffect(() => {
    if (!enabled) return;
    let request: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      request?.abort();
      const controller = new AbortController();
      request = controller;
      void port.list(controller.signal).then(
        (next) => {
          if (controller.signal.aborted) return;
          setEntries(next);
          setError(undefined);
        },
        (reason) => {
          if (!controller.signal.aborted) setError(String(reason));
        },
      );
    };
    const stop = port.subscribe(() => {
      clearTimeout(timer);
      timer = setTimeout(refresh, 80);
    });
    refresh();
    return () => {
      stop();
      clearTimeout(timer);
      request?.abort();
    };
  }, [enabled, port]);

  const { frame, insets: room } = screen;
  const size = desk.iconSize;
  const { rows, limit, cell } = geometry(screen, size);
  const items = React.useMemo(() => {
    if (!enabled) return [];
    const visible = visibleEntries(entries, desk);
    return desk.stacks ? stacked(visible, desk.groupBy, expanded, t) : visible;
  }, [entries, desk, expanded, t, enabled]);
  const shown = items.find((item) => item.id === preview);
  const subject =
    shown?.entry ??
    (shown
      ? { type: 'directory' as const, id: shown.id, name: shown.name, parentId: null }
      : undefined);

  const batch = items.length > limit ? Math.max(1, limit - 1) : limit;
  const pages = Math.max(1, Math.ceil(items.length / batch));
  const current = Math.min(page, pages - 1);
  const position = (index: number) => {
    const { x, y, width, height } = cell(index);
    return {
      position: 'absolute' as const,
      width: px(width),
      height: px(height),
      inset: { left: px(x), top: px(y) },
    };
  };
  const { width } = cell(0);
  const shownItems = items.slice(current * batch, (current + 1) * batch);
  const marquee = useMarquee(shownItems, cell, selection, select);
  const open = (item: DesktopEntry) => {
    if (item.members) {
      expand((on) => (on === item.id ? undefined : item.id));
      select([item.id]);
      return;
    }
    setError(undefined);
    void item.open().catch((reason) => setError(String(reason)));
  };
  const navigate = (key: string, extend: boolean) => {
    const at = items.findIndex((item) => item.id === selection.at(-1));
    const by =
      key === 'arrowleft' ? rows : key === 'arrowright' ? -rows : key === 'arrowup' ? -1 : 1;
    const index = at < 0 ? 0 : Math.max(0, Math.min(items.length - 1, at + by));
    const next = items[index];
    if (next) {
      select(extend ? [...new Set([...selection, next.id])] : [next.id]);
      setPage(Math.floor(index / batch));
    }
  };
  const commands = useCommands({
    port,
    entries,
    items,
    selection,
    select,
    share,
    look,
    open,
    fail: setError,
    navigate,
  });
  const selectedIds = new Set(selection);
  return (
    <>
      {slides && (
        <Ground
          screen={screen}
          slides={slides}
          actions={showItems ? { ...marquee, ...commands } : undefined}
        />
      )}
      {showItems &&
        shownItems.map((item, i) => {
        const selected = selectedIds.has(item.id);
        const launch = () => open(item);
        const title =
          item.name.length > 26 ? item.name.slice(0, 15) + '…' + item.name.slice(-9) : item.name;
        return (
          <ContextMenu
            key={item.id}
            aria-label={item.name}
            items={commands.menu(item)}
            onOpenChange={(on) => {
              if (on && !selected) select([item.id]);
            }}
            style={{ layout: position(i) }}
          >
            <Pressable
              dataKind="desktop-item"
              ariaLabel={item.name}
              title={item.name}
              stopPropagation
              selected={selected}
              ariaPressed={selected}
              onPress={(event) => {
                if (item.members && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
                  open(item);
                  return;
                }
                if (event.ctrlKey || event.metaKey || event.shiftKey)
                  select(
                    selected ? selection.filter((id) => id !== item.id) : [...selection, item.id],
                  );
                else select([item.id]);
              }}
              onDoublePress={launch}
              onKeyDown={(event) => {
                if ((event.key === ' ' || event.key === 'Enter') && !selected) {
                  event.preventDefault();
                  event.stopPropagation();
                  select([item.id]);
                  if (event.key === ' ' && port.media && !item.members) look(item.id);
                  else launch();
                } else commands.onKeyDown(event);
              }}
              style={{
                layout: {
                  width: px(width),
                  height: px(cell(i).height),
                  display: 'flex',
                  direction: 'column',
                  alignItems: 'center',
                  overflow: 'hidden',
                  padding: insets(3),
                  gap: px(9),
                },
                corners: corners(10),
                ...(selected ? { material: new SolidMaterial(rgba(0, 0, 0, 0.2)) } : {}),
              }}
            >
              <Box
                dataKind="desktop-art"
                style={{
                  layout: {
                    width: px(size),
                    height: px(size),
                    flexShrink: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  },
                }}
              >
                {item.members ? (
                  <Box
                    style={{ layout: { width: px(size), height: px(size), position: 'relative' } }}
                  >
                    {item.members
                      .slice(0, 3)
                      .reverse()
                      .map((member, index) => (
                        <Box
                          key={member.id}
                          style={{
                            layout: {
                              position: 'absolute',
                              inset: { left: px(index * 3), top: px(index * 4) },
                            },
                          }}
                        >
                          <FileArt name={member.name} size={size - 8} />
                        </Box>
                      ))}
                  </Box>
                ) : item.design ? (
                  <VolumeIcon design={item.design} size={size} />
                ) : item.kind === 'file' ? (
                  <EntryArt
                    fileBytes={item.entry?.size}
                    id={item.id}
                    name={item.name}
                    revision={item.entry?.modified}
                    size={size}
                    media={port.media}
                  />
                ) : (
                  <FileIcon
                    size={size}
                    item={{
                      id: item.id,
                      name: item.name,
                      ...(item.kind === 'folder' ? { children: [] } : {}),
                    }}
                  />
                )}
              </Box>
              <Box
                style={{
                  layout: {
                    padding: insets(2, 5),
                    maxWidth: px(width - 4),
                    maxHeight: px(38),
                    overflow: 'hidden',
                  },
                  ...(selected
                    ? { material: new SolidMaterial(colorToken('accent')), corners: corners(5) }
                    : {}),
                  pointerEvents: 'none',
                }}
              >
                <Text
                  size={12}
                  weight={600}
                  style={{
                    typography: {
                      color: rgba(255, 255, 255),
                      align: 'center',
                      maxLines: 2,
                      lineHeight: 1.32,
                      shadows: [
                        { offsetX: 0, offsetY: 1, blurRadius: 3, color: rgba(0, 0, 0, 0.85) },
                      ],
                    },
                  }}
                >
                  {title}
                </Text>
              </Box>
            </Pressable>
          </ContextMenu>
        );
      })}
      {showItems && <Band band={marquee.band} />}
      {showItems && commands.panel}
      {showItems && sharing?.entry && media && (
        <ShareDialog entry={sharing.entry} media={media} close={() => share(undefined)} />
      )}
      {showItems && subject && media && (
        <QuickView
          entry={subject}
          media={media}
          {...(port.disk ? { disk: port.disk } : {})}
          beside={
            subject.type === 'file'
              ? items.flatMap((item) => (item.entry?.type === 'file' ? [item.entry] : []))
              : [subject]
          }
          onSelect={(entry) => {
            select([entry.id]);
            look(entry.id);
            setPage(Math.floor(items.findIndex((item) => item.id === entry.id) / batch));
          }}
          onClose={() => {
            look(undefined);
            select([subject.id]);
          }}
          onOpen={() => {
            look(undefined);
            void shown?.open().catch((reason) => setError(String(reason)));
          }}
        />
      )}
      {showItems && pages > 1 && (
        <Pressable
          ariaLabel="Next page"
          onActivate={() => setPage((current + 1) % pages)}
          style={{ layout: position(batch) }}
        >
          <Text style={{ typography: { color: rgba(255, 255, 255) } }}>
            {current + 1} / {pages} ›
          </Text>
        </Pressable>
      )}
      {showItems && error && (
        <Pressable
          onActivate={() => setError(undefined)}
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(frame.x + 12), top: px(frame.y + room.top + 12) },
              padding: insets(8),
            },
            material: new SolidMaterial(colorToken('surface')),
          }}
        >
          <Text>{error}</Text>
        </Pressable>
      )}
    </>
  );
}

function Band({ band }: { readonly band: ReturnType<typeof useMarquee>['band'] }) {
  const box = React.useSyncExternalStore(band.subscribe, band.state, band.state);
  if (!box) return null;
  return (
    <Box
      dataKind="desktop-marquee"
      ariaHidden
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(box.x), top: px(box.y) },
          width: px(box.width),
          height: px(box.height),
        },
        pointerEvents: 'none',
        corners: corners(3),
        border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.82) },
        material: new SolidMaterial(rgba(235, 245, 255, 0.21)),
      }}
    />
  );
}
