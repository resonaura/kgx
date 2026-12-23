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
import type { HostKeyEvent } from '@kgx/host';
import { tabsContract } from '@kgx/contracts';
import { readingKey, useRtl } from '../../adaptive/direction.js';
import { useSkin } from '../../design/skin.js';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Box, Pressable, Stack, Text } from '../elements.js';
import { Separator } from '../layout/separator.js';
import { useControllable } from '../kit/controllable.js';

interface TabsCtx {
  readonly selectedKey: string;
  readonly setSelectedKey: (key: string) => void;
  readonly variant: 'primary' | 'secondary';
  readonly orientation: 'horizontal' | 'vertical';
  readonly align: 'start' | 'center' | 'end';
  readonly isDisabled: boolean;
  readonly registerTab: (id: string, disabled: boolean) => () => void;
  readonly moveSelection: (currentId: string, dir: 1 | -1 | 'first' | 'last') => void;
}

const TabsContext = React.createContext<TabsCtx | null>(null);

export interface TabsProps {
  readonly id?: string;
  readonly variant?: 'primary' | 'secondary';
  readonly orientation?: 'horizontal' | 'vertical';
  readonly align?: 'start' | 'center' | 'end';
  readonly selectedKey?: string;
  readonly defaultSelectedKey?: string;
  readonly onSelectionChange?: (key: string) => void;
  readonly isDisabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly render?: (props: TabsProps) => React.ReactElement;
  readonly children?: React.ReactNode;
}

function TabsRoot(props: TabsProps): React.ReactElement {
  const {
    id,
    variant = 'primary',
    orientation = 'horizontal',
    align = 'start',
    selectedKey: controlledKey,
    defaultSelectedKey = '',
    onSelectionChange,
    isDisabled = false,
    className,
    style,
    render,
    children,
  } = props;

  const [selectedKey, setSelectedKey] = useControllable(
    controlledKey,
    defaultSelectedKey,
    onSelectionChange,
  );
  const orderRef = React.useRef<Array<{ id: string; disabled: boolean }>>([]);

  const registerTab = React.useCallback(
    (tabId: string, disabled: boolean) => {
      const idx = orderRef.current.findIndex((t) => t.id === tabId);
      if (idx >= 0) orderRef.current[idx] = { id: tabId, disabled };
      else orderRef.current.push({ id: tabId, disabled });
      if (!selectedKey && !disabled && controlledKey === undefined && !defaultSelectedKey) {
        setSelectedKey(tabId);
      }
      return () => {
        orderRef.current = orderRef.current.filter((t) => t.id !== tabId);
      };
    },
    [controlledKey, defaultSelectedKey, selectedKey, setSelectedKey],
  );

  const moveSelection = React.useCallback(
    (currentId: string, dir: 1 | -1 | 'first' | 'last') => {
      const enabled = orderRef.current.filter((t) => !t.disabled);
      if (enabled.length === 0) return;
      if (dir === 'first') {
        setSelectedKey(enabled[0]!.id);
        return;
      }
      if (dir === 'last') {
        setSelectedKey(enabled[enabled.length - 1]!.id);
        return;
      }
      const pos = enabled.findIndex((t) => t.id === currentId);
      const next = enabled[(pos + dir + enabled.length) % enabled.length];
      if (next) setSelectedKey(next.id);
    },
    [setSelectedKey],
  );

  const ctxVal: TabsCtx = {
    selectedKey,
    setSelectedKey,
    variant,
    orientation,
    align,
    isDisabled,
    registerTab,
    moveSelection,
  };

  if (render) return <TabsContext.Provider value={ctxVal}>{render(props)}</TabsContext.Provider>;

  return (
    <TabsContext.Provider value={ctxVal}>
      <Box
        id={id}
        className={className}
        dataKind="tabs"
        dataAttrs={{ orientation, variant }}
        style={composeStyles(
          {
            layout: {
              display: 'flex',
              direction: orientation === 'vertical' ? 'row' : 'column',
              gap: px(12),
              alignItems: orientation === 'vertical' ? 'start' : 'stretch',
            },
          },
          style,
        )}
      >
        {children}
      </Box>
    </TabsContext.Provider>
  );
}

export function TabsListContainer({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(TabsContext);
  return (
    <Box
      className={className}
      dataKind="tabs-list-container"
      style={composeStyles(
        {
          layout: {
            display: 'flex',
            direction: ctx?.orientation === 'vertical' ? 'column' : 'row',
            justifyContent: ctx?.align ?? 'start',
            overflow: 'auto',
          },
        },
        style,
      )}
    >
      {children}
    </Box>
  );
}

export function TabsList({
  'aria-label': ariaLabel,
  className,
  style,
  children,
}: {
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const ctx = React.useContext(TabsContext);
  const skin = useSkin(tabsContract.name);
  const vertical = ctx?.orientation === 'vertical';
  const secondary = ctx?.variant === 'secondary';
  return (
    <Box
      role="tablist"
      ariaLabel={ariaLabel}
      className={className}
      dataKind="tabs-list"
      style={composeStyles(
        secondary
          ? {
              layout: {
                display: 'inline-flex',
                direction: vertical ? 'column' : 'row',
                gap: px(4),
              },
              material: new SolidMaterial(transparentColor),
              border: {
                width: 0,
                style: 'solid',
                color: transparentColor,
                sides: vertical
                  ? { right: { width: 1, color: colorToken('border') } }
                  : { bottom: { width: 1, color: colorToken('border') } },
              },
            }
          : skin.style(
              'track',
              {
                layout: {
                  display: 'inline-flex',
                  direction: vertical ? 'column' : 'row',
                  gap: px(4),
                  padding: insets(4),
                },
                material: new SolidMaterial(colorToken('segmentTrack')),
                corners: corners(theme.palette.radii.control),
              },
              ['trough', 'surface'],
            ),
        style,
      )}
    >
      {children}
    </Box>
  );
}

export interface TabsTabProps {
  readonly id: string;
  readonly isDisabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

export function TabsTab({
  id,
  isDisabled = false,
  className,
  style,
  children,
}: TabsTabProps): React.ReactElement {
  const { theme } = useKgxUi();
  const ctx = React.useContext(TabsContext);
  const skin = useSkin(tabsContract.name);
  const rtl = useRtl();
  const disabled = Boolean(isDisabled || ctx?.isDisabled);
  const selected = ctx?.selectedKey === id;
  const secondary = ctx?.variant === 'secondary';
  const vertical = ctx?.orientation === 'vertical';

  const registerTab = ctx?.registerTab;
  React.useEffect(() => registerTab?.(id, disabled), [disabled, id, registerTab]);

  const handleKeyDown = (event: HostKeyEvent) => {
    if (!ctx) return;
    const key = readingKey(event.key, rtl);
    if ((vertical && key === 'ArrowDown') || (!vertical && key === 'ArrowRight')) {
      event.preventDefault();
      ctx.moveSelection(id, 1);
    } else if ((vertical && key === 'ArrowUp') || (!vertical && key === 'ArrowLeft')) {
      event.preventDefault();
      ctx.moveSelection(id, -1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      ctx.moveSelection(id, 'first');
    } else if (event.key === 'End') {
      event.preventDefault();
      ctx.moveSelection(id, 'last');
    }
  };

  return (
    <Pressable
      id={`tab-${id}`}
      role="tab"
      ariaSelected={selected}
      ariaControls={`panel-${id}`}
      tabIndex={selected ? 0 : -1}
      disabled={disabled}
      className={className}
      dataKind="tabs-tab"
      onActivate={() => {
        if (!disabled) ctx?.setSelectedKey(id);
      }}
      onKeyDown={handleKeyDown}
      style={composeStyles(
        secondary
          ? {
              layout: {
                display: 'inline-flex',
                direction: 'row',
                alignItems: 'center',
                gap: px(6),
                padding: insets(8, 12),
              },
              material: new SolidMaterial(transparentColor),
              border: {
                width: 0,
                style: 'solid',
                color: transparentColor,
                ...(selected
                  ? {
                      sides: vertical
                        ? { right: { width: 2, color: colorToken('accent') } }
                        : { bottom: { width: 2, color: colorToken('accent') } },
                    }
                  : {}),
              },
              opacity: disabled ? 0.4 : 1,
              cursor: disabled ? 'default' : 'pointer',
            }
          : skin.style(
              selected ? 'indicator' : 'segment',
              {
                layout: {
                  display: 'inline-flex',
                  direction: 'row',
                  alignItems: 'center',
                  gap: px(6),
                  padding: insets(6, 12),
                },
                material: new SolidMaterial(
                  selected ? colorToken('segmentThumb') : transparentColor,
                ),
                corners: corners(Math.max(4, theme.palette.radii.control - 2)),
                border: { width: 0, style: 'none', color: transparentColor },
                opacity: disabled ? 0.4 : 1,
                cursor: disabled ? 'default' : 'pointer',
              },
              selected ? ['knob', 'card'] : [],
            ),
        style,
      )}
    >
      {typeof children === 'string' || typeof children === 'number' ? (
        <Text size={13.5} weight={selected ? 600 : 500} tone={selected ? 'primary' : 'secondary'}>
          {children}
        </Text>
      ) : (
        children
      )}
    </Pressable>
  );
}

export function TabsIndicator(): React.ReactElement | null {
  return null;
}

export function TabsSeparator({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const ctx = React.useContext(TabsContext);
  return (
    <Separator
      isDecorative
      orientation={ctx?.orientation === 'vertical' ? 'horizontal' : 'vertical'}
      className={className}
      style={composeStyles(
        {
          layout:
            ctx?.orientation === 'vertical'
              ? { width: pct(100), height: px(1) }
              : { width: px(1), height: px(18), alignSelf: 'center' },
        },
        style,
      )}
    />
  );
}

export function TabsPanel({
  id,
  className,
  style,
  children,
}: {
  readonly id: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement | null {
  const ctx = React.useContext(TabsContext);
  if (ctx && ctx.selectedKey !== id) return null;
  return (
    <Stack
      id={`panel-${id}`}
      role="tabpanel"
      ariaLabelledBy={`tab-${id}`}
      gapPx={8}
      className={className}
      dataKind="tabs-panel"
      style={composeStyles({ layout: { flexGrow: 1, minWidth: px(0) } }, style)}
    >
      {children}
    </Stack>
  );
}

export const Tabs = Object.assign(TabsRoot, {
  ListContainer: TabsListContainer,
  List: TabsList,
  Tab: TabsTab,
  Indicator: TabsIndicator,
  Separator: TabsSeparator,
  Panel: TabsPanel,
});
