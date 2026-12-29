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
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../../styles/sheet.js';
import { useAdaptive } from '../../../adaptive/context.js';
import { Box, Pressable, Row, ScrollView, Stack } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import { useControllable } from '../../kit/controllable.js';
import { Drawer } from '../../overlay/drawer.js';
import { SidebarProvider, SidebarTrigger, useSidebar } from '../../kit/sidebar/context.js';
import { useSay } from '../../provider/language.js';

export interface AppLayoutContextValue {
  readonly isAsideOpen: boolean;
  readonly setAsideOpen: (open: boolean) => void;
  readonly toggleAside: () => void;
  readonly navigate?: (href: string) => void;
}

const AppLayoutContext = React.createContext<AppLayoutContextValue | null>(null);

export function useAppLayout(): AppLayoutContextValue | null {
  return React.useContext(AppLayoutContext);
}

export interface AppLayoutProps {
  readonly id?: string;
  readonly sidebar?: React.ReactNode;
  readonly navbar?: React.ReactNode;
  readonly aside?: React.ReactNode;
  readonly toolbar?: React.ReactNode;
  readonly footer?: React.ReactNode;
  readonly sidebarOpen?: boolean;
  readonly defaultSidebarOpen?: boolean;
  readonly onSidebarOpenChange?: (open: boolean) => void;
  readonly sidebarSide?: 'left' | 'right';
  readonly sidebarVariant?: 'sidebar' | 'floating' | 'inset';
  readonly sidebarCollapsible?: 'offcanvas' | 'icon' | 'none';
  readonly asideOpen?: boolean;
  readonly defaultAsideOpen?: boolean;
  readonly onAsideOpenChange?: (open: boolean) => void;
  readonly scrollMode?: 'window' | 'content';
  readonly navigate?: (href: string) => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function AppLayoutRoot({
  id,
  sidebar,
  navbar,
  aside,
  toolbar,
  footer,
  sidebarOpen,
  defaultSidebarOpen = true,
  onSidebarOpenChange,
  asideOpen: controlledAside,
  defaultAsideOpen = false,
  onAsideOpenChange,
  scrollMode = 'content',
  navigate,
  className,
  style,
  children,
}: AppLayoutProps): React.ReactElement {
  const [isAsideOpen, setAsideOpen] = useControllable(
    controlledAside,
    defaultAsideOpen,
    onAsideOpenChange,
  );
  const toggleAside = React.useCallback(
    () => setAsideOpen(!isAsideOpen),
    [isAsideOpen, setAsideOpen],
  );

  return (
    <SidebarProvider
      open={sidebarOpen}
      defaultOpen={defaultSidebarOpen}
      onOpenChange={onSidebarOpenChange}
    >
      <AppLayoutContext.Provider value={{ isAsideOpen, setAsideOpen, toggleAside, navigate }}>
        <Row
          id={id}
          gapPx={0}
          align="stretch"
          className={className}
          dataKind="app-layout"
          style={composeStyles(
            {
              layout: { width: pct(100), height: pct(100), overflow: 'hidden' },
              material: new SolidMaterial(colorToken('background')),
            },
            style,
          )}
        >
          {sidebar}
          <Stack gapPx={0} style={{ layout: { flexGrow: 1, minWidth: px(0), height: pct(100) } }}>
            {navbar}
            {toolbar}
            <Row
              gapPx={0}
              align="stretch"
              style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
            >
              {scrollMode === 'content' ? (
                <ScrollView style={{ layout: { flexGrow: 1, minWidth: px(0), height: pct(100) } }}>
                  <Box style={{ layout: { padding: insets(16) } }}>{children}</Box>
                </ScrollView>
              ) : (
                <Box style={{ layout: { flexGrow: 1, minWidth: px(0), padding: insets(16) } }}>
                  {children}
                </Box>
              )}
              {aside && isAsideOpen && (
                <Box
                  semantic="aside"
                  style={{
                    layout: { width: px(300), flexShrink: 0, padding: insets(14) },
                    material: new SolidMaterial(colorToken('surface')),
                    border: {
                      width: 0,
                      style: 'solid',
                      color: transparentColor,
                      sides: { left: { width: 1, color: colorToken('borderSubtle') } },
                    },
                  }}
                >
                  {aside}
                </Box>
              )}
            </Row>
            {footer}
          </Stack>
        </Row>
      </AppLayoutContext.Provider>
    </SidebarProvider>
  );
}

export function AppLayoutMenuToggle({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  return <SidebarTrigger className={className} style={style} />;
}

export function AppLayoutAsideTrigger({
  'aria-label': ownAriaLabel,
  className,
  style,
  children,
}: {
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Toggle inspector');
  const layout = React.useContext(AppLayoutContext);
  return (
    <Pressable
      ariaLabel={ariaLabel}
      ariaPressed={layout?.isAsideOpen}
      className={className}
      dataKind="app-layout-aside-trigger"
      onActivate={() => layout?.toggleAside()}
      style={composeStyles(
        {
          layout: {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: px(32),
            height: px(32),
          },
          material: new SolidMaterial(transparentColor),
          corners: corners(8),
          border: { width: 0, style: 'none', color: transparentColor },
          cursor: 'pointer',
        },
        style,
      )}
    >
      {children ?? <KgxIcon name="panel-left" size={16} strokeWidth={1.6} />}
    </Pressable>
  );
}

export function AppLayoutMobileAside({
  children,
}: {
  readonly children?: React.ReactNode;
}): React.ReactElement | null {
  const isMobile = useAdaptive((environment) => environment.container.width < 768);
  const layout = React.useContext(AppLayoutContext);
  const sidebar = useSidebar();
  void sidebar;
  if (!isMobile || !layout) return null;
  return (
    <Drawer isOpen={layout.isAsideOpen} onOpenChange={layout.setAsideOpen} placement="right">
      <Drawer.Backdrop>
        <Drawer.Content>
          <Drawer.Body>{children}</Drawer.Body>
        </Drawer.Content>
      </Drawer.Backdrop>
    </Drawer>
  );
}

export const AppLayout = Object.assign(AppLayoutRoot, {
  MenuToggle: AppLayoutMenuToggle,
  AsideTrigger: AppLayoutAsideTrigger,
  MobileAside: AppLayoutMobileAside,
});
