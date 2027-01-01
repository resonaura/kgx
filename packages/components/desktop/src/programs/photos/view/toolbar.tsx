/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, px, transparentColor } from '@kgx/ir';
import {
  ActionMenu,
  Box,
  Input,
  KgxIcon,
  Row,
  Slider,
  Text,
  WINDOW_LIGHTS_INSET,
  type MenuEntry,
} from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { formatMoment, useSystemTimeLocale } from '../../../locale/system.js';
import { ViewerPill, ViewerTool } from '../../viewer/tool.js';
import { PHOTO_ICONS } from '../icons.js';
import type { LibraryPhoto } from '../library/types.js';
import { TILES, type PhotosSession, type PhotosViewState } from '../session.js';
import { photoMenu, putInto, rotate, sharePhotos } from './actions.js';
import { photoName } from './names.js';

export const HEADER = 52;

/** A button that opens a list. */
function MenuTool({
  label,
  icon,
  items,
  disabled = false,
}: {
  readonly label: string;
  readonly icon: React.ComponentProps<typeof ViewerTool>['icon'];
  readonly items: readonly MenuEntry[];
  readonly disabled?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <ActionMenu
      open={open}
      onOpenChange={setOpen}
      items={items}
      aria-label={label}
      trigger={
        <ViewerTool
          label={label}
          icon={icon}
          on={open}
          disabled={disabled}
          onPress={() => setOpen(!open)}
        />
      }
    />
  );
}

export function PhotosToolbar({
  session,
  state,
  title,
  count,
  open,
  picked,
  grid,
  buttons,
  aside,
  width,
  onAside,
}: {
  readonly session: PhotosSession;
  readonly state: PhotosViewState;
  readonly title: string;
  /** How many photos are in the place. */
  readonly count: number;
  readonly open: LibraryPhoto | null;
  /** What the buttons are about: the open one, or those that are chosen. */
  readonly picked: readonly LibraryPhoto[];
  /** Photos stand in rows now, and can be larger and smaller. */
  readonly grid: boolean;
  readonly buttons: React.ReactNode;
  readonly aside: boolean;
  readonly width: number;
  readonly onAside: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const { info, square, tile, albums, collection, unlocked } = state;
  const ids = picked.map(({ id }) => id);
  const none = picked.length === 0;
  const deleted = collection === 'deleted';
  const hiddenMode = collection === 'hidden' || Boolean(open?.hidden) || picked.some((p) => p.hidden);
  const drmActive = (collection === 'hidden' && unlocked) || Boolean(open?.hidden);
  const loved = !none && picked.every(({ favorite }) => favorite);
  const name = open ? photoName(open) : title;
  const more = open
    ? formatMoment(system, open.takenAt, { dateStyle: 'medium', timeStyle: 'short' })
    : picked.length > 0
      ? t('Selected: {count}', { count: picked.length })
      : count > 0
        ? t('Photos: {count}', { count })
        : '';
  return (
    <Row
      role="toolbar"
      ariaLabel={t('Photos')}
      gapPx={8}
      align="center"
      style={{
        layout: {
          height: px(HEADER),
          padding: insets(0, 12, 0, aside ? 12 : WINDOW_LIGHTS_INSET),
          flexShrink: 0,
        },
        border: {
          width: 0,
          style: 'solid',
          color: transparentColor,
          sides: { bottom: { width: 1, color: colorToken('separator') } },
        },
      }}
    >
      {!aside && buttons}
      {(!aside || open) && (
        <ViewerPill>
          {!aside && <ViewerTool label={t('Show Sidebar')} icon="panel-left" onPress={onAside} />}
          {open && (
            <ViewerTool label={t('Back')} icon="chevron-left" onPress={() => session.open(null)} />
          )}
        </ViewerPill>
      )}
      <Box style={{ layout: { minWidth: px(0), flexGrow: 1, flexShrink: 1 } }}>
        <Text size={14} weight={700} style={{ typography: { truncate: true } }}>
          {name}
        </Text>
        {more !== '' && (
          <Text size={11} tone="secondary" style={{ typography: { truncate: true } }}>
            {more}
          </Text>
        )}
      </Box>

      {grid && width >= 700 && (
        <Row align="center" gapPx={6}>
          <Slider
            size="sm"
            aria-label={t('Size of Photos')}
            min={TILES.min}
            max={TILES.max}
            value={tile}
            onChange={(value) => session.set({ tile: Math.round(value) })}
            style={{ layout: { width: px(92) } }}
          />
        </Row>
      )}
      {grid && width >= 560 && (
        <ViewerPill>
          <ViewerTool
            label={square ? t('Show Whole Photos') : t('Show Squares')}
            icon={square ? PHOTO_ICONS.shapes : PHOTO_ICONS.squares}
            onPress={() => session.set({ square: !square })}
          />
        </ViewerPill>
      )}

      {drmActive && (
        <Row align="center" gapPx={4}>
          <KgxIcon name="shield" size={13} color={colorToken('accent')} />
          <Text size={11} weight={600} tone="accent">
            {t('DRM Protected')}
          </Text>
        </Row>
      )}
      {!deleted && (
        <ViewerPill>
          <ViewerTool
            label={loved ? t('Remove from Favorites') : t('Add to Favorites')}
            icon={loved ? PHOTO_ICONS.hearted : PHOTO_ICONS.heart}
            disabled={none}
            onPress={() => session.toggleFavorite(...ids)}
          />
          {width >= 520 && (
            <ViewerTool
              label={t('Rotate Left')}
              icon="rotate-left"
              disabled={!picked.some(({ mediaType }) => mediaType === 'image')}
              onPress={() => rotate(session, ids)}
            />
          )}
          {!hiddenMode && width >= 620 && (
            <MenuTool
              label={t('Add to Album')}
              icon={PHOTO_ICONS.album}
              disabled={none}
              items={[
                {
                  label: t('New Album…'),
                  onSelect: () => session.set({ albumSheet: { id: null, smart: false } }),
                },
                ...albums
                  .filter(({ rules }) => rules === undefined)
                  .map((album) => ({
                    label: album.name,
                    onSelect: () => putInto(session, album, ids),
                  })),
              ]}
            />
          )}
          {!hiddenMode && width >= 580 && (
            <ViewerTool
              label={t('Share')}
              icon="share"
              disabled={none}
              onPress={() => void sharePhotos(session, picked)}
            />
          )}
          {!hiddenMode && !open && width >= 660 && (
            <ViewerTool
              label={t('Slideshow')}
              icon="play"
              disabled={count === 0}
              onPress={() =>
                session.set({ slideshow: none ? session.shown().map(({ id }) => id) : ids })
              }
            />
          )}
          {width >= 540 && (
            <ViewerTool
              label={t('Delete')}
              icon="trash"
              disabled={none}
              onPress={() => session.remove(ids)}
            />
          )}
          <MenuTool
            label={t('More')}
            icon="more-horizontal"
            items={photoMenu(session, picked, t)}
          />
        </ViewerPill>
      )}
      {deleted && (
        <ViewerPill>
          <ViewerTool
            label={t('Recover')}
            icon="undo"
            disabled={none}
            onPress={() => session.restore(ids)}
          />
          <ViewerTool
            label={count > 0 && none ? t('Delete All…') : t('Delete Permanently…')}
            icon="trash"
            disabled={count === 0}
            onPress={() =>
              session.set({ erasing: none ? session.shown().map(({ id }) => id) : ids })
            }
          />
        </ViewerPill>
      )}
      <ViewerPill>
        <ViewerTool
          label={t('Info')}
          icon="info"
          on={info}
          onPress={() => session.set({ info: !info })}
        />
        {open && (
          <ViewerTool
            label={t('Edit')}
            icon="sliders"
            disabled={open.mediaType !== 'image' || deleted}
            onPress={() => session.startEditing()}
          />
        )}
      </ViewerPill>
      {!open && width >= 480 && (
        <Input
          clearable
          size="sm"
          aria-label={t('Search photos')}
          placeholder={t('Search')}
          icon={<KgxIcon name="search" size={13} />}
          value={state.query}
          onChange={(query) => session.set({ query })}
          style={{ layout: { width: px(width >= 760 ? 160 : 110) } }}
        />
      )}
    </Row>
  );
}
