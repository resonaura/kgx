/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { colorToken, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import { AppIcon } from '@kgx/shell';
import { Box, Input, KgxIcon, Pressable, Row, ScrollView, Stack, Text } from '@kgx/ui';
import { useApps, useShell } from '../../view/context.js';
import {
  defaultWidgetConfig,
  WIDGET_FAMILY_METRICS,
  type WidgetConfig,
  type WidgetFamily,
  type WidgetProvider,
  type WidgetSelectField,
} from '../sdk/types.js';
import { WidgetCard } from './card.js';
import { useLocalize, useTranslation } from '../../locale/i18n.js';

export interface GalleryCategory {
  readonly appId: string;
  readonly appName: string;
}

/** Left category sidebar inside the Edit Widgets gallery with live search + app list. */
export const GallerySidebar = React.memo(function GallerySidebar({
  query,
  onQueryChange,
  selectedApp,
  onSelectApp,
  categories,
}: {
  readonly query: string;
  readonly onQueryChange: (value: string) => void;
  readonly selectedApp: string;
  readonly onSelectApp: (appId: string) => void;
  readonly categories: readonly GalleryCategory[];
}): React.ReactElement {
  const t = useTranslation();
  const apps = useApps();
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          width: px(224),
          height: pct(100),
          padding: insets(14, 10),
          gap: px(10),
          flexShrink: 0,
        },
        border: {
          width: 0,
          style: 'solid',
          color: rgba(0, 0, 0, 0),
          sides: { right: { width: 1, color: colorToken('borderSubtle') } },
        },
      }}
    >
      <Input
        clearable
        aria-label={t('Search widgets')}
        placeholder={t('Search Widgets')}
        icon={<KgxIcon name="search" size={13} />}
        value={query}
        onChange={onQueryChange}
      />
      <ScrollView
        ariaLabel={t('Widget Categories')}
        style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
      >
        <Stack gapPx={3} align="stretch">
          <Pressable
            ariaLabel={t('All Widgets')}
            ariaSelected={selectedApp === 'all'}
            onActivate={() => onSelectApp('all')}
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                gap: px(8),
                height: px(32),
                padding: insets(0, 10),
              },
              corners: corners(9, 'superellipse', 1.4),
              material: new SolidMaterial(
                selectedApp === 'all' ? colorToken('accent', 0.18) : rgba(0, 0, 0, 0),
              ),
            }}
          >
            <KgxIcon
              name="layout-grid"
              size={16}
              color={selectedApp === 'all' ? colorToken('accent') : colorToken('textSecondary')}
            />
            <Text
              size={12.5}
              weight={selectedApp === 'all' ? 600 : 500}
              tone={selectedApp === 'all' ? 'accent' : 'primary'}
            >
              {t('All Widgets')}
            </Text>
          </Pressable>

          {categories.map(({ appId, appName }) => {
            const active = selectedApp === appId;
            const appView = apps.of(appId);
            return (
              <Pressable
                key={appId}
                ariaLabel={appName}
                ariaSelected={active}
                onActivate={() => onSelectApp(appId)}
                style={{
                  layout: {
                    display: 'flex',
                    direction: 'row',
                    alignItems: 'center',
                    gap: px(8),
                    height: px(32),
                    padding: insets(0, 10),
                  },
                  corners: corners(9, 'superellipse', 1.4),
                  material: new SolidMaterial(
                    active ? colorToken('accent', 0.18) : rgba(0, 0, 0, 0),
                  ),
                }}
              >
                <AppIcon icon={appView.icon} name={appName} size={20} />
                <Text
                  size={12.5}
                  weight={active ? 600 : 500}
                  tone={active ? 'accent' : 'primary'}
                  style={{ typography: { truncate: true } }}
                >
                  {appName}
                </Text>
              </Pressable>
            );
          })}
        </Stack>
      </ScrollView>
    </Box>
  );
});

const PREVIEW_MAX_WIDTH = 340;
const PREVIEW_MAX_HEIGHT = 205;

function previewScaleOf(family: WidgetFamily): number {
  const m = WIDGET_FAMILY_METRICS[family];
  return Math.min(1, PREVIEW_MAX_WIDTH / m.width, PREVIEW_MAX_HEIGHT / m.height);
}

/** Single widget card preview inside the Edit Widgets gallery with size switcher & green `+` add. */
export const GalleryWidgetItem = React.memo(function GalleryWidgetItem({
  provider,
  target,
  wallpaper,
  dark,
  clear,
  onAdd,
  onStartDrag,
}: {
  readonly provider: WidgetProvider;
  readonly target: 'desktop' | 'notificationCenter';
  readonly wallpaper: string;
  readonly dark: boolean;
  readonly clear: boolean;
  readonly onAdd: (widgetId: string, family: WidgetFamily, config?: WidgetConfig) => void;
  readonly onStartDrag: (
    widgetId: string,
    family: WidgetFamily,
    event: HostSurfacePointerEvent,
    config?: WidgetConfig,
  ) => void;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const shell = useShell();
  const widgetsPort = shell.ports.widgets!;
  const { manifest } = provider;
  const families =
    target === 'notificationCenter'
      ? manifest.supportedFamilies.filter((f) => WIDGET_FAMILY_METRICS[f].allowsNotificationCenter)
      : manifest.supportedFamilies;
  const [selectedFamily, setSelectedFamily] = React.useState<WidgetFamily>(families[0] ?? 'small');
  const [hovered, setHovered] = React.useState(false);

  const styleField = React.useMemo<WidgetSelectField | undefined>(
    () =>
      manifest.configurationSchema?.fields.find(
        (f): f is WidgetSelectField =>
          f.type === 'select' && f.key === 'face' && f.options.length > 1,
      ),
    [manifest.configurationSchema],
  );
  const [selectedStyle, setSelectedStyle] = React.useState<string>(
    styleField?.defaultValue ?? styleField?.options[0]?.value ?? '',
  );

  const family: WidgetFamily = families.includes(selectedFamily)
    ? selectedFamily
    : (families[0] ?? 'small');
  const config = React.useMemo<WidgetConfig>(() => {
    const base = defaultWidgetConfig(manifest.configurationSchema);
    return styleField && selectedStyle ? { ...base, [styleField.key]: selectedStyle } : base;
  }, [manifest.configurationSchema, styleField, selectedStyle]);
  const previewData = React.useMemo(
    () => provider.placeholder(family, config),
    [provider, family, config],
  );

  const styleIdx = styleField
    ? Math.max(
        0,
        styleField.options.findIndex((o) => o.value === selectedStyle),
      )
    : 0;
  const currentStyleLabel = styleField?.options[styleIdx]?.label;
  const cycleStyle = (delta: number): void => {
    if (!styleField) return;
    const nextIdx = (styleIdx + delta + styleField.options.length) % styleField.options.length;
    const next = styleField.options[nextIdx];
    if (next) setSelectedStyle(next.value);
  };

  const metrics = WIDGET_FAMILY_METRICS[family];
  const scale = previewScaleOf(family);
  const boxW = Math.round(metrics.width * scale);
  const boxH = Math.round(metrics.height * scale);
  const cardWidth = Math.max(216, boxW + 24);

  return (
    <Box
      dataKind="gallery-widget-item"
      dataAttrs={{ 'data-widget-id': manifest.id }}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          alignItems: 'center',
          gap: px(10),
          padding: insets(12),
          width: px(cardWidth),
          flexShrink: 0,
        },
        corners: corners(20, 'superellipse', 1.4),
        material: new SolidMaterial(colorToken('textPrimary', hovered ? 0.05 : 0)),
      }}
    >
      <Box
        style={{
          layout: {
            position: 'relative',
            width: px(boxW),
            height: px(boxH),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          },
          cursor: 'grab',
        }}
        onPointerDownEvent={(e) => onStartDrag(manifest.id, family, e, config)}
      >
        <Pressable
          ariaLabel={t('Add {name} ({size})', {
            name: localize(manifest.displayName),
            size: localize(metrics.label),
          })}
          onActivate={() => onAdd(manifest.id, family, config)}
          style={{
            layout: {
              width: px(boxW),
              height: px(boxH),
              padding: insets(0),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            },
            material: new SolidMaterial(rgba(0, 0, 0, 0)),
          }}
        >
          <Box
            style={{
              layout: { width: px(metrics.width), height: px(metrics.height), flexShrink: 0 },
              ...(scale < 1 ? { transform: { scale } } : {}),
            }}
          >
            <WidgetCard
              port={widgetsPort}
              provider={provider}
              instanceId={`preview:${manifest.id}:${family}`}
              family={family}
              surface="gallery"
              config={config}
              data={previewData}
              width={metrics.width}
              height={metrics.height}
              renderingMode="fullColor"
              wallpaper={wallpaper}
              dark={dark}
              clear={clear}
              editMode={false}
              onOpenApp={() => undefined}
            />
          </Box>
        </Pressable>

        {hovered && (
          <Box
            motion={{
              initial: { opacity: 0, scale: 0.7 },
              animate: { opacity: 1, scale: 1 },
              durationMs: 140,
              ease: 'easeOut',
            }}
            style={{
              layout: { position: 'absolute', inset: { left: px(-8), top: px(-8) }, zIndex: 10 },
            }}
          >
            <Pressable
              ariaLabel={t('Quick add {name}', { name: localize(manifest.displayName) })}
              dataKind="gallery-add-badge"
              stopPropagation
              onActivate={() => onAdd(manifest.id, family, config)}
              style={{
                layout: {
                  width: px(26),
                  height: px(26),
                  padding: insets(0),
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                },
                corners: corners(13, 'round'),
                material: new SolidMaterial(rgba(48, 209, 88, 0.96)),
                shadows: [{ offsetX: 0, offsetY: 2, blurRadius: 8, color: colorToken('shadow') }],
              }}
            >
              <KgxIcon name="plus" size={14} strokeWidth={2.8} color={rgba(255, 255, 255)} />
            </Pressable>
          </Box>
        )}
      </Box>

      <Stack gapPx={3} align="center" style={{ layout: { width: pct(100) } }}>
        <Text size={13} weight={600} tone="primary">
          {localize(manifest.displayName)}
        </Text>
        <Text size={11.5} tone="secondary" style={{ typography: { align: 'center', maxLines: 2 } }}>
          {localize(manifest.description)}
        </Text>
      </Stack>

      {styleField && currentStyleLabel && (
        <Row
          gapPx={6}
          align="center"
          style={{
            layout: { padding: insets(2, 6) },
            corners: corners(10, 'superellipse', 1.4),
            material: new SolidMaterial(colorToken('textPrimary', 0.08)),
          }}
        >
          <Pressable
            ariaLabel={t('Previous {name}', { name: localize(styleField.label) })}
            onActivate={() => cycleStyle(-1)}
            style={{
              layout: {
                width: px(20),
                height: px(20),
                padding: insets(0),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              },
              material: new SolidMaterial(rgba(0, 0, 0, 0)),
            }}
          >
            <KgxIcon name="chevron-left" size={12} color={colorToken('textSecondary')} />
          </Pressable>
          <Text
            size={11}
            weight={600}
            tone="primary"
            style={{
              layout: { minWidth: px(112) },
              typography: { align: 'center', truncate: true },
            }}
          >
            {currentStyleLabel}
          </Text>
          <Pressable
            ariaLabel={t('Next {name}', { name: localize(styleField.label) })}
            onActivate={() => cycleStyle(1)}
            style={{
              layout: {
                width: px(20),
                height: px(20),
                padding: insets(0),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              },
              material: new SolidMaterial(rgba(0, 0, 0, 0)),
            }}
          >
            <KgxIcon name="chevron-right" size={12} color={colorToken('textSecondary')} />
          </Pressable>
        </Row>
      )}

      {families.length > 1 && (
        <Row
          gapPx={4}
          style={{
            layout: { padding: insets(3) },
            corners: corners(10, 'superellipse', 1.4),
            material: new SolidMaterial(colorToken('textPrimary', 0.08)),
          }}
        >
          {families.map((size) => {
            const active = size === family;
            return (
              <Pressable
                key={size}
                ariaLabel={t('{size} size for {name}', {
                  size: localize(WIDGET_FAMILY_METRICS[size].label),
                  name: localize(manifest.displayName),
                })}
                ariaPressed={active}
                onActivate={() => setSelectedFamily(size)}
                style={{
                  layout: {
                    minWidth: px(28),
                    height: px(22),
                    padding: insets(0, 8),
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  },
                  corners: corners(7, 'superellipse', 1.4),
                  material: new SolidMaterial(active ? colorToken('surface') : rgba(0, 0, 0, 0)),
                }}
              >
                <Text size={11} weight={active ? 700 : 500} tone={active ? 'primary' : 'secondary'}>
                  {WIDGET_FAMILY_METRICS[size].shortLabel}
                </Text>
              </Pressable>
            );
          })}
        </Row>
      )}
    </Box>
  );
});
