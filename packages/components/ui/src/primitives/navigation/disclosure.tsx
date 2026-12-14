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
import { composeStyles } from '../../styles/sheet.js';
import { Box, Pressable, Stack } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { useControllable } from '../kit/controllable.js';

interface DisclosureGroupCtx {
  readonly expandedKeys: ReadonlySet<string>;
  readonly toggleKey: (key: string) => void;
  readonly isDisabled: boolean;
}

const DisclosureGroupContext = React.createContext<DisclosureGroupCtx | null>(null);

export interface DisclosureGroupProps {
  readonly id?: string;
  readonly expandedKeys?: Iterable<string>;
  readonly defaultExpandedKeys?: Iterable<string>;
  readonly onExpandedChange?: (keys: Set<string>) => void;
  readonly allowsMultipleExpanded?: boolean;
  readonly isDisabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

export function DisclosureGroup({
  id,
  expandedKeys: controlledKeys,
  defaultExpandedKeys,
  onExpandedChange,
  allowsMultipleExpanded = false,
  isDisabled = false,
  className,
  style,
  children,
}: DisclosureGroupProps): React.ReactElement {
  const [uncontrolled, setUncontrolled] = React.useState<Set<string>>(() =>
    defaultExpandedKeys ? new Set(defaultExpandedKeys) : new Set(),
  );
  const expandedKeys = React.useMemo(
    () => (controlledKeys !== undefined ? new Set(controlledKeys) : uncontrolled),
    [controlledKeys, uncontrolled],
  );

  const toggleKey = React.useCallback(
    (key: string) => {
      if (isDisabled) return;
      const next = new Set(expandedKeys);
      if (next.has(key)) next.delete(key);
      else {
        if (!allowsMultipleExpanded) next.clear();
        next.add(key);
      }
      if (controlledKeys === undefined) setUncontrolled(next);
      onExpandedChange?.(next);
    },
    [allowsMultipleExpanded, controlledKeys, expandedKeys, isDisabled, onExpandedChange],
  );

  return (
    <DisclosureGroupContext.Provider value={{ expandedKeys, toggleKey, isDisabled }}>
      <Stack id={id} gapPx={8} className={className} dataKind="disclosure-group" style={style}>
        {children}
      </Stack>
    </DisclosureGroupContext.Provider>
  );
}

export interface DisclosureRenderState {
  readonly isExpanded: boolean;
  readonly isDisabled: boolean;
}

interface DisclosureCtx extends DisclosureRenderState {
  readonly panelId: string;
  readonly toggle: () => void;
}

const DisclosureContext = React.createContext<DisclosureCtx | null>(null);

export interface DisclosureProps {
  readonly id?: string;
  readonly isExpanded?: boolean;
  readonly defaultExpanded?: boolean;
  readonly onExpandedChange?: (expanded: boolean) => void;
  readonly isDisabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly render?: (props: DisclosureProps, state: DisclosureRenderState) => React.ReactElement;
  readonly children?: React.ReactNode | ((state: DisclosureRenderState) => React.ReactNode);
}

function DisclosureRoot(props: DisclosureProps): React.ReactElement {
  const {
    id: explicitId,
    isExpanded: controlledExpanded,
    defaultExpanded = false,
    onExpandedChange,
    isDisabled = false,
    className,
    style,
    render,
    children,
  } = props;
  const autoId = React.useId();
  const id = explicitId ?? autoId;
  const group = React.useContext(DisclosureGroupContext);
  const [localExpanded, setLocalExpanded] = useControllable(
    controlledExpanded,
    defaultExpanded,
    onExpandedChange,
  );
  const isGrouped = group !== null && explicitId !== undefined;
  const isExpanded = isGrouped ? group.expandedKeys.has(explicitId) : localExpanded;
  const effDisabled = isDisabled || Boolean(group?.isDisabled);

  const toggle = React.useCallback(() => {
    if (effDisabled) return;
    if (isGrouped) {
      group.toggleKey(explicitId);
      onExpandedChange?.(!isExpanded);
    } else {
      setLocalExpanded(!isExpanded);
    }
  }, [effDisabled, explicitId, group, isExpanded, isGrouped, onExpandedChange, setLocalExpanded]);

  const state: DisclosureRenderState = { isExpanded, isDisabled: effDisabled };
  const ctx: DisclosureCtx = { ...state, panelId: `${id}-panel`, toggle };

  return (
    <DisclosureContext.Provider value={ctx}>
      {render ? (
        render(props, state)
      ) : (
        <Stack id={id} gapPx={0} className={className} dataKind="disclosure" style={style}>
          {typeof children === 'function' ? children(state) : children}
        </Stack>
      )}
    </DisclosureContext.Provider>
  );
}

export function DisclosureHeading({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box
      role="heading"
      ariaLevel={3}
      className={className}
      dataKind="disclosure-heading"
      style={style}
    >
      {children}
    </Box>
  );
}

export function DisclosureTrigger({
  className,
  style,
  onPress,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onPress?: () => void;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(DisclosureContext);
  return (
    <Pressable
      ariaExpanded={ctx?.isExpanded}
      ariaControls={ctx?.panelId}
      disabled={ctx?.isDisabled}
      className={className}
      dataKind="disclosure-trigger"
      onActivate={() => {
        ctx?.toggle();
        onPress?.();
      }}
      style={composeStyles(
        {
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'between',
            gap: px(8),
            width: pct(100),
            padding: insets(10, 4),
          },
          material: new SolidMaterial(transparentColor),
          border: { width: 0, style: 'none', color: transparentColor },
          corners: corners(8),
          typography: { size: 14, weight: 500, color: colorToken('textPrimary') },
          opacity: ctx?.isDisabled ? 0.45 : 1,
          cursor: ctx?.isDisabled ? 'default' : 'pointer',
          states: ctx?.isDisabled
            ? undefined
            : { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
        },
        style,
      )}
    >
      {children}
    </Pressable>
  );
}

export function DisclosureIndicator({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(DisclosureContext);
  return (
    <Box
      ariaHidden
      className={className}
      dataKind="disclosure-indicator"
      style={composeStyles(
        {
          layout: { display: 'inline-flex', alignItems: 'center', flexShrink: 0 },
          typography: { color: colorToken('textMuted') },
          transform: ctx?.isExpanded ? { rotateDeg: 180 } : undefined,
          transitionMs: 160,
        },
        style,
      )}
    >
      {children ?? <KgxIcon name="chevron-down" size={15} strokeWidth={1.75} />}
    </Box>
  );
}

export function DisclosureContent({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement | null {
  const ctx = React.useContext(DisclosureContext);
  if (ctx && !ctx.isExpanded) return null;
  return (
    <Box
      id={ctx?.panelId}
      role="region"
      className={className}
      dataKind="disclosure-content"
      style={composeStyles({ layout: { padding: insets(4, 4, 12, 4) } }, style)}
    >
      {children}
    </Box>
  );
}

export function DisclosureBody({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box
      className={className}
      dataKind="disclosure-body"
      style={composeStyles(
        { typography: { size: 13.5, lineHeight: 1.5, color: colorToken('textSecondary') } },
        style,
      )}
    >
      {children}
    </Box>
  );
}

export const Disclosure = Object.assign(DisclosureRoot, {
  Heading: DisclosureHeading,
  Trigger: DisclosureTrigger,
  Indicator: DisclosureIndicator,
  Content: DisclosureContent,
  Body: DisclosureBody,
});
