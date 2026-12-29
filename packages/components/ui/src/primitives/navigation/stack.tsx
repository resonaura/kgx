/* SPDX-License-Identifier: Apache-2.0. */
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import * as React from 'react';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Badge } from '../display/badge-chip.js';
import { Box, Heading, Pressable, Row, ScrollView, Stack, Text } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import type { IconSource } from '../icons/types.js';
import { Button } from '../kit/button.js';
import { useControllable } from '../kit/controllable.js';
import { Separator } from '../layout/separator.js';
import { normalizeSystemIcon } from '../layout/style-context.js';
import { SplitSidebarColumn } from './split-sidebar.js';
import { useSay } from '../provider/language.js';

export interface NavigationEntry {
  readonly id: string;
  readonly title?: string;
  readonly value?: unknown;
  readonly render: () => React.ReactNode;
}

interface NavigationStackCtx {
  readonly stack: readonly NavigationEntry[];
  readonly push: (entry: NavigationEntry) => void;
  readonly pushValue: (value: unknown, fallbackTitle?: string) => boolean;
  readonly pop: () => void;
  readonly popToRoot: () => void;
}

const NavigationStackContext = React.createContext<NavigationStackCtx | null>(null);

export function useNavigationStack(): NavigationStackCtx | null {
  return React.useContext(NavigationStackContext);
}

/** Path-driven navigation container with back history bar, title chrome, and optional trailing toolbar. */
export function NavigationStack({
  id,
  path: controlledPath,
  defaultPath = [],
  onPathChange,
  resolveDestination,
  navigationTitle,
  toolbar,
  className,
  style,
  children,
}: {
  readonly id?: string;
  readonly path?: readonly NavigationEntry[];
  readonly defaultPath?: readonly NavigationEntry[];
  readonly onPathChange?: (path: readonly NavigationEntry[]) => void;
  readonly resolveDestination?: (
    value: unknown,
  ) => { readonly title?: string; readonly render: () => React.ReactNode } | undefined;
  readonly navigationTitle?: string;
  readonly toolbar?: React.ReactNode;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  const { theme } = useKgxUi();
  const [stack, setStack] = useControllable<readonly NavigationEntry[]>(
    controlledPath,
    defaultPath,
    onPathChange,
  );
  const stackRef = React.useRef(stack);
  stackRef.current = stack;

  const push = React.useCallback(
    (entry: NavigationEntry) => {
      setStack([...stackRef.current, entry]);
    },
    [setStack],
  );
  const pushValue = React.useCallback(
    (value: unknown, fallbackTitle?: string): boolean => {
      const resolved = resolveDestination?.(value);
      if (!resolved) return false;
      const nextEntry: NavigationEntry = {
        id: `val-${String(value)}-${stackRef.current.length}`,
        title: resolved.title ?? fallbackTitle,
        value,
        render: resolved.render,
      };
      setStack([...stackRef.current, nextEntry]);
      return true;
    },
    [resolveDestination, setStack],
  );
  const pop = React.useCallback(() => {
    const prev = stackRef.current;
    if (prev.length > 0) setStack(prev.slice(0, -1));
  }, [setStack]);
  const popToRoot = React.useCallback(() => setStack([]), [setStack]);

  const ctx = React.useMemo<NavigationStackCtx>(
    () => ({ stack, push, pushValue, pop, popToRoot }),
    [stack, push, pushValue, pop, popToRoot],
  );

  const current = stack.length > 0 ? stack[stack.length - 1] : undefined;
  const activeTitle = current?.title ?? navigationTitle;

  return (
    <NavigationStackContext.Provider value={ctx}>
      <Stack
        id={id}
        gapPx={0}
        className={className}
        dataKind="navigation-stack"
        style={composeStyles(
          {
            layout: { width: pct(100), overflow: 'hidden' },
            material: new SolidMaterial(colorToken('surface')),
            corners: corners(theme.palette.radii.card),
            border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
          },
          style,
        )}
      >
        {(stack.length > 0 || activeTitle || toolbar) && (
          <>
            <Row
              align="center"
              justify="between"
              gapPx={8}
              style={{
                layout: { width: pct(100), padding: insets(10, 14) },
                material: new SolidMaterial(colorToken('surfaceSecondary')),
              }}
            >
              <Row align="center" gapPx={8}>
                {stack.length > 0 && (
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<KgxIcon name="chevron-left" size={14} />}
                    onPress={pop}
                    style={{ typography: { color: colorToken('accent') } }}
                  >
                    {t('Back')}
                  </Button>
                )}
                {activeTitle && (
                  <Heading level={3} size={14.5} weight={600}>
                    {activeTitle}
                  </Heading>
                )}
              </Row>
              {toolbar ? (
                <Row gapPx={6} align="center">
                  {toolbar}
                </Row>
              ) : null}
            </Row>
            <Separator />
          </>
        )}
        <Box style={{ layout: { width: pct(100), padding: insets(14) } }}>
          {current ? current.render() : children}
        </Box>
      </Stack>
    </NavigationStackContext.Provider>
  );
}

/** Interactive navigation trigger pushing a new destination onto an enclosing `NavigationStack`. */
export function NavigationLink({
  id,
  title,
  value,
  destination,
  icon,
  badge,
  onPress,
  isDisabled = false,
  className,
  style,
  children,
}: {
  readonly id?: string;
  readonly title?: string;
  readonly value?: unknown;
  readonly destination?: React.ReactNode | (() => React.ReactNode);
  readonly icon?: IconSource;
  readonly badge?: string | number;
  readonly onPress?: () => void;
  readonly isDisabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const nav = useNavigationStack();
  const autoId = React.useId();

  return (
    <Pressable
      id={id}
      disabled={isDisabled}
      className={className}
      dataKind="navigation-link"
      onActivate={() => {
        if (isDisabled) return;
        onPress?.();
        if (value !== undefined && nav?.pushValue(value, title)) {
          return;
        }
        if (destination !== undefined && nav) {
          nav.push({
            id: id ?? autoId,
            title,
            value,
            render: typeof destination === 'function' ? destination : () => destination,
          });
        }
      }}
      style={composeStyles(
        {
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'between',
            gap: px(10),
            width: pct(100),
            padding: insets(8, 12),
          },
          material: new SolidMaterial(colorToken('surfaceSecondary')),
          corners: corners(8),
          border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
          opacity: isDisabled ? 0.45 : 1,
          cursor: isDisabled ? 'default' : 'pointer',
          states: isDisabled
            ? undefined
            : { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
        },
        style,
      )}
    >
      <Row align="center" gapPx={8} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
        {icon !== undefined && <KgxIcon icon={normalizeSystemIcon(icon)} size={14} />}
        {typeof children === 'string' || typeof children === 'number' ? (
          <Text size={13.5} weight={500} tone="primary">
            {children}
          </Text>
        ) : (
          children
        )}
      </Row>
      {badge !== undefined && (
        <Badge size="sm" variant="soft" color="accent">
          {badge}
        </Badge>
      )}
      <Box ariaHidden style={{ opacity: 0.5, typography: { color: colorToken('textMuted') } }}>
        <KgxIcon name="chevron-right" size={14} />
      </Box>
    </Pressable>
  );
}

export type NavigationSplitVisibility = 'all' | 'doubleColumn' | 'detailOnly';

/** Multi-column split view combining collapsible sidebar, optional middle content list, and detail pane. */
export function NavigationSplitView({
  id,
  sidebarHeader,
  sidebar,
  content,
  detailHeaderTrailing,
  detail,
  inspector,
  inspectorHeader,
  inspectorOpen = true,
  inspectorWidth = 280,
  columnVisibility: controlledVis,
  defaultColumnVisibility = 'all',
  onColumnVisibilityChange,
  sidebarWidth = 220,
  contentWidth = 260,
  minHeight = 280,
  detailPadding = 14,
  className,
  style,
}: {
  readonly id?: string;
  readonly sidebarHeader?: React.ReactNode;
  readonly sidebar: React.ReactNode;
  readonly content?: React.ReactNode;
  readonly detailHeaderTrailing?: React.ReactNode;
  readonly detail: React.ReactNode;
  readonly inspector?: React.ReactNode;
  readonly inspectorHeader?: React.ReactNode;
  readonly inspectorOpen?: boolean;
  readonly inspectorWidth?: number;
  readonly columnVisibility?: NavigationSplitVisibility;
  readonly defaultColumnVisibility?: NavigationSplitVisibility;
  readonly onColumnVisibilityChange?: (vis: NavigationSplitVisibility) => void;
  readonly sidebarWidth?: number;
  readonly contentWidth?: number;
  readonly minHeight?: number;
  readonly detailPadding?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const t = useSay();
  const [vis, setVis] = useControllable(
    controlledVis,
    defaultColumnVisibility,
    onColumnVisibilityChange,
  );
  const showSidebar = vis === 'all';
  const showMiddle = Boolean(content) && vis !== 'detailOnly';

  const cycleVisibility = () => {
    setVis(vis === 'detailOnly' ? 'all' : vis === 'all' && content ? 'doubleColumn' : 'detailOnly');
  };

  return (
    <Row
      id={id}
      align="stretch"
      gapPx={0}
      className={className}
      dataKind="navigation-split-view"
      dataAttrs={{ slot: 'navigation-split-view' }}
      style={composeStyles(
        {
          layout: { width: pct(100), minHeight: px(minHeight), overflow: 'hidden' },
        },
        style,
      )}
    >
      <SplitSidebarColumn open={showSidebar} width={sidebarWidth} header={sidebarHeader}>
        {sidebar}
      </SplitSidebarColumn>
      {showMiddle && (
        <ScrollView
          style={{
            layout: {
              width: px(contentWidth),
              flexShrink: 0,
              minHeight: px(0),
              padding: insets(10),
            },
            material: new SolidMaterial(colorToken('surface')),
            border: {
              width: 0,
              style: 'solid',
              color: transparentColor,
              sides: { right: { width: 1, color: colorToken('borderSubtle') } },
            },
          }}
        >
          {content}
        </ScrollView>
      )}
      <Stack
        gapPx={0}
        style={{
          layout: { flexGrow: 1, minWidth: px(0), minHeight: px(0), overflow: 'hidden' },
          material: new SolidMaterial(colorToken('surface')),
        }}
      >
        <Row
          align="center"
          justify="between"
          gapPx={8}
          style={{
            layout: { width: pct(100), flexShrink: 0, padding: insets(8, 12) },
            border: {
              width: 0,
              style: 'solid',
              color: transparentColor,
              sides: { bottom: { width: 1, color: colorToken('borderSubtle') } },
            },
          }}
        >
          <Row align="center" gapPx={8} style={{ layout: { minWidth: px(0) } }}>
            <Button
              size="sm"
              isIconOnly
              aria-label={t('Toggle sidebar column')}
              onPress={cycleVisibility}
            >
              <KgxIcon name="panel-left" size={15} />
            </Button>
            <Text size={12} tone="muted">
              {vis === 'detailOnly'
                ? t('Detail only')
                : vis === 'doubleColumn'
                  ? t('2 columns')
                  : content
                    ? t('3 columns')
                    : t('Split view')}
            </Text>
          </Row>
          {detailHeaderTrailing ? (
            <Row align="center" gapPx={8} style={{ layout: { flexShrink: 0 } }}>
              {detailHeaderTrailing}
            </Row>
          ) : null}
        </Row>
        <Box
          style={{
            layout: {
              padding: insets(detailPadding),
              flexGrow: 1,
              minHeight: px(0),
              overflow: 'hidden',
            },
          }}
        >
          {detail}
        </Box>
      </Stack>
      {inspector !== undefined && (
        <SplitSidebarColumn
          side="trailing"
          open={inspectorOpen}
          width={inspectorWidth}
          header={inspectorHeader}
        >
          {inspector}
        </SplitSidebarColumn>
      )}
    </Row>
  );
}

export { Inspector, TabView, type TabViewItem } from './tab-inspector.js';
