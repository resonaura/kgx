/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type BorderSpec,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Box, Heading, Pressable, Row, ScrollView, Stack, Text } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { Button } from '../kit/button.js';
import { useControllable } from '../kit/controllable.js';
import { Separator } from '../layout/separator.js';
import { Tabs } from './tabs.js';

export interface NavigationEntry {
  readonly id: string;
  readonly title?: string;
  readonly render: () => React.ReactNode;
}

interface NavigationStackCtx {
  readonly stack: readonly NavigationEntry[];
  readonly push: (entry: NavigationEntry) => void;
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
  navigationTitle,
  toolbar,
  className,
  style,
  children,
}: {
  readonly id?: string;
  readonly navigationTitle?: string;
  readonly toolbar?: React.ReactNode;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const [stack, setStack] = React.useState<readonly NavigationEntry[]>([]);

  const push = React.useCallback((entry: NavigationEntry) => {
    setStack((prev) => [...prev, entry]);
  }, []);
  const pop = React.useCallback(() => {
    setStack((prev) => (prev.length > 0 ? prev.slice(0, -1) : prev));
  }, []);
  const popToRoot = React.useCallback(() => setStack([]), []);

  const ctx = React.useMemo<NavigationStackCtx>(
    () => ({ stack, push, pop, popToRoot }),
    [stack, push, pop, popToRoot],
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
                  >
                    Back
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
  destination,
  onPress,
  isDisabled = false,
  className,
  style,
  children,
}: {
  readonly id?: string;
  readonly title?: string;
  readonly destination?: React.ReactNode | (() => React.ReactNode);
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
        if (destination !== undefined && nav) {
          nav.push({
            id: id ?? autoId,
            title,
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
        {typeof children === 'string' || typeof children === 'number' ? (
          <Text size={13.5} weight={500} tone="primary">
            {children}
          </Text>
        ) : (
          children
        )}
      </Row>
      <KgxIcon name="chevron-right" size={14} />
    </Pressable>
  );
}

export type NavigationSplitVisibility = 'all' | 'doubleColumn' | 'detailOnly';

/** Multi-column split view combining collapsible sidebar, optional middle content list, and detail pane. */
export function NavigationSplitView({
  id,
  sidebar,
  content,
  detail,
  columnVisibility: controlledVis,
  defaultColumnVisibility = 'all',
  onColumnVisibilityChange,
  sidebarWidth = 220,
  contentWidth = 260,
  minHeight = 280,
  className,
  style,
}: {
  readonly id?: string;
  readonly sidebar: React.ReactNode;
  readonly content?: React.ReactNode;
  readonly detail: React.ReactNode;
  readonly columnVisibility?: NavigationSplitVisibility;
  readonly defaultColumnVisibility?: NavigationSplitVisibility;
  readonly onColumnVisibilityChange?: (vis: NavigationSplitVisibility) => void;
  readonly sidebarWidth?: number;
  readonly contentWidth?: number;
  readonly minHeight?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const [vis, setVis] = useControllable(
    controlledVis,
    defaultColumnVisibility,
    onColumnVisibilityChange,
  );
  const showSidebar = vis === 'all';
  const showMiddle = Boolean(content) && vis !== 'detailOnly';
  const hairline: BorderSpec = { width: 1, style: 'solid', color: colorToken('borderSubtle') };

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
      style={composeStyles(
        {
          layout: { width: pct(100), minHeight: px(minHeight), overflow: 'hidden' },
          material: new SolidMaterial(colorToken('surface')),
          corners: corners(theme.palette.radii.card),
          border: hairline,
        },
        style,
      )}
    >
      {showSidebar && (
        <ScrollView
          style={{
            layout: { width: px(sidebarWidth), flexShrink: 0, padding: insets(10) },
            material: new SolidMaterial(colorToken('surfaceSecondary')),
            border: {
              width: 0,
              style: 'solid',
              color: transparentColor,
              sides: { right: { width: 1, color: colorToken('borderSubtle') } },
            },
          }}
        >
          {sidebar}
        </ScrollView>
      )}
      {showMiddle && (
        <ScrollView
          style={{
            layout: { width: px(contentWidth), flexShrink: 0, padding: insets(10) },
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
      <Stack gapPx={0} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
        <Row
          align="center"
          gapPx={8}
          style={{
            layout: { width: pct(100), padding: insets(8, 12) },
            border: {
              width: 0,
              style: 'solid',
              color: transparentColor,
              sides: { bottom: { width: 1, color: colorToken('borderSubtle') } },
            },
          }}
        >
          <Button
            size="sm"
            variant="ghost"
            isIconOnly
            aria-label="Toggle sidebar column"
            onPress={cycleVisibility}
          >
            <KgxIcon name="panel-left" size={15} />
          </Button>
          <Text size={12} tone="muted">
            {vis === 'detailOnly'
              ? 'Detail only'
              : vis === 'doubleColumn'
                ? '2 columns'
                : content
                  ? '3 columns'
                  : 'Split view'}
          </Text>
        </Row>
        <Box style={{ layout: { padding: insets(14), flexGrow: 1 } }}>{detail}</Box>
      </Stack>
    </Row>
  );
}

export interface TabViewItem {
  readonly id: string;
  readonly label: string;
  readonly badge?: string | number;
  readonly disabled?: boolean;
  readonly content: React.ReactNode;
}

/** Tabbed or sidebar-adaptable multi-view container composing `@kgx/ui` `Tabs`. */
export function TabView({
  id,
  items,
  selection: controlled,
  defaultSelection,
  onSelectionChange,
  tabViewStyle = 'automatic',
  className,
  style,
}: {
  readonly id?: string;
  readonly items: readonly TabViewItem[];
  readonly selection?: string;
  readonly defaultSelection?: string;
  readonly onSelectionChange?: (id: string) => void;
  readonly tabViewStyle?: 'automatic' | 'sidebarAdaptable' | 'tabBarOnly';
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const initial = defaultSelection ?? items[0]?.id ?? '';
  const orientation = tabViewStyle === 'sidebarAdaptable' ? 'vertical' : 'horizontal';
  return (
    <Tabs
      id={id}
      orientation={orientation}
      selectedKey={controlled}
      defaultSelectedKey={initial}
      onSelectionChange={onSelectionChange}
      className={className}
      style={style}
    >
      <Tabs.List aria-label="Tab views">
        {items.map((item) => (
          <Tabs.Tab key={item.id} id={item.id} isDisabled={item.disabled}>
            {item.badge !== undefined ? `${item.label} (${item.badge})` : item.label}
          </Tabs.Tab>
        ))}
      </Tabs.List>
      {items.map((item) => (
        <Tabs.Panel key={item.id} id={item.id}>
          {item.content}
        </Tabs.Panel>
      ))}
    </Tabs>
  );
}

/** Trailing collapsible detail inspector pane paired alongside primary content. */
export function Inspector({
  id,
  isPresented: controlledOpen,
  defaultPresented = true,
  onPresentedChange,
  title = 'Inspector',
  inspectorWidth = 260,
  inspector,
  className,
  style,
  children,
}: {
  readonly id?: string;
  readonly isPresented?: boolean;
  readonly defaultPresented?: boolean;
  readonly onPresentedChange?: (open: boolean) => void;
  readonly title?: string;
  readonly inspectorWidth?: number;
  readonly inspector: React.ReactNode;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const [open, setOpen] = useControllable(controlledOpen, defaultPresented, onPresentedChange);

  return (
    <Row
      id={id}
      align="stretch"
      gapPx={0}
      className={className}
      dataKind="inspector"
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
      <Stack gapPx={8} style={{ layout: { flexGrow: 1, minWidth: px(0), padding: insets(14) } }}>
        <Row justify="end" style={{ layout: { width: pct(100) } }}>
          <Button
            size="sm"
            variant={open ? 'secondary' : 'outline'}
            icon={<KgxIcon name="info" size={14} />}
            onPress={() => setOpen(!open)}
          >
            {open ? 'Hide Inspector' : 'Show Inspector'}
          </Button>
        </Row>
        {children}
      </Stack>
      {open && (
        <Stack
          gapPx={8}
          style={{
            layout: { width: px(inspectorWidth), flexShrink: 0, padding: insets(12) },
            material: new SolidMaterial(colorToken('surfaceSecondary')),
            border: {
              width: 0,
              style: 'solid',
              color: transparentColor,
              sides: { left: { width: 1, color: colorToken('borderSubtle') } },
            },
          }}
        >
          <Row justify="between" align="center" style={{ layout: { width: pct(100) } }}>
            <Text size={12.5} weight={600} tone="muted">
              {title}
            </Text>
          </Row>
          <Separator />
          {inspector}
        </Stack>
      )}
    </Row>
  );
}
