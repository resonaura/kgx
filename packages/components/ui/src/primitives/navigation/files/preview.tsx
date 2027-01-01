/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  px,
  insets,
  pct,
  rgba,
  SolidMaterial,
  transparentColor,
  type ColorValue,
} from '@kgx/ir';
import { Box, Pressable, Row, ScrollView, Stack, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import type { SemanticIconName } from '../../icons/types.js';
import { normalizeSystemIcon } from '../../layout/style-context.js';
import { readToken } from '@kgx/theme';
import { FolderEngraving, FolderIcon } from './folder.js';
import { useKgxUi } from '../../context.js';
import { resolveWindowColors } from '../../../tokens/window.js';
import { buttonInk, inkOn } from '../../kit/button/contrast.js';
import {
  folderTint,
  tagColorsFor,
  fileKind,
  formatSize,
  itemCount,
  formatDate,
  type FileItem,
} from './model.js';
import { useSay, useUiLanguage } from '../../provider/language.js';

export function FileTagDots({
  item,
  active,
  trailing,
}: {
  item: FileItem;
  active?: boolean;
  trailing?: boolean;
}) {
  const colors = tagColorsFor(item);
  if (!colors.length) return null;
  const ring = active ? rgba(255, 255, 255) : colorToken('textSecondary');
  return (
    <Row
      ariaLabel={item.tags?.join(', ')}
      gapPx={0}
      style={{ layout: { flexShrink: 0, margin: insets(0, trailing ? 7 : 0, 0, 0) } }}
    >
      {colors.map((color, i) => (
        <Box
          key={i}
          dataKind="file-tag"
          style={{
            layout: {
              width: px(10),
              height: px(10),
              flexShrink: 0,
              margin: insets(0, 0, 0, i ? -3 : 0),
            },
            corners: corners(5, 'round'),
            material: new SolidMaterial(color ?? transparentColor),
            border: {
              width: active || !color ? 1 : 0.5,
              style: 'solid',
              color: active || !color ? ring : colorToken('textPrimary', 0.12),
            },
          }}
        />
      ))}
    </Row>
  );
}

function PreviewTags({ item, onTag }: { item: FileItem; onTag?: (item: FileItem) => void }) {
  const t = useSay();
  const { theme } = useKgxUi();
  const colors = tagColorsFor(item);
  return (
    <Row
      wrap
      gapPx={6}
      align="start"
      style={{
        layout: { minHeight: px(34), padding: insets(4) },
        material: new SolidMaterial(colorToken('textPrimary', 0.045)),
      }}
    >
      {item.tags?.map((name, i) => {
        const color = colors[i] ?? colorToken('selectionHighlight');
        return (
          <Box
            key={name}
            dataKind="file-tag-label"
            style={{
              layout: { padding: insets(1, 4) },
              corners: corners(3),
              material: new SolidMaterial(color),
            }}
          >
            <Text size={11} weight={500} style={{ typography: { color: buttonInk(color, theme) } }}>
              {name}
            </Text>
          </Box>
        );
      })}
      {onTag ? (
        <Pressable
          ariaLabel={t('Add Tag')}
          onActivate={() => onTag(item)}
          style={{
            layout: { padding: insets(1, 3) },
            material: new SolidMaterial(transparentColor),
          }}
        >
          <Text
            size={11}
            weight={500}
            style={{
              typography: {
                color: resolveWindowColors(theme).link,
              },
            }}
          >
            {t('Add Tag')}
          </Text>
        </Pressable>
      ) : !item.tags?.length ? (
        <Text tone="secondary" size={12}>
          {t('No tags')}
        </Text>
      ) : null}
    </Row>
  );
}

const ENGRAVED_FOLDERS: Readonly<Record<string, SemanticIconName>> = {
  desktop: 'monitor', documents: 'file', downloads: 'download', pictures: 'image',
  photos: 'image', music: 'music', movies: 'film', videos: 'film',
  applications: 'app-window', public: 'users', developer: 'terminal',
  'icloud drive': 'cloud', library: 'book-open',
};

function folderEngravingOf(name: string): SemanticIconName | undefined {
  return ENGRAVED_FOLDERS[name.trim().toLowerCase()];
}

function fileIconSpec(name: string): { readonly icon: SemanticIconName; readonly tone: ColorValue } {
  const lower = name.toLowerCase();
  if (/\.(mp3|m4a|wav|flac|ogg|opus|aac|aiff?)$/.test(lower))
    return { icon: 'music', tone: colorToken('hueRose') };
  if (/\.(mp4|mov|mkv|webm|avi|m4v|ogv)$/.test(lower))
    return { icon: 'film', tone: colorToken('hueViolet') };
  if (/\.(png|jpe?g|webp|gif|svg|bmp|avif|heic|heif|ico|icns|tiff?|psd)$/.test(lower))
    return { icon: 'image', tone: colorToken('hueTeal') };
  if (/\.(zip|tar|gz|tgz|bz2|xz|zst|7z|rar|dmg|iso|pkg|deb|rpm)$/.test(lower))
    return { icon: 'archive', tone: colorToken('hueOrange') };
  if (/\.(tsx?|jsx?|mjs|cjs|rs|py|go|c|h|cpp|hpp|java|kt|swift|rb|php|sh|zsh|bash|sql|css|scss|html?|xml|jsonc?|ya?ml|toml|wgsl|glsl)$/.test(lower))
    return { icon: 'terminal', tone: colorToken('hueBlue') };
  if (/\.(csv|tsv|xlsx?|ods|numbers)$/.test(lower))
    return { icon: 'table', tone: colorToken('hueGreen') };
  if (/\.(pptx?|odp|key)$/.test(lower))
    return { icon: 'layers', tone: colorToken('hueOrange') };
  if (/\.(ttf|otf|woff2?|ttc)$/.test(lower))
    return { icon: 'paintbrush', tone: colorToken('hueViolet') };
  if (/\.(pdf|docx?|odt|rtf|md|markdown|txt|log)$/.test(lower))
    return { icon: 'book-open', tone: colorToken('hueBlue') };
  if (/\.(app|appimage|exe|bin|elf|so|dylib)$/.test(lower))
    return { icon: 'package', tone: colorToken('hueViolet') };
  return { icon: 'file', tone: colorToken('textSecondary') };
}

/** Crisp macOS-style circular pie/ring progress SVG for iCloud sync and download badges. */
export function CloudPieIcon({
  progress,
  size = 13,
  color = colorToken('textSecondary'),
}: {
  readonly progress: number;
  readonly size?: number;
  readonly color?: ColorValue;
}): React.ReactElement {
  const clamped = Math.max(0.05, Math.min(1, progress));
  const r = 5;
  const angle = clamped * Math.PI * 2 - Math.PI / 2;
  const x = 8 + r * Math.cos(angle);
  const y = 8 + r * Math.sin(angle);
  const large = clamped > 0.5 ? 1 : 0;
  const slice =
    clamped >= 0.999
      ? '<circle cx="8" cy="8" r="5" fill="currentColor"/>'
      : `<path d="M8 8 L8 3 A5 5 0 ${large} 1 ${x.toFixed(2)} ${y.toFixed(2)} Z" fill="currentColor"/>`;
  return (
    <KgxIcon
      icon={{
        width: 16,
        height: 16,
        body: `<circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.35" opacity="0.65"/>${slice}`,
      }}
      size={size}
      color={color}
    />
  );
}

const CLOUD_DOWN_ICON = {
  width: 16,
  height: 16,
  body: '<path d="M4.5 11.5h-1a2.5 2.5 0 0 1-.4-4.96A4 4 0 0 1 11 5.5a3 3 0 0 1 .5 5.96" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/><path d="M8 7.5v5.2m0 0-1.8-1.8M8 12.7l1.8-1.8" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>',
} as const;

export function CloudStatusBadge({
  item,
  active,
  size = 13,
}: {
  readonly item: FileItem;
  readonly active?: boolean;
  readonly size?: number;
}): React.ReactElement | null {
  const { theme } = useKgxUi();
  if (!item.cloudStatus) return null;
  const color = active
    ? inkOn(resolveWindowColors(theme).selection, theme)
    : colorToken('textSecondary');
  if (item.cloudStatus === 'downloading' || item.cloudStatus === 'uploading') {
    return (
      <Box dataKind="cloud-status" style={{ layout: { flexShrink: 0 } }}>
        <CloudPieIcon progress={item.cloudProgress ?? 0.35} size={size} color={color} />
      </Box>
    );
  }
  if (item.cloudStatus === 'cloud') {
    return (
      <Box dataKind="cloud-status" style={{ layout: { flexShrink: 0 } }}>
        <KgxIcon icon={CLOUD_DOWN_ICON} size={size} color={color} />
      </Box>
    );
  }
  if (item.cloudStatus === 'pinned') {
    return (
      <Box dataKind="cloud-status" style={{ layout: { flexShrink: 0 } }}>
        <KgxIcon name="pin" size={size - 2} color={active ? color : colorToken('accent')} />
      </Box>
    );
  }
  return null;
}

export function FileIcon({
  item,
  size,
  selected,
}: {
  readonly item: FileItem;
  readonly size: number;
  readonly selected?: boolean;
}) {
  const { theme, design } = useKgxUi();
  const desktop = design && readToken(design.resolved.tokens, 'desktop.folder');
  const colors = resolveWindowColors(theme);
  const tint = folderTint(item) ?? (selected ? colors.selectedIcon : colors.folder);
  const ink = selected ? inkOn(colors.selection, theme) : colorToken('textSecondary');
  if (item.icon !== undefined) {
    if (typeof item.icon === 'function') return <>{item.icon(size)}</>;
    return (
      <KgxIcon
        icon={normalizeSystemIcon(item.icon)}
        size={size}
        color={item.children ? tint : (item.color ?? ink)}
      />
    );
  }
  if (item.children) {
    const badgeSize = size * 0.44;
    const engraved = item.badge ?? folderEngravingOf(item.name);
    const badgeNode =
      engraved === undefined ? undefined : typeof engraved === 'function' ? (
        engraved(badgeSize)
      ) : (
        <FolderEngraving icon={normalizeSystemIcon(engraved)} size={badgeSize} />
      );
    return (
      <FolderIcon
        size={size}
        color={desktop ? folderTint(item) : tint}
        filled={(item.childCount ?? item.children.length) > 0}
      >
        {badgeNode}
      </FolderIcon>
    );
  }
  const spec = fileIconSpec(item.name);
  return <KgxIcon name={spec.icon} size={size} color={selected ? ink : (item.color ?? spec.tone)} />;
}

export function FilePreview({
  item,
  compact = false,
  onTag,
  size = 148,
  children,
}: {
  readonly item: FileItem;
  readonly compact?: boolean;
  readonly onTag?: (item: FileItem) => void;
  readonly size?: number;
  readonly children?: React.ReactNode;
}) {
  const language = useUiLanguage();
  const t = language.say;
  const information = {
    ...(item.created !== undefined ? { [t('Created')]: formatDate(item.created, language) } : {}),
    ...(item.modified !== undefined
      ? { [t('Modified')]: formatDate(item.modified, language) }
      : {}),
    ...(item.opened !== undefined ? { [t('Last opened')]: formatDate(item.opened, language) } : {}),
    ...item.info,
  };
  const title = (
    <Stack gapPx={2} style={{ layout: { minWidth: px(0), flexShrink: 1 } }}>
      <Text size={14} weight={600} style={{ typography: { truncate: true } }}>
        {item.name}
      </Text>
      <Text tone="secondary" size={12} style={{ typography: { truncate: true } }}>
        {t(fileKind(item))}
        {item.size !== undefined
          ? ' – ' + formatSize(item.size, language)
          : item.children
            ? ' – ' + itemCount(item.childCount ?? item.children.length, language)
            : ''}
      </Text>
    </Stack>
  );
  return (
    <ScrollView
      ariaLabel={t('File preview')}
      style={{
        layout: {
          minWidth: px(0),
          flexGrow: 1,
          minHeight: px(0),
          height: pct(100),
          padding: insets(18, 12),
        },
      }}
    >
      <Stack gapPx={16}>
        {compact ? (
          <Row gapPx={12}>
            <FileIcon item={item} size={44} />
            {title}
          </Row>
        ) : (
          <>
            <Row justify="center">
              <FileIcon item={item} size={size} />
            </Row>
            {title}
          </>
        )}
        {Object.keys(information).length > 0 && (
          <Stack gapPx={0}>
            <Text size={13} weight={600}>
              {t('Information')}
            </Text>
            {Object.entries(information).map(([key, value]) => (
              <Row
                justify="between"
                key={key}
                style={{
                  layout: { minHeight: px(24) },
                  border: {
                    width: 0,
                    style: 'solid',
                    color: transparentColor,
                    sides: { bottom: { width: 0.5, color: colorToken('separator') } },
                  },
                }}
              >
                <Text tone="secondary" size={11}>
                  {key}
                </Text>
                <Text
                  size={11}
                  weight={500}
                  style={{
                    layout: { minWidth: px(0), flexShrink: 1 },
                    typography: { truncate: true },
                  }}
                >
                  {value}
                </Text>
              </Row>
            ))}
          </Stack>
        )}
        <Stack gapPx={5}>
          <Text size={13} weight={600}>
            {t('Tags')}
          </Text>
          <PreviewTags item={item} onTag={onTag} />
        </Stack>
        {children}
      </Stack>
    </ScrollView>
  );
}

export function FilePathBar({
  items,
  onOpen,
  status,
  children,
}: {
  readonly items: readonly FileItem[];
  /** Stands after everything, such as a slider. */
  readonly children?: React.ReactNode;
  readonly onOpen?: (item: FileItem) => void;
  /** Stands at the end: how many entries there are. */
  readonly status?: string;
}) {
  const t = useSay();
  const { theme } = useKgxUi();
  const colors = resolveWindowColors(theme);
  return (
    <Row
      ariaLabel={t('Path')}
      gapPx={3}
      style={{
        layout: { height: px(28), padding: insets(0, 12), overflow: 'hidden', flexShrink: 0 },
        material: new SolidMaterial(colors.inspector),
        border: {
          width: 0,
          style: 'solid',
          color: transparentColor,
          sides: { top: { width: 0.5, color: colorToken('separator') } },
        },
      }}
    >
      {items.map((item, i) => (
        <React.Fragment key={item.id}>
          {i > 0 && <KgxIcon name="chevron-right" size={10} color={colorToken('textMuted')} />}
          <Pressable
            ariaLabel={item.name}
            onActivate={() => onOpen?.(item)}
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                gap: px(5),
                padding: insets(1, 2),
                minWidth: px(0),
                alignItems: 'center',
                flexShrink: 1,
              },
              corners: corners(4),
              material: new SolidMaterial(transparentColor),
              states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
            }}
          >
            <FileIcon item={item} size={12} />
            <Text
              size={11}
              tone="secondary"
              style={{ layout: { minWidth: px(0), flexShrink: 1 }, typography: { truncate: true } }}
            >
              {item.name}
            </Text>
          </Pressable>
        </React.Fragment>
      ))}
      {status !== undefined && (
        <Text
          size={11}
          tone="muted"
          role="status"
          style={{
            layout: { flexGrow: 1, flexShrink: 0, padding: insets(0, 0, 0, 12) },
            typography: { align: 'right' },
          }}
        >
          {status}
        </Text>
      )}
      {children}
    </Row>
  );
}
