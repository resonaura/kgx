/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  SolidMaterial,
  type BorderSpec,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Box, Row, Stack, Text } from '../elements.js';
import { Card } from '../display/card.js';
import { ButtonGroup, type ButtonGroupProps } from '../kit/button/group.js';
import {
  Disclosure,
  DisclosureContent,
  DisclosureIndicator,
  DisclosureTrigger,
} from '../navigation/disclosure.js';
import { Separator } from './separator.js';
import { usePlatformControlSize } from '../kit/controllable.js';
import { useFormStyle } from './style-context.js';

export type HorizontalAlignment = 'leading' | 'center' | 'trailing';
export type VerticalAlignment =
  'top' | 'center' | 'bottom' | 'firstTextBaseline' | 'lastTextBaseline';
export type Alignment =
  | 'center'
  | 'leading'
  | 'trailing'
  | 'top'
  | 'bottom'
  | 'topLeading'
  | 'topTrailing'
  | 'bottomLeading'
  | 'bottomTrailing';

function mapCrossAlign(
  a: HorizontalAlignment | VerticalAlignment | undefined,
): 'start' | 'center' | 'end' | undefined {
  if (!a) return undefined;
  if (a === 'leading' || a === 'top' || a === 'firstTextBaseline') return 'start';
  if (a === 'trailing' || a === 'bottom' || a === 'lastTextBaseline') return 'end';
  return 'center';
}

/** Vertical stack container composing `@kgx/ui` `Stack` with `alignment` and `spacing`. */
export function VStack({
  id,
  alignment = 'leading',
  spacing = 8,
  className,
  style,
  children,
}: {
  readonly id?: string;
  readonly alignment?: HorizontalAlignment;
  readonly spacing?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack
      id={id}
      gapPx={spacing}
      align={mapCrossAlign(alignment)}
      className={className}
      dataKind="vstack"
      style={style}
    >
      {children}
    </Stack>
  );
}

/** Horizontal stack container composing `@kgx/ui` `Row` with `alignment` and `spacing`. */
export function HStack({
  id,
  alignment = 'center',
  spacing = 8,
  wrap = false,
  className,
  style,
  children,
}: {
  readonly id?: string;
  readonly alignment?: VerticalAlignment;
  readonly spacing?: number;
  readonly wrap?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row
      id={id}
      gapPx={spacing}
      align={mapCrossAlign(alignment)}
      wrap={wrap}
      className={className}
      dataKind="hstack"
      style={style}
    >
      {children}
    </Row>
  );
}

/** Layered depth container stacking children cleanly inside a relative surface with 9-point alignment. */
export function ZStack({
  id,
  alignment = 'center',
  className,
  style,
  children,
}: {
  readonly id?: string;
  readonly alignment?: Alignment;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const justify =
    alignment.includes('Leading') || alignment === 'leading'
      ? 'start'
      : alignment.includes('Trailing') || alignment === 'trailing'
        ? 'end'
        : 'center';
  const align = alignment.startsWith('top')
    ? 'start'
    : alignment.startsWith('bottom')
      ? 'end'
      : 'center';

  const items = React.Children.toArray(children);
  return (
    <Box
      id={id}
      className={className}
      dataKind="zstack"
      style={composeStyles(
        {
          layout: {
            position: 'relative',
            display: 'grid',
            alignItems: align,
            justifyContent: justify,
          },
        },
        style,
      )}
    >
      {items.map((child, idx) => (
        <Box
          key={React.isValidElement(child) && child.key != null ? child.key : idx}
          style={{
            layout: {
              position: idx === 0 ? 'relative' : 'absolute',
              inset: idx === 0 ? undefined : insets(0),
              display: 'flex',
              alignItems: align,
              justifyContent: justify,
              zIndex: idx + 1,
            },
          }}
        >
          {child}
        </Box>
      ))}
    </Box>
  );
}

/** Flexible expanding spacer inside `VStack` / `HStack` respecting `minLength`. */
export function Spacer({
  minLength = 8,
  style,
}: {
  readonly minLength?: number;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  return (
    <Box
      ariaHidden
      dataKind="spacer"
      style={composeStyles(
        {
          layout: { flexGrow: 1, flexShrink: 1, minWidth: px(minLength), minHeight: px(minLength) },
        },
        style,
      )}
    />
  );
}

/** Logical grouping wrapper without introducing visual chrome or extra DOM margins. */
export function Group({ children }: { readonly children?: React.ReactNode }): React.ReactElement {
  return <>{children}</>;
}

/** Grouped card container with an optional styled header `label`. */
export function GroupBox({
  id,
  label,
  className,
  style,
  children,
}: {
  readonly id?: string;
  readonly label?: React.ReactNode;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Card
      id={id}
      variant="plain"
      paddingPx={14}
      radiusPx={12}
      className={className}
      style={composeStyles({ layout: { width: pct(100), gap: px(10) } }, style)}
    >
      {label !== undefined && (
        <Box style={{ layout: { padding: insets(0, 0, 2, 0) } }}>
          {typeof label === 'string' || typeof label === 'number' ? (
            <Text size={13} weight={600} tone="primary">
              {label}
            </Text>
          ) : (
            label
          )}
        </Box>
      )}
      <Stack gapPx={8} style={{ layout: { width: pct(100) } }}>
        {children}
      </Stack>
    </Card>
  );
}

/** Grouped form/list section supporting optional header, footer, and collapsible macOS disclosure mode. */
export function Section({
  id,
  header,
  footer,
  collapsible = false,
  isExpanded,
  defaultExpanded = true,
  onExpandedChange,
  className,
  style,
  children,
}: {
  readonly id?: string;
  readonly header?: React.ReactNode;
  readonly footer?: React.ReactNode;
  readonly collapsible?: boolean;
  readonly isExpanded?: boolean;
  readonly defaultExpanded?: boolean;
  readonly onExpandedChange?: (expanded: boolean) => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const formStyle = useFormStyle();
  const compact = usePlatformControlSize() === 'sm' && formStyle === 'grouped';
  const isGrouped = formStyle === 'grouped' || formStyle === 'columns' || formStyle === 'automatic';
  const sectionBorder: BorderSpec = { width: 1, style: 'solid', color: colorToken('borderSubtle') };

  const renderHeaderLabel = () =>
    typeof header === 'string' || typeof header === 'number' ? (
      <Text
        size={compact ? 13 : 11.5}
        weight={600}
        tone={compact ? 'primary' : 'muted'}
        style={{ typography: { letterSpacing: compact ? 0 : 0.04 } }}
      >
        {header}
      </Text>
    ) : (
      header
    );

  const items = React.Children.toArray(children);
  const body = (
    <Stack gapPx={0} style={{ layout: { width: pct(100) } }}>
      {items.map((child, idx) => (
        <React.Fragment key={React.isValidElement(child) && child.key != null ? child.key : idx}>
          {idx > 0 && isGrouped && (
            <Box
              style={{
                layout: { width: pct(100), padding: compact ? insets(0, 10) : insets(0, 0, 0, 14) },
              }}
            >
              <Separator />
            </Box>
          )}
          <Box
            style={{
              layout: {
                width: pct(100),
                ...(compact
                  ? {
                      display: 'flex',
                      direction: 'column',
                      justifyContent: 'center',
                      minHeight: px(37),
                      padding: insets(6, 10),
                    }
                  : { padding: isGrouped ? insets(10, 14) : insets(4, 0) }),
              },
            }}
          >
            {child}
          </Box>
        </React.Fragment>
      ))}
    </Stack>
  );

  const containerStyle = composeStyles(
    isGrouped
      ? {
          layout: { width: pct(100), overflow: 'hidden' },
          material: new SolidMaterial(colorToken('surfaceSecondary')),
          corners: corners(compact ? 12 : theme.palette.radii.card),
          border: compact ? undefined : sectionBorder,
        }
      : { layout: { width: pct(100) } },
    style,
  );

  if (collapsible) {
    return (
      <Stack
        id={id}
        gapPx={6}
        className={className}
        dataKind="section"
        style={{ layout: { width: pct(100) } }}
      >
        <Disclosure
          isExpanded={isExpanded}
          defaultExpanded={defaultExpanded}
          onExpandedChange={onExpandedChange}
        >
          <DisclosureTrigger>
            {renderHeaderLabel()}
            <DisclosureIndicator />
          </DisclosureTrigger>
          <DisclosureContent>
            <Box style={containerStyle}>{body}</Box>
          </DisclosureContent>
        </Disclosure>
        {footer !== undefined && (
          <Box style={{ layout: { padding: insets(0, 6) } }}>
            {typeof footer === 'string' || typeof footer === 'number' ? (
              <Text size={11.5} tone="muted">
                {footer}
              </Text>
            ) : (
              footer
            )}
          </Box>
        )}
      </Stack>
    );
  }

  return (
    <Stack
      id={id}
      gapPx={6}
      className={className}
      dataKind="section"
      style={{ layout: { width: pct(100) } }}
    >
      {header !== undefined && (
        <Box style={{ layout: { padding: insets(0, compact ? 10 : 12) } }}>
          {renderHeaderLabel()}
        </Box>
      )}
      <Box style={containerStyle}>{body}</Box>
      {footer !== undefined && (
        <Box style={{ layout: { padding: insets(0, 12) } }}>
          {typeof footer === 'string' || typeof footer === 'number' ? (
            <Text size={11.5} tone="muted">
              {footer}
            </Text>
          ) : (
            footer
          )}
        </Box>
      )}
    </Stack>
  );
}

/** Visual container joining related action buttons into a single strip via `ButtonGroup`. */
export function ControlGroup({
  orientation = 'horizontal',
  size = 'md',
  isDisabled = false,
  ...rest
}: ButtonGroupProps): React.ReactElement {
  return <ButtonGroup {...rest} orientation={orientation} size={size} isDisabled={isDisabled} />;
}

/** Key-value preference row displaying a leading label alongside trailing interactive content. */
export function LabeledContent({
  id,
  label,
  value,
  description,
  className,
  style,
  children,
}: {
  readonly id?: string;
  readonly label: React.ReactNode;
  readonly value?: React.ReactNode;
  readonly description?: React.ReactNode;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const formStyle = useFormStyle();
  const isColumns = formStyle === 'columns';
  const trailing =
    children ??
    (value !== undefined ? (
      typeof value === 'string' || typeof value === 'number' ? (
        <Text size={13} tone="secondary">
          {value}
        </Text>
      ) : (
        value
      )
    ) : null);

  return (
    <Row
      id={id}
      align="center"
      justify={isColumns ? 'start' : 'between'}
      gapPx={12}
      className={className}
      dataKind="labeled-content"
      style={composeStyles({ layout: { width: pct(100) } }, style)}
    >
      <Stack
        gapPx={2}
        style={
          isColumns
            ? { layout: { width: px(160), flexShrink: 0, alignItems: 'end' } }
            : { layout: { flexShrink: 1, minWidth: px(0) } }
        }
      >
        {typeof label === 'string' || typeof label === 'number' ? (
          <Text size={13} weight={500} tone="primary">
            {label}
          </Text>
        ) : (
          label
        )}
        {description !== undefined &&
          (typeof description === 'string' || typeof description === 'number' ? (
            <Text size={11.5} tone="muted">
              {description}
            </Text>
          ) : (
            description
          ))}
      </Stack>
      <Row
        align="center"
        justify="end"
        gapPx={8}
        style={{
          layout: {
            flexGrow: isColumns ? 1 : 0,
            flexShrink: isColumns ? 1 : 0,
            maxWidth: pct(70),
            minWidth: px(0),
          },
        }}
      >
        {trailing}
      </Row>
    </Row>
  );
}
