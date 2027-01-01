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
  type ColorValue,
} from '@kgx/ir';
import { Box, ContextMenu, Glass, KgxIcon, Pressable, useKgxUi, type MenuEntry } from '@kgx/ui';
import { wallpaperWash } from '../../core/wallpapers.js';
import type { WidgetInstance, WidgetsPort } from '../core/store.js';
import {
  WIDGET_CORNER_RADIUS,
  WIDGET_FAMILY_METRICS,
  WIDGET_GRAPHIC_PADDING,
  WIDGET_STANDARD_PADDING,
  type WidgetConfig,
  type WidgetFamily,
  type WidgetProvider,
  type WidgetRenderingMode,
  type WidgetStyleMode,
  type WidgetSurface,
} from '../sdk/types.js';
import { WidgetErrorBoundary } from './controls.js';
import { useLocalize, useTranslation } from '../../locale/i18n.js';

/**
 * Resolves effective monochrome vs. fullColor rendering mode for desktop dimming rules:
 * - `fullColor`: always full color
 * - `monochrome`: always wallpaper-tinted monochrome
 * - `automatic`: full color when desktop is focused (or in NC/gallery), smoothly dims to
 *   wallpaper-tinted monochrome when any app window is focused (unless `prefersFullColor` and unobscured).
 */
export function resolveWidgetRenderingMode(params: {
  readonly style: WidgetStyleMode;
  readonly surface: WidgetSurface;
  readonly desktopFocused: boolean;
  readonly editMode: boolean;
  readonly prefersFullColor?: boolean;
}): WidgetRenderingMode {
  if (params.surface !== 'desktop' || params.editMode) return 'fullColor';
  if (params.style === 'fullColor') return 'fullColor';
  if (params.style === 'monochrome') return 'monochrome';
  if (params.desktopFocused) return 'fullColor';
  return params.prefersFullColor ? 'fullColor' : 'monochrome';
}

export interface WidgetCardProps {
  readonly port: WidgetsPort;
  readonly provider: WidgetProvider;
  readonly instanceId: string;
  readonly family: WidgetFamily;
  readonly surface: WidgetSurface;
  readonly config: WidgetConfig;
  readonly data: unknown;
  readonly width: number;
  readonly height: number;
  readonly renderingMode: WidgetRenderingMode;
  readonly clear?: boolean;
  readonly wallpaper: string;
  readonly dark: boolean;
  readonly editMode: boolean;
  readonly dragging?: boolean;
  readonly removing?: boolean;
  readonly onOpenApp: (appId: string, uri?: string) => void;
  readonly onEditConfig?: () => void;
  readonly onResize?: (family: WidgetFamily) => void;
  readonly onRemove?: () => void;
  readonly onMoveSurface?: () => void;
  readonly surfaceMoveLabel?: string;
}

function parseHexTint(hex: string, alpha: number): ColorValue {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return rgba(220, 228, 240, alpha);
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return rgba(220, 228, 240, alpha);
  return rgba(r, g, b, alpha);
}
function WidgetRenderSlot({
  provider,
  context,
}: {
  readonly provider: WidgetProvider;
  readonly context: Parameters<WidgetProvider['render']>[0];
}): React.ReactNode {
  return provider.render(context);
}

/**
 * Renders one widget inside a continuous squircle frame:
 * - Full-color widgets use crisp opaque/vibrant surfaces with edge-to-edge bleed support.
 * - Monochrome widgets transition into translucent wallpaper-tinted frosted glass.
 */
export const WidgetCard = React.memo(function WidgetCard({
  port,
  provider,
  instanceId,
  family,
  surface,
  config,
  data,
  width,
  height,
  renderingMode,
  clear = false,
  wallpaper,
  dark,
  editMode,
  dragging = false,
  removing = false,
  onOpenApp,
  onEditConfig,
  onResize,
  onRemove,
  onMoveSurface,
  surfaceMoveLabel,
}: WidgetCardProps): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const still = useKgxUi().viewport.reducedMotion;
  const { manifest } = provider;
  const tintColor = wallpaperWash(wallpaper) ?? (dark ? '#1c2432' : '#dfe7f2');
  const padding = manifest.edgeToEdge ? WIDGET_GRAPHIC_PADDING : WIDGET_STANDARD_PADDING;
  const effectiveRenderingMode = clear ? 'monochrome' : renderingMode;
  const isMono = effectiveRenderingMode === 'monochrome';

  const context = React.useMemo(
    () => ({
      instanceId,
      widgetId: manifest.id,
      family,
      surface,
      renderingMode: effectiveRenderingMode,
      tintColor,
      dark,
      config,
      data,
      now: Date.now(),
      openDeepLink: (uri?: string) => onOpenApp(manifest.appId, uri),
      runIntent: (
        intentId: string,
        payload?: Readonly<Record<string, string | number | boolean>>,
      ) => port.runIntent(instanceId, intentId, payload),
    }),
    [
      instanceId,
      manifest.id,
      manifest.appId,
      family,
      surface,
      effectiveRenderingMode,
      tintColor,
      dark,
      config,
      data,
      onOpenApp,
      port,
    ],
  );

  const hasConfig = (manifest.configurationSchema?.fields.length ?? 0) > 0;
  const menuItems = React.useMemo<readonly MenuEntry[]>(() => {
    const allowedSizes =
      surface === 'notificationCenter'
        ? manifest.supportedFamilies.filter(
            (f) => WIDGET_FAMILY_METRICS[f].allowsNotificationCenter,
          )
        : manifest.supportedFamilies;
    const entries: MenuEntry[] = [];
    if (hasConfig && onEditConfig) {
      entries.push({
        label: t('Edit “{name}”', { name: localize(manifest.displayName) }),
        onSelect: onEditConfig,
      });
    }
    if (onResize && allowedSizes.length > 0) {
      if (entries.length > 0) entries.push('separator');
      for (const size of allowedSizes) {
        entries.push({
          label: localize(WIDGET_FAMILY_METRICS[size].label),
          checked: size === family,
          onSelect: () => onResize(size),
        });
      }
    }
    if (onMoveSurface && surfaceMoveLabel) {
      if (entries.length > 0) entries.push('separator');
      entries.push({ label: surfaceMoveLabel, onSelect: onMoveSurface });
    }
    if (onRemove) {
      if (entries.length > 0) entries.push('separator');
      entries.push({ label: t('Remove Widget'), destructive: true, onSelect: onRemove });
    }
    return entries;
  }, [
    surface,
    manifest.supportedFamilies,
    manifest.displayName,
    localize,
    t,
    hasConfig,
    onEditConfig,
    onResize,
    family,
    onMoveSurface,
    surfaceMoveLabel,
    onRemove,
  ]);

  const cardSurface = React.useMemo(
    () =>
      isMono
        ? undefined
        : manifest.edgeToEdge
          ? new SolidMaterial(dark ? rgba(28, 28, 30, 0.96) : rgba(255, 255, 255, 0.96))
          : new SolidMaterial(dark ? rgba(30, 30, 34, 0.94) : rgba(255, 255, 255, 0.95)),
    [isMono, manifest.edgeToEdge, dark],
  );

  const borderColor = isMono
    ? dark
      ? rgba(255, 255, 255, 0.22)
      : rgba(255, 255, 255, 0.62)
    : dark
      ? rgba(255, 255, 255, 0.16)
      : rgba(0, 0, 0, 0.08);

  const shadowSpec = React.useMemo(
    () => [
      {
        offsetX: 0,
        offsetY: dragging ? 18 : 10,
        blurRadius: dragging ? 38 : 26,
        color: rgba(0, 0, 0, dragging ? 0.34 : dark ? 0.38 : 0.18),
      },
      {
        offsetX: 0,
        offsetY: 1,
        blurRadius: 3,
        color: rgba(0, 0, 0, dark ? 0.24 : 0.08),
      },
    ],
    [dragging, dark],
  );

  const resetKey = React.useMemo(
    () => `${instanceId}:${family}:${JSON.stringify(config)}`,
    [instanceId, family, config],
  );

  const innerContent = (
    <Box
      style={{
        layout: {
          position: 'relative',
          zIndex: 1,
          width: pct(100),
          height: pct(100),
          padding: insets(padding),
          display: 'flex',
          direction: 'column',
          overflow: 'hidden',
        },
      }}
    >
      <WidgetErrorBoundary widgetName={manifest.displayName} resetKey={resetKey}>
        <WidgetRenderSlot provider={provider} context={context} />
      </WidgetErrorBoundary>
    </Box>
  );

  const cardBody = (
    <Box
      dataKind={surface === 'desktop' ? 'desktop-widget' : 'nc-widget'}
      dataAttrs={{
        'data-widget-id': manifest.id,
        'data-instance-id': instanceId,
        'data-family': family,
        'data-rendering-mode': effectiveRenderingMode,
      }}
      motion={{
        initial: still ? { opacity: 0 } : { opacity: 0, scale: 0.94 },
        animate: removing
          ? { opacity: 0, scale: still ? 1 : 0.84 }
          : {
              opacity: 1,
              scale: dragging && !still ? 1.03 : 1,
            },
        durationMs: removing ? 180 : 220,
        ease: 'easeOut',
      }}
      style={{
        layout: {
          position: 'relative',
          width: px(width),
          height: px(height),
          flexShrink: 0,
        },
        selectNone: true,
      }}
    >
      {isMono || manifest.appId === 'clock' ? (
        <Glass
          paddingPx={0}
          radiusPx={WIDGET_CORNER_RADIUS}
          style={{
            layout: {
              position: 'relative',
              width: pct(100),
              height: pct(100),
            },
            corners: corners(WIDGET_CORNER_RADIUS, 'superellipse', 1.6),
            shadows: shadowSpec,
            border: { width: 1, style: 'solid', color: borderColor },
          }}
        >
          {isMono && !clear && (
            <Box
              ariaHidden
              dataKind="widget-monochrome-wash"
              style={{
                layout: { position: 'absolute', inset: insets(0), zIndex: 0 },
                corners: corners(WIDGET_CORNER_RADIUS, 'superellipse', 1.6),
                material: new SolidMaterial(parseHexTint(tintColor, dark ? 0.36 : 0.28)),
                pointerEvents: 'none',
              }}
            />
          )}
          {innerContent}
        </Glass>
      ) : (
        <Box
          style={{
            layout: {
              position: 'relative',
              width: pct(100),
              height: pct(100),
              ...(manifest.appId === 'weather' || manifest.appId === 'clock'
                ? {}
                : { overflow: 'hidden' as const }),
            },
            corners: corners(WIDGET_CORNER_RADIUS, 'superellipse', 1.6),
            material: cardSurface,
            shadows: shadowSpec,
            border: { width: 1, style: 'solid', color: borderColor },
          }}
        >
          {innerContent}
        </Box>
      )}

      {editMode && surface === 'desktop' && hasConfig && onEditConfig && (
        <Pressable
          ariaLabel={t('Edit “{name}”', { name: localize(manifest.displayName) })}
          dataKind="widget-edit"
          stopPropagation
          onActivate={onEditConfig}
          style={{
            layout: { position: 'absolute', inset: insets(0), zIndex: 5 },
            cursor: 'pointer',
          }}
        />
      )}
      {editMode && onRemove && surface !== 'gallery' && (
        <Box
          motion={{
            initial: { opacity: 0, scale: 0.7 },
            animate: { opacity: 1, scale: 1 },
            durationMs: 160,
            ease: 'easeOut',
          }}
          style={{
            layout: { position: 'absolute', inset: { left: px(-8), top: px(-8) }, zIndex: 10 },
          }}
        >
          <Pressable
            ariaLabel={t('Remove {name}', { name: localize(manifest.displayName) })}
            dataKind="widget-remove-badge"
            stopPropagation
            onActivate={onRemove}
            style={{
              layout: {
                width: px(24),
                height: px(24),
                padding: insets(0),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              },
              corners: corners(12, 'round'),
              material: new SolidMaterial(
                dark ? rgba(66, 70, 78, 0.94) : rgba(235, 238, 244, 0.96),
              ),
              border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.35) },
              shadows: [{ offsetX: 0, offsetY: 2, blurRadius: 8, color: colorToken('shadow') }],
            }}
          >
            <KgxIcon name="minus" size={12} strokeWidth={2.8} color={colorToken('textPrimary')} />
          </Pressable>
        </Box>
      )}
    </Box>
  );

  if (surface === 'gallery' || menuItems.length === 0) return cardBody;

  return (
    <ContextMenu aria-label={localize(manifest.displayName)} items={menuItems}>
      {cardBody}
    </ContextMenu>
  );
});

/** Shared helper for reading an instance's active runtime data safely. */
export function widgetDataOf(
  port: WidgetsPort,
  provider: WidgetProvider,
  instance: Pick<WidgetInstance, 'instanceId' | 'family' | 'config'>,
): unknown {
  const entry = port.state().runtime[instance.instanceId];
  return entry ? entry.data : provider.placeholder(instance.family, instance.config);
}
