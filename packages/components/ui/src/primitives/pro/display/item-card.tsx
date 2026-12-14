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
import { useKgxUi } from '../../context.js';
import { Box, Grid, Heading, Pressable, Row, Stack, Text } from '../../elements.js';

export type ItemCardVariant = 'default' | 'secondary' | 'outline';

export interface ItemCardProps {
  readonly id?: string;
  readonly variant?: ItemCardVariant;
  readonly isPressable?: boolean;
  readonly onPress?: () => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly render?: (props: ItemCardProps) => React.ReactElement;
  readonly children?: React.ReactNode;
}

function ItemCardRoot(props: ItemCardProps): React.ReactElement {
  const { theme } = useKgxUi();
  const {
    id,
    variant = 'default',
    isPressable = false,
    onPress,
    className,
    style,
    render,
    children,
  } = props;
  if (render) return render(props);
  const bg =
    variant === 'secondary'
      ? colorToken('surfaceSecondary')
      : variant === 'outline'
        ? transparentColor
        : colorToken('card');
  const cardStyle = composeStyles(
    {
      layout: {
        display: 'flex',
        direction: 'row',
        alignItems: 'center',
        gap: px(12),
        width: pct(100),
        padding: insets(12, 14),
      },
      material: new SolidMaterial(bg),
      corners: corners(theme.palette.radii.card),
      border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
      cursor: isPressable || onPress ? 'pointer' : 'default',
      ...(isPressable || onPress
        ? { states: { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } } }
        : {}),
    },
    style,
  );
  if (isPressable || onPress) {
    return (
      <Pressable
        id={id}
        className={className}
        dataKind="item-card"
        onActivate={onPress}
        style={cardStyle}
      >
        {children}
      </Pressable>
    );
  }
  return (
    <Box id={id} className={className} dataKind="item-card" style={cardStyle}>
      {children}
    </Box>
  );
}

export function ItemCardIcon({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row
      align="center"
      justify="center"
      className={className}
      style={composeStyles(
        {
          layout: { width: px(36), height: px(36), flexShrink: 0 },
          material: new SolidMaterial(colorToken('surfaceSecondary')),
          corners: corners(10),
        },
        style,
      )}
    >
      {children}
    </Row>
  );
}

export function ItemCardContent({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack
      gapPx={2}
      className={className}
      style={composeStyles({ layout: { flexGrow: 1, minWidth: px(0) } }, style)}
    >
      {children}
    </Stack>
  );
}

export function ItemCardTitle({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Text size={14} weight={600} tone="primary" className={className} style={style}>
      {children}
    </Text>
  );
}

export function ItemCardDescription({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Text size={12.5} tone="muted" className={className} style={style}>
      {children}
    </Text>
  );
}

export function ItemCardAction({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row
      align="center"
      gapPx={6}
      className={className}
      style={composeStyles({ layout: { flexShrink: 0 } }, style)}
    >
      {children}
    </Row>
  );
}

export const ItemCard = Object.assign(ItemCardRoot, {
  Icon: ItemCardIcon,
  Content: ItemCardContent,
  Title: ItemCardTitle,
  Description: ItemCardDescription,
  Action: ItemCardAction,
});

export interface ItemCardGroupProps {
  readonly id?: string;
  readonly layout?: 'list' | 'grid';
  readonly variant?: ItemCardVariant;
  readonly columns?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function ItemCardGroupRoot({
  id,
  layout = 'list',
  columns = 2,
  className,
  style,
  children,
}: ItemCardGroupProps): React.ReactElement {
  const nodes = React.Children.toArray(children);
  const header = nodes.find((n) => React.isValidElement(n) && n.type === ItemCardGroupHeader);
  const items = nodes.filter((n) => n !== header);
  return (
    <Stack id={id} gapPx={12} className={className} dataKind="item-card-group" style={style}>
      {header}
      {layout === 'grid' ? (
        <Grid columns={columns} gapPx={12}>
          {items}
        </Grid>
      ) : (
        <Stack gapPx={8}>{items}</Stack>
      )}
    </Stack>
  );
}

export function ItemCardGroupHeader({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack gapPx={2} className={className} style={style}>
      {children}
    </Stack>
  );
}

export function ItemCardGroupTitle({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Heading level={3} size={15} weight={600} className={className} style={style}>
      {children}
    </Heading>
  );
}

export function ItemCardGroupDescription({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Text size={13} tone="muted" className={className} style={style}>
      {children}
    </Text>
  );
}

export const ItemCardGroup = Object.assign(ItemCardGroupRoot, {
  Header: ItemCardGroupHeader,
  Title: ItemCardGroupTitle,
  Description: ItemCardGroupDescription,
});
