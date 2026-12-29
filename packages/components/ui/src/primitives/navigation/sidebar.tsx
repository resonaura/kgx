/* SPDX-License-Identifier: Apache-2.0. */
import { WINDOW_HEADER_HEIGHT, WINDOW_LIGHTS_INSET } from '../../tokens/chrome.js';
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type ColorValue,
  type UiStyleSpec,
} from '@kgx/ir';
import type { HostBounds } from '@kgx/host';
import { sidebarContract } from '@kgx/contracts';
import { useSkin } from '../../design/skin.js';
import { resolveWindowColors } from '../../tokens/window.js';
import { useControllable } from '../kit/controllable.js';
import { useKgxUi } from '../context.js';
import { createGlassSurfaceMaterial } from '../../tokens/controls.js';
import { composeStyles } from '../../styles/sheet.js';
import { ScrollShadow } from '../feedback/scroll-shadow.js';
import { Box, Pressable, Row, Text } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import type { IconSource } from '../icons/types.js';
import { normalizeSystemIcon } from '../layout/style-context.js';
import { Sidebar, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from '../kit/sidebar/index.js';
import { useSay } from '../provider/language.js';

// Structurally compatible with @kgx/platform-materials. Keep native bindings out of browser bundles.
export interface SidebarBackdrop {
  subscribe(listener: () => void): () => void;
  getSnapshot(): boolean;
  update(width: number, dark: boolean): void;
  dispose(): void;
}
function useSidebarBackdrop(
  backdrop: SidebarBackdrop | boolean | undefined,
  width: number,
  dark: boolean,
) {
  const host = typeof backdrop === 'object' ? backdrop : undefined;
  const subscribe = React.useCallback(
    (fn: () => void) => host?.subscribe(fn) ?? (() => {}),
    [host],
  );
  const snapshot = React.useCallback(
    () => host?.getSnapshot() ?? backdrop === true,
    [host, backdrop],
  );
  const active = React.useSyncExternalStore(subscribe, snapshot, () => false);
  React.useEffect(() => {
    host?.update(width, dark);
  }, [host, width, dark]);
  React.useEffect(() => () => host?.dispose(), [host]);
  return width > 0 && active;
}

export interface NavigationLocation {
  readonly id: string;
  readonly label: string;
  readonly icon?: IconSource | React.ReactElement;
  readonly color?: ColorValue;
  readonly trailing?: React.ReactNode;
  readonly disabled?: boolean;
  /** A small button at the end, such as one that ejects a disk. */
  readonly action?: {
    readonly label: string;
    readonly icon: IconSource;
    readonly onActivate: () => void;
  };
}
export interface NavigationSidebarSection {
  readonly title?: string;
  readonly items: readonly NavigationLocation[];
  readonly muted?: boolean;
  /** While something is dragged, the title is a place too, and says what happens there. */
  readonly drop?: { readonly id: string; readonly label: string };
}
export interface NavigationSidebarProps {
  readonly ariaLabel?: string;
  readonly children?: React.ReactNode;
  readonly footer?: React.ReactNode;
  readonly beforeItems?: React.ReactNode;
  readonly backdrop?: SidebarBackdrop | boolean;
  readonly sections?: readonly NavigationSidebarSection[];
  readonly selection?: string;
  readonly onSelectionChange?: (id: string) => void;
  /** Hears where each place lies in the window, while something is dragged. */
  readonly onMeasure?: (id: string, bounds: HostBounds) => void;
  readonly header?: React.ReactNode;
  readonly width?: number;
  readonly style?: UiStyleSpec;
}

const NO_SECTIONS: readonly NavigationSidebarSection[] = [];

/** A window draws itself again for every file that is chosen in it; its places do not. */
const Places = React.memo(function Places({
  sections,
  selection,
  onMeasure,
}: {
  readonly sections: readonly NavigationSidebarSection[];
  readonly selection: string | null;
  readonly onMeasure: NavigationSidebarProps['onMeasure'];
}) {
  const { theme } = useKgxUi();
  const skin = useSkin(sidebarContract.name);
  const custom = skin.kind('surface') === 'skin';
  const colors = resolveWindowColors(theme);
  return (
    <>
      {sections.map(({ title, items, muted, drop }, i) => (
        <SidebarMenu key={title ?? i} style={{ layout: { gap: px(0), flexShrink: 0 } }}>
          {title && (
            <Box
              {...(drop && onMeasure ? { onBoundsChange: (at) => onMeasure(drop.id, at) } : {})}
              style={{ layout: { margin: insets(i ? 16 : 4, 6, 2, 6) } }}
            >
              <Text size={11} weight={600} tone={drop && onMeasure ? 'accent' : 'muted'}>
                {drop && onMeasure ? drop.label : title}
              </Text>
            </Box>
          )}
          {items.map(({ id, label, icon, color, trailing, disabled, action }) => {
            const active = id === selection;
            const ink =
              custom && active
                ? skin.with({ state: 'active' }).style('item', {}).typography?.color
                : undefined;
            return (
              <SidebarMenuItem key={id}>
                {onMeasure && (
                  <Box
                    ariaHidden
                    onBoundsChange={(bounds) => onMeasure(id, bounds)}
                    style={{
                      layout: { position: 'absolute', inset: insets(0) },
                      pointerEvents: 'none',
                    }}
                  />
                )}
                <SidebarMenuButton
                  value={id}
                  disabled={disabled}
                  style={{
                    layout: {
                      height: px(32),
                      minHeight: px(32),
                      padding: insets(0, 9),
                      gap: px(8),
                    },
                    ...(custom
                      ? {}
                      : {
                          corners: corners(8, 'superellipse', 1.4),
                          material: new SolidMaterial(
                            active ? colorToken('selectionHighlight') : transparentColor,
                          ),
                        }),
                  }}
                >
                  <Row justify="center" style={{ layout: { width: px(19), flexShrink: 0 } }}>
                    {React.isValidElement(icon) ? (
                      icon
                    ) : icon ? (
                      <KgxIcon
                        icon={normalizeSystemIcon(icon)}
                        size={18}
                        strokeWidth={1.8}
                        color={
                          ink ?? color ?? (muted ? colorToken('textSecondary') : colors.sidebarIcon)
                        }
                      />
                    ) : (
                      <Box
                        ariaHidden
                        style={{
                          layout: { width: px(13), height: px(13), flexShrink: 0 },
                          corners: corners(6.5, 'round'),
                          material: new SolidMaterial(color ?? transparentColor),
                          border: {
                            width: color ? 0 : 1.25,
                            style: 'solid',
                            color: colorToken('textSecondary'),
                          },
                        }}
                      />
                    )}
                  </Row>
                  <Text
                    size={13}
                    weight={active ? 600 : 500}
                    style={{
                      layout: { minWidth: px(0), flexGrow: 1 },
                      typography: { truncate: true, ...(ink ? { color: ink } : {}) },
                    }}
                  >
                    {label}
                  </Text>
                  {trailing}
                </SidebarMenuButton>
                {action && (
                  <Pressable
                    ariaLabel={action.label}
                    title={action.label}
                    onActivate={action.onActivate}
                    style={{
                      layout: {
                        position: 'absolute',
                        inset: { top: px(5), right: px(6) },
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: px(22),
                        height: px(22),
                        padding: insets(0),
                      },
                      corners: corners(6),
                      material: new SolidMaterial(transparentColor),
                      states: {
                        hover: { material: new SolidMaterial(colorToken('selectionHighlight')) },
                      },
                    }}
                  >
                    <KgxIcon
                      icon={normalizeSystemIcon(action.icon)}
                      size={13}
                      color={colorToken('textSecondary')}
                    />
                  </Pressable>
                )}
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      ))}
    </>
  );
});

export function NavigationSidebar({
  sections = NO_SECTIONS,
  beforeItems,
  ariaLabel: ownAriaLabel,
  children,
  footer,
  backdrop,
  selection: controlled,
  onSelectionChange,
  onMeasure,
  header,
  width = 224,
  style,
}: NavigationSidebarProps) {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Navigation');
  const { theme, viewport } = useKgxUi();
  const skin = useSkin(sidebarContract.name);
  const custom = skin.kind('surface') === 'skin';
  const [selection, select] = useControllable<string | null, string>(
    controlled,
    null,
    onSelectionChange,
  );
  const dark = theme.mode === 'dark';
  const enabled = !viewport.reducedTransparency;
  const system = useSidebarBackdrop(backdrop, enabled ? width : 0, dark);
  const colors = resolveWindowColors(theme);
  return (
    <Sidebar
      embedded
      collapsible="none"
      aria-label={ariaLabel}
      value={selection}
      onValueChange={select}
      style={composeStyles(
        {
          layout: { width: px(width), height: pct(100), minHeight: px(0) },
          ...(custom && !backdrop
            ? {}
            : {
                material:
                  viewport.reducedTransparency || (backdrop && !system)
                    ? new SolidMaterial(colorToken('surfaceElevated'))
                    : system
                      ? new SolidMaterial(transparentColor)
                      : createGlassSurfaceMaterial(theme, {
                          variant: 'sidebar',
                          tint: colors.sidebar,
                        }),
              }),
        },
        style,
      )}
    >
      <ScrollShadow
        variant={system ? 'fade' : 'blur'}
        visibility="top"
        size={header == null ? 24 : 36}
        fade
        maxRadius={5}
        style={{
          layout: {
            width: pct(100),
            minHeight: px(0),
            flexGrow: 1,
            margin: insets(header == null ? 0 : 30, 0, 0, 0),
            padding: insets(header == null ? 0 : 22, 10, 12, 10),
          },
        }}
      >
        {beforeItems}
        <Places sections={sections} selection={selection} onMeasure={onMeasure} />
        {children}
      </ScrollShadow>
      {footer}
      {header != null && (
        <Row
          style={{
            layout: {
              position: 'absolute',
              inset: { top: px(0), left: px(0), right: px(0) },
              height: px(WINDOW_HEADER_HEIGHT),
              padding: insets(0, WINDOW_LIGHTS_INSET),
            },
            material: viewport.reducedTransparency
              ? new SolidMaterial(colorToken('surfaceElevated'))
              : undefined,
          }}
        >
          {header}
        </Row>
      )}
    </Sidebar>
  );
}
