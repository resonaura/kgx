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
} from '@kgx/ir';
import { Box, Pressable, Row, ScrollView, Stack, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import { normalizeSystemIcon } from '../../layout/style-context.js';
import { readToken } from '@kgx/theme';
import { FolderIcon } from './folder.js';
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
    const badgeSize = size * 0.43;
    const badgeNode =
      item.badge === undefined ? undefined : typeof item.badge === 'function' ? (
        item.badge(badgeSize)
      ) : (
        <KgxIcon
          icon={normalizeSystemIcon(item.badge)}
          size={badgeSize}
          color={rgba(0, 0, 0, 0.3)}
        />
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
  return <KgxIcon name="file" size={size} color={ink} />;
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
