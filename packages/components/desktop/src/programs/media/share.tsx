/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, rgba, SolidMaterial, transparentColor } from '@kgx/ir';
import {
  Box,
  Button,
  KgxIcon,
  KgxPopover,
  Pressable,
  Row,
  ScrollView,
  Stack,
  Text,
  formatFileSize,
  useKgxUi,
  useUiLanguage,
  type FileEntry,
} from '@kgx/ui';
import { NearbySendModal } from '../../nearby/view.js';
import { useWindowMaterial } from '../../view/material.js';
import { useLocalize } from '../../locale/i18n.js';
import { decodeImageBytes } from '../viewer/decode.js';
import { encodePng } from './png.js';
import { isApp } from './quickview-app.js';
import { fileKindLabel, mediaKindOf, mimeOf, type MediaBridge } from './types.js';
import { EntryArt } from './art/icon.js';
import { FileArt } from './art/paper.js';
import { Badge, ExtensionList, extensions, targets, type Target } from './sharing/targets.js';

type Props = { readonly entry: FileEntry; readonly media: MediaBridge };
type Sheet = Props & { readonly close: () => void };
const none: readonly string[] = [];
const noWatch = () => () => undefined;
const noValue = () => none;
const line = (
  <Box
    style={{
      layout: { height: px(1), margin: insets(5, 4) },
      material: new SolidMaterial(colorToken('separator')),
    }}
  />
);

const local = (entry: FileEntry) =>
  entry.cloudStatus !== 'cloud' && entry.cloudStatus !== 'downloading';
export function available({ entry, media }: Props) {
  const share = media.sharing;
  const path = local(entry) ? media.moviePath?.(entry.id) : undefined;
  const ready = entry.type === 'file' && !isApp(entry) && local(entry);
  const kind = mediaKindOf(entry.name);
  const can: Record<Target, boolean> = {
    nearby: !!(path && share?.nearby),
    mail: !!(ready && path && share?.handoff),
    messages: !!(ready && path && share?.handoff),
    notes: !!(ready && path && share?.handoff && kind === 'text'),
    photos: !!(ready && path && share?.handoff && (kind === 'image' || kind === 'video')),
    save: !!(ready && media.exportLocal),
    system: typeof navigator !== 'undefined' && typeof navigator.share === 'function' && ready,
  };
  return extensions.filter((id) => can[id]);
}

function SheetBody({
  entry,
  media,
  close,
  nearby,
}: Sheet & { readonly nearby: (path: string) => void }) {
  const t = useLocalize(),
    language = useUiLanguage();
  const { viewport } = useKgxUi();
  const [edit, configure] = React.useState(false);
  const [error, fail] = React.useState('');
  const [busy, wait] = React.useState(false);
  const share = media.sharing;
  const settings = share?.settings;
  const disabled = React.useSyncExternalStore(
    settings?.subscribe ?? noWatch,
    settings ? () => settings.state().wishes.desk.disabledShares : noValue,
    noValue,
  );
  const path = local(entry) ? media.moviePath?.(entry.id) : undefined;
  const { name, id } = entry;
  const kind = mediaKindOf(name);
  const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
  const run = async (action: Target | 'copy' | 'name' | 'picture') => {
    if (busy) return;
    wait(true);
    fail('');
    try {
      if (action === 'nearby' && path) {
        nearby(path);
        return;
      } else if (action === 'copy' && path && share?.copy) share.copy(path);
      else if (action === 'name') {
        if (share?.copyName) share.copyName(name);
        else if (clipboard) await clipboard.writeText(name);
      } else if (action === 'picture' && clipboard) {
        const picture = media.read(id).then(async (bytes) => {
          const { pixels, width, height } = await decodeImageBytes(bytes, name);
          return new Blob([encodePng(new Uint8Array(pixels), width, height).slice()], {
            type: 'image/png',
          });
        });
        await clipboard.write([new ClipboardItem({ 'image/png': picture })]);
      } else if (action === 'save')
        await media.exportLocal?.(name, await media.read(id), mimeOf(name));
      else if (action === 'system')
        await navigator.share({
          title: name,
          files: [new File([(await media.read(id)).slice()], name, { type: mimeOf(name) })],
        });
      else if (
        path &&
        share?.handoff &&
        (action === 'notes' || action === 'mail' || action === 'messages' || action === 'photos')
      )
        await share.handoff(action, path);
      else throw new Error(t('Unavailable'));
      close();
    } catch (reason) {
      if (reason instanceof Error && reason.name === 'AbortError') close();
      else fail(reason instanceof Error ? reason.message : String(reason));
    } finally {
      wait(false);
    }
  };
  const row = (label: string, icon: React.ReactNode, action: () => void) => (
    <Pressable
      key={label}
      ariaLabel={label}
      disabled={busy}
      onActivate={action}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(10),
          padding: insets(5, 7),
        },
        corners: corners(8),
        states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
      }}
    >
      {icon}
      <Text size={13}>{label}</Text>
    </Pressable>
  );
  return (
    <ScrollView
      ariaLabel={t('Sharing')}
      style={{
        layout: {
          width: px(Math.min(edit ? 374 : 264, Math.max(160, viewport.width - 44))),
          maxHeight: px(Math.max(150, Math.min(480, viewport.height - 105))),
          padding: insets(9),
        },
      }}
    >
      {edit && settings ? (
        <Stack gapPx={9}>
          <Text weight={600}>{t('Sharing')}</Text>
          <ExtensionList
            disabled={disabled}
            change={(disabledShares) =>
              settings.change({
                wishes: { desk: { ...settings.state().wishes.desk, disabledShares } },
              })
            }
          />
          <Row justify="end">
            <Button variant="primary" onClick={() => configure(false)}>
              {t('Done')}
            </Button>
          </Row>
        </Stack>
      ) : (
        <Stack gapPx={0}>
          <Row gapPx={10} style={{ layout: { padding: insets(5) } }}>
            {kind === 'image' &&
            entry.cloudStatus !== 'cloud' &&
            entry.cloudStatus !== 'downloading' ? (
              <EntryArt
                fileBytes={entry.size}
                id={id}
                name={name}
                size={42}
                media={media}
                revision={entry.modified}
              />
            ) : (
              <FileArt name={name} size={42} />
            )}
            <Stack gapPx={2} style={{ layout: { minWidth: px(0), flexShrink: 1 } }}>
              <Text size={13} weight={600} style={{ typography: { maxLines: 2 } }}>
                {name}
              </Text>
              <Text size={11} tone="secondary">
                {[
                  entry.type === 'directory' ? t('Folder') : t(fileKindLabel(name)),
                  entry.size !== undefined ? formatFileSize(entry.size, language) : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </Stack>
          </Row>
          {line}
          {available({ entry, media })
            .filter((key) => !disabled.includes(key))
            .map((key) => row(t(targets[key]), <Badge id={key} />, () => void run(key)))}
          {line}
          {path &&
            share?.copy &&
            row(t('Copy'), <KgxIcon name="copy" size={17} />, () => void run('copy'))}
          {local(entry) &&
            kind === 'image' &&
            clipboard?.write &&
            typeof ClipboardItem !== 'undefined' &&
            row(t('Copy Picture'), <KgxIcon name="image" size={17} />, () => void run('picture'))}
          {(share?.copyName || clipboard?.writeText) &&
            row(t('Copy Name'), <KgxIcon name="copy" size={17} />, () => void run('name'))}
          {settings &&
            row(t('Edit Extensions…'), <KgxIcon name="settings" size={17} />, () =>
              configure(true),
            )}
          {error && (
            <Text size={12} ariaLive="polite">
              {error}
            </Text>
          )}
        </Stack>
      )}
    </ScrollView>
  );
}

export function ShareButton({ entry, media }: Props) {
  const t = useLocalize();
  const [open, show] = React.useState(false);
  const [path, send] = React.useState<string>();
  return (
    <>
      <KgxPopover
        viewportLayer
        open={open}
        onOpenChange={show}
        placement="bottom"
        align="end"
        trigger={
          <Pressable
            ariaLabel={t('Share')}
            title={t('Share')}
            ariaExpanded={open}
            onActivate={() => show(!open)}
            style={{
              layout: {
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: px(31),
                height: px(25),
              },
              corners: corners(14),
              material: new SolidMaterial(
                open ? colorToken('selectionHighlight') : transparentColor,
              ),
              states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
            }}
          >
            <KgxIcon name="share" size={15} />
          </Pressable>
        }
      >
        {open && (
          <SheetBody
            entry={entry}
            media={media}
            close={() => show(false)}
            nearby={(path) => {
              send(path);
              show(false);
            }}
          />
        )}
      </KgxPopover>
      {path && media.sharing?.nearby && (
        <NearbySendModal
          nearby={media.sharing.nearby}
          paths={[path]}
          onClose={() => send(undefined)}
        />
      )}
    </>
  );
}

export function ShareDialog({ entry, media, close }: Sheet) {
  const glass = useWindowMaterial('vibrancy');
  const [path, send] = React.useState<string>();
  if (path && media.sharing?.nearby)
    return <NearbySendModal nearby={media.sharing.nearby} paths={[path]} onClose={close} />;
  return (
    <Box
      role="dialog"
      ariaModal
      tabIndex={0}
      onBackdropPress={close}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          close();
        }
      }}
      style={{
        layout: {
          position: 'absolute',
          inset: insets(0),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 110,
        },
      }}
    >
      <Box
        stopPropagation
        style={{
          corners: corners(19),
          material: glass,
          shadows: [{ offsetX: 0, offsetY: 10, blurRadius: 32, color: rgba(0, 0, 0, 0.4) }],
        }}
      >
        <SheetBody entry={entry} media={media} close={close} nearby={send} />
      </Box>
    </Box>
  );
}
