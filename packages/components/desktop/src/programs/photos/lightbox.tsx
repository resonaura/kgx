/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useSystemTimeLocale, formatMoment } from '../../locale/system.js';
import * as React from 'react';
import { colorToken, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, Button, Image, KgxIcon, Pressable, Text } from '@kgx/ui';
import type { DedupMatchReason, PhotoSourceKind, UnifiedPhoto } from '../sync/index.js';
import type { PhotosSession } from './session.js';
import { useTranslation } from '../../locale/i18n.js';

const SOURCE_LABELS: Readonly<Record<PhotoSourceKind, string>> = {
  local: 'On Disk',
  immich: 'Immich',
  icloud: 'iCloud',
};

const REASON_LABELS: Readonly<Record<DedupMatchReason, string>> = {
  checksum: 'Exact checksum match',
  'filename-time-dims': 'Filename + capture time + resolution',
  'exif-time-dims': 'EXIF camera + capture time + resolution',
};

const formatSize = (bytes: number | undefined): string => {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export function PhotoLightbox({
  session,
  photos,
  photo,
  onClose,
}: {
  readonly session: PhotosSession;
  readonly photos: readonly UnifiedPhoto[];
  readonly photo: UnifiedPhoto;
  readonly onClose: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const index = photos.findIndex((p) => p.id === photo.id);
  const [resolvedUrl, setResolvedUrl] = React.useState<string | undefined>(
    photo.primaryOriginalUrl ?? photo.primaryThumbnailUrl,
  );

  React.useEffect(() => {
    setResolvedUrl(photo.primaryOriginalUrl ?? photo.primaryThumbnailUrl);
    if (!photo.localPath && photo.sources.includes('immich')) {
      let alive = true;
      void session.resolveImmichThumbnail(photo).then((url) => {
        if (alive && url) setResolvedUrl(url);
      });
      return () => {
        alive = false;
      };
    }
    return undefined;
  }, [photo, session]);

  const step = (delta: -1 | 1): void => {
    if (photos.length <= 1 || index < 0) return;
    const next = photos[(index + delta + photos.length) % photos.length];
    if (next) session.set({ selectedId: next.id });
  };

  return (
    <Box
      role="dialog"
      ariaLabel={photo.filename}
      dataKind="photos-lightbox"
      motion={{
        initial: { opacity: 0, scale: 0.97 },
        animate: { opacity: 1, scale: 1 },
        durationMs: 180,
        ease: 'easeOut',
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
        else if (e.key === 'ArrowLeft') step(-1);
        else if (e.key === 'ArrowRight') step(1);
      }}
      style={{
        layout: {
          position: 'absolute',
          inset: insets(0),
          display: 'flex',
          direction: 'column',
          zIndex: 20,
        },
        material: new SolidMaterial(colorToken('surface')),
      }}
    >
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'between',
            height: px(46),
            padding: insets(0, 14),
            flexShrink: 0,
          },
          border: {
            width: 0,
            style: 'solid',
            color: rgba(0, 0, 0, 0),
            sides: { bottom: { width: 1, color: colorToken('borderSubtle') } },
          },
        }}
      >
        <Box
          style={{
            layout: { display: 'flex', direction: 'row', alignItems: 'center', gap: px(8) },
          }}
        >
          <Button size="sm" onClick={onClose}>
            {t('Back')}
          </Button>
          <Text size={13} weight={600} tone="primary">
            {photo.filename}
          </Text>
          {photo.sources.map((src) => (
            <Box
              key={src}
              style={{
                layout: { padding: insets(2, 7) },
                corners: corners(5, 'superellipse', 1.4),
                material: new SolidMaterial(
                  src === 'immich'
                    ? colorToken('hueBlue', 0.18)
                    : src === 'icloud'
                      ? colorToken('hueViolet', 0.18)
                      : colorToken('hueGreen', 0.18),
                ),
              }}
            >
              <Text size={10.5} weight={600} tone="primary">
                {SOURCE_LABELS[src]}
              </Text>
            </Box>
          ))}
        </Box>
        <Box
          style={{
            layout: { display: 'flex', direction: 'row', alignItems: 'center', gap: px(6) },
          }}
        >
          <Pressable
            ariaLabel={photo.favorite ? t('Remove from Favorites') : t('Add to Favorites')}
            onActivate={() => session.toggleFavorite(photo.id)}
            style={{
              layout: {
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: px(30),
                height: px(28),
              },
              corners: corners(7, 'superellipse', 1.4),
              material: new SolidMaterial(
                photo.favorite ? colorToken('hueRose', 0.18) : colorToken('textPrimary', 0.06),
              ),
            }}
          >
            <KgxIcon
              name="star"
              size={14}
              color={photo.favorite ? colorToken('hueYellow') : colorToken('textSecondary')}
            />
          </Pressable>
          {session.canOpenInViewer(photo) && (
            <Button size="sm" onClick={() => session.openInViewer(photo)}>
              {t('Open in Viewer')}
            </Button>
          )}
        </Box>
      </Box>

      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            flexGrow: 1,
            minHeight: px(0),
            padding: insets(16),
            position: 'relative',
          },
          material: new SolidMaterial(colorToken('surfaceSecondary', 0.35)),
        }}
      >
        {photos.length > 1 && (
          <Pressable
            ariaLabel={t('Previous photo')}
            onActivate={() => step(-1)}
            style={{
              layout: {
                position: 'absolute',
                inset: { left: px(14) },
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: px(34),
                height: px(34),
              },
              corners: corners(17, 'round'),
              material: new SolidMaterial(colorToken('surface', 0.85)),
            }}
          >
            <KgxIcon name="chevron-left" size={16} color={colorToken('textPrimary')} />
          </Pressable>
        )}

        {resolvedUrl ? (
          <Image
            src={resolvedUrl}
            alt={photo.filename}
            objectFit="contain"
            style={{ layout: { width: pct(88), height: pct(92) } }}
          />
        ) : (
          <Box
            style={{
              layout: {
                display: 'flex',
                direction: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: px(8),
                padding: insets(28),
              },
              corners: corners(12, 'superellipse', 1.4),
              material: new SolidMaterial(colorToken('surface')),
            }}
          >
            <KgxIcon name="image" size={32} color={colorToken('textMuted')} />
            <Text size={13} tone="secondary">
              {photo.filename}
            </Text>
          </Box>
        )}

        {photos.length > 1 && (
          <Pressable
            ariaLabel={t('Next photo')}
            onActivate={() => step(1)}
            style={{
              layout: {
                position: 'absolute',
                inset: { right: px(14) },
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: px(34),
                height: px(34),
              },
              corners: corners(17, 'round'),
              material: new SolidMaterial(colorToken('surface', 0.85)),
            }}
          >
            <KgxIcon name="chevron-right" size={16} color={colorToken('textPrimary')} />
          </Pressable>
        )}
      </Box>

      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'between',
            gap: px(12),
            padding: insets(8, 16),
            flexShrink: 0,
            wrap: 'wrap',
          },
          border: {
            width: 0,
            style: 'solid',
            color: rgba(0, 0, 0, 0),
            sides: { top: { width: 1, color: colorToken('borderSubtle') } },
          },
        }}
      >
        <Text size={11.5} tone="secondary">
          {[
            formatMoment(system, photo.takenAt, {
              dateStyle: 'medium',
              timeStyle: 'short',
            }),
            photo.width && photo.height ? `${photo.width}×${photo.height}` : '',
            formatSize(photo.fileSize),
            photo.cameraModel ?? photo.cameraMake ?? '',
            photo.locationLabel ?? '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {photo.matchReasons.length > 0 && (
          <Text size={11} tone="accent">
            {t('Deduplicated ({count} copies): {sources}', {
              count: photo.refs.length,
              sources: photo.matchReasons.map((r) => REASON_LABELS[r]).join(', '),
            })}
          </Text>
        )}
      </Box>
    </Box>
  );
}
