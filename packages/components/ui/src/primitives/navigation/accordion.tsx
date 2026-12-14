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
import { useKgxUi } from '../context.js';
import { Box, Pressable, Stack } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { Separator } from '../layout/separator.js';
import { useControllable } from '../kit/controllable.js';

interface AccordionCtx {
  readonly expandedKeys: ReadonlySet<string>;
  readonly toggleKey: (key: string) => void;
  readonly isDisabled: boolean;
  readonly variant: 'default' | 'surface';
  readonly hideSeparator: boolean;
}

const AccordionContext = React.createContext<AccordionCtx | null>(null);

interface AccordionItemCtx {
  readonly id: string;
  readonly isExpanded: boolean;
  readonly isDisabled: boolean;
  readonly toggle: () => void;
}

const AccordionItemContext = React.createContext<AccordionItemCtx | null>(null);

export interface AccordionProps {
  readonly id?: string;
  readonly allowsMultipleExpanded?: boolean;
  readonly expandedKeys?: Iterable<string>;
  readonly defaultExpandedKeys?: Iterable<string>;
  readonly onExpandedChange?: (keys: Set<string>) => void;
  readonly isDisabled?: boolean;
  readonly variant?: 'default' | 'surface';
  readonly hideSeparator?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly render?: (props: AccordionProps) => React.ReactElement;
  readonly children?: React.ReactNode;
}

function AccordionRoot(props: AccordionProps): React.ReactElement {
  const {
    id,
    allowsMultipleExpanded = false,
    expandedKeys: controlledKeys,
    defaultExpandedKeys,
    onExpandedChange,
    isDisabled = false,
    variant = 'default',
    hideSeparator = false,
    className,
    style,
    render,
    children,
  } = props;
  const { theme } = useKgxUi();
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

  const ctxVal: AccordionCtx = { expandedKeys, toggleKey, isDisabled, variant, hideSeparator };
  const items = React.Children.toArray(children);

  if (render) {
    return <AccordionContext.Provider value={ctxVal}>{render(props)}</AccordionContext.Provider>;
  }

  return (
    <AccordionContext.Provider value={ctxVal}>
      <Stack
        id={id}
        gapPx={variant === 'surface' ? 8 : 0}
        className={className}
        dataKind="accordion"
        style={composeStyles(
          {
            layout: { width: pct(100) },
            ...(variant === 'default'
              ? {
                  material: new SolidMaterial(transparentColor),
                  corners: corners(theme.palette.radii.card),
                }
              : {}),
          },
          style,
        )}
      >
        {items.map((child, index) => (
          <React.Fragment
            key={React.isValidElement(child) && child.key != null ? child.key : index}
          >
            {variant === 'default' && !hideSeparator && index > 0 && <Separator isDecorative />}
            {child}
          </React.Fragment>
        ))}
      </Stack>
    </AccordionContext.Provider>
  );
}

export interface AccordionItemProps {
  readonly id?: string;
  readonly isExpanded?: boolean;
  readonly defaultExpanded?: boolean;
  readonly isDisabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

export function AccordionItem({
  id: explicitId,
  isExpanded: controlledExpanded,
  defaultExpanded = false,
  isDisabled = false,
  className,
  style,
  children,
}: AccordionItemProps): React.ReactElement {
  const { theme } = useKgxUi();
  const autoId = React.useId();
  const id = explicitId ?? autoId;
  const acc = React.useContext(AccordionContext);
  const [localExpanded, setLocalExpanded] = useControllable(controlledExpanded, defaultExpanded);
  const isExpanded = acc ? acc.expandedKeys.has(id) : localExpanded;
  const effDisabled = isDisabled || Boolean(acc?.isDisabled);

  const toggle = React.useCallback(() => {
    if (effDisabled) return;
    if (acc) acc.toggleKey(id);
    else setLocalExpanded(!isExpanded);
  }, [acc, effDisabled, id, isExpanded, setLocalExpanded]);

  const surfaceStyle: UiStyleSpec | undefined =
    acc?.variant === 'surface'
      ? {
          layout: { padding: insets(2, 12) },
          material: new SolidMaterial(colorToken('card')),
          corners: corners(theme.palette.radii.card),
          border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
        }
      : undefined;

  return (
    <AccordionItemContext.Provider value={{ id, isExpanded, isDisabled: effDisabled, toggle }}>
      <Stack
        id={id}
        gapPx={0}
        className={className}
        dataKind="accordion-item"
        dataAttrs={{ expanded: isExpanded ? 'true' : undefined }}
        style={composeStyles(surfaceStyle, style)}
      >
        {children}
      </Stack>
    </AccordionItemContext.Provider>
  );
}

export function AccordionHeading({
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
      dataKind="accordion-heading"
      style={style}
    >
      {children}
    </Box>
  );
}

export function AccordionTrigger({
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
  const item = React.useContext(AccordionItemContext);
  return (
    <Pressable
      ariaExpanded={item?.isExpanded}
      ariaControls={item ? `${item.id}-panel` : undefined}
      disabled={item?.isDisabled}
      className={className}
      dataKind="accordion-trigger"
      onActivate={() => {
        item?.toggle();
        onPress?.();
      }}
      style={composeStyles(
        {
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'between',
            gap: px(12),
            width: pct(100),
            padding: insets(12, 4),
          },
          material: new SolidMaterial(transparentColor),
          border: { width: 0, style: 'none', color: transparentColor },
          corners: corners(8),
          typography: { size: 14, weight: 500, color: colorToken('textPrimary') },
          opacity: item?.isDisabled ? 0.45 : 1,
          cursor: item?.isDisabled ? 'default' : 'pointer',
          states: item?.isDisabled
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

export function AccordionIndicator({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const item = React.useContext(AccordionItemContext);
  return (
    <Box
      ariaHidden
      className={className}
      dataKind="accordion-indicator"
      style={composeStyles(
        {
          layout: { display: 'inline-flex', alignItems: 'center', flexShrink: 0 },
          typography: { color: colorToken('textMuted') },
          transform: item?.isExpanded ? { rotateDeg: 180 } : undefined,
          transitionMs: 160,
        },
        style,
      )}
    >
      {children ?? <KgxIcon name="chevron-down" size={15} strokeWidth={1.75} />}
    </Box>
  );
}

export function AccordionPanel({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement | null {
  const item = React.useContext(AccordionItemContext);
  if (item && !item.isExpanded) return null;
  return (
    <Box
      id={item ? `${item.id}-panel` : undefined}
      role="region"
      className={className}
      dataKind="accordion-panel"
      style={composeStyles({ layout: { padding: insets(2, 4, 14, 4) } }, style)}
    >
      {children}
    </Box>
  );
}

export function AccordionBody({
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
      dataKind="accordion-body"
      style={composeStyles(
        { typography: { size: 13.5, lineHeight: 1.5, color: colorToken('textSecondary') } },
        style,
      )}
    >
      {children}
    </Box>
  );
}

export const Accordion = Object.assign(AccordionRoot, {
  Item: AccordionItem,
  Heading: AccordionHeading,
  Trigger: AccordionTrigger,
  Indicator: AccordionIndicator,
  Panel: AccordionPanel,
  Body: AccordionBody,
});
