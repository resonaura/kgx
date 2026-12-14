/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../../styles/sheet.js';
import type { ControlSize } from '../../../tokens/controls.js';
import { useKgxUi } from '../../context.js';
import { Box, Pressable, Row, Stack, Text } from '../../elements.js';
import { useControllable } from '../../kit/controllable.js';

interface FloatingTocCtx {
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  readonly placement: 'left' | 'right';
}

const FloatingTocContext = React.createContext<FloatingTocCtx | null>(null);

function FloatingTocRoot({
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  placement = 'right',
  className,
  style,
  children,
}: {
  readonly placement?: 'left' | 'right';
  readonly triggerMode?: 'hover' | 'press';
  readonly open?: boolean;
  readonly defaultOpen?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const [open, setOpen] = useControllable(controlledOpen, defaultOpen, onOpenChange);
  return (
    <FloatingTocContext.Provider value={{ open, setOpen, placement }}>
      <Stack
        align={placement === 'left' ? 'start' : 'end'}
        gapPx={8}
        className={className}
        dataKind="floating-toc"
        style={style}
      >
        {children}
      </Stack>
    </FloatingTocContext.Provider>
  );
}

export function FloatingTocTrigger({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(FloatingTocContext);
  return (
    <Pressable
      ariaExpanded={ctx?.open}
      className={className}
      onActivate={() => ctx?.setOpen(!ctx.open)}
      style={composeStyles(
        {
          layout: { display: 'inline-flex', padding: insets(6, 10) },
          material: new SolidMaterial(colorToken('surfaceSecondary')),
          corners: corners(8),
          border: { width: 1, style: 'solid', color: colorToken('border') },
          cursor: 'pointer',
        },
        style,
      )}
    >
      {children}
    </Pressable>
  );
}

export function FloatingTocBar({
  active = false,
  level = 0,
}: {
  readonly active?: boolean;
  readonly level?: number;
}): React.ReactElement {
  return (
    <Box
      style={{
        layout: { width: px(active ? 20 : 12), height: px(2), margin: { left: px(level * 6) } },
        material: new SolidMaterial(active ? colorToken('accent') : colorToken('border')),
        corners: corners(2),
      }}
    />
  );
}

export function FloatingTocContent({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement | null {
  const { theme } = useKgxUi();
  const ctx = React.useContext(FloatingTocContext);
  if (ctx && !ctx.open) return null;
  return (
    <Stack
      gapPx={4}
      className={className}
      style={composeStyles(
        {
          layout: { minWidth: px(200), padding: insets(10) },
          material: new SolidMaterial(colorToken('surfaceElevated')),
          corners: corners(theme.palette.radii.panel),
          border: { width: 1, style: 'solid', color: colorToken('border') },
        },
        style,
      )}
    >
      {children}
    </Stack>
  );
}

export function FloatingTocItem({
  active = false,
  level = 0,
  onPress,
  children,
}: {
  readonly active?: boolean;
  readonly level?: number;
  readonly onPress?: () => void;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Pressable
      onActivate={onPress}
      style={{
        layout: { padding: insets(4, 8, 4, 8 + level * 12) },
        material: new SolidMaterial(active ? colorToken('selectionHighlight') : transparentColor),
        corners: corners(6),
        border: { width: 0, style: 'none', color: transparentColor },
        cursor: 'pointer',
      }}
    >
      <Text size={13} weight={active ? 600 : 400} tone={active ? 'accent' : 'secondary'}>
        {children}
      </Text>
    </Pressable>
  );
}

export const FloatingTOC = Object.assign(FloatingTocRoot, {
  Trigger: FloatingTocTrigger,
  Bar: FloatingTocBar,
  Content: FloatingTocContent,
  Item: FloatingTocItem,
});

export interface TimelineItemState {
  readonly index: number;
  readonly isLast: boolean;
  readonly status: 'default' | 'accent' | 'success' | 'warning' | 'danger';
}

const TimelineItemContext = React.createContext<TimelineItemState | null>(null);

export function useTimelineItem(): TimelineItemState | null {
  return React.useContext(TimelineItemContext);
}

function TimelineRoot({
  id,
  className,
  style,
  children,
}: {
  readonly id?: string;
  readonly axis?: 'vertical' | 'horizontal';
  readonly size?: ControlSize;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const nodes = React.Children.toArray(children);
  const count = nodes.filter((n) => React.isValidElement(n) && n.type === TimelineItem).length;
  let idx = 0;
  return (
    <Stack id={id} role="list" gapPx={0} className={className} dataKind="timeline" style={style}>
      {nodes.map((child, raw) => {
        if (
          !React.isValidElement<{ readonly status?: TimelineItemState['status'] }>(child) ||
          child.type !== TimelineItem
        )
          return child;
        const i = idx++;
        return (
          <TimelineItemContext.Provider
            key={child.key ?? raw}
            value={{ index: i, isLast: i === count - 1, status: child.props.status ?? 'default' }}
          >
            {child}
          </TimelineItemContext.Provider>
        );
      })}
    </Stack>
  );
}

export function TimelineItem({
  className,
  style,
  children,
}: {
  readonly status?: TimelineItemState['status'];
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row
      role="listitem"
      align="stretch"
      gapPx={12}
      className={className}
      dataKind="timeline-item"
      style={style}
    >
      {children}
    </Row>
  );
}

export function TimelineRail({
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
      align="center"
      gapPx={0}
      className={className}
      dataKind="timeline-rail"
      style={composeStyles({ layout: { width: px(20), flexShrink: 0 } }, style)}
    >
      {children}
    </Stack>
  );
}

export function TimelineMarker({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const item = React.useContext(TimelineItemContext);
  const tone =
    item?.status === 'success'
      ? 'success'
      : item?.status === 'warning'
        ? 'warning'
        : item?.status === 'danger'
          ? 'critical'
          : item?.status === 'accent'
            ? 'accent'
            : 'border';
  return (
    <Row
      align="center"
      justify="center"
      className={className}
      dataKind="timeline-marker"
      style={composeStyles(
        {
          layout: { width: px(12), height: px(12), flexShrink: 0, margin: insets(4, 0, 0, 0) },
          material: new SolidMaterial(colorToken(tone)),
          corners: corners(999, 'round'),
        },
        style,
      )}
    >
      {children}
    </Row>
  );
}

export function TimelineConnector({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement | null {
  const item = React.useContext(TimelineItemContext);
  if (item?.isLast) return null;
  return (
    <Box
      ariaHidden
      className={className}
      dataKind="timeline-connector"
      style={composeStyles(
        {
          layout: { width: px(2), flexGrow: 1, minHeight: px(20) },
          material: new SolidMaterial(colorToken('border')),
        },
        style,
      )}
    />
  );
}

export function TimelineContent({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const item = React.useContext(TimelineItemContext);
  return (
    <Stack
      gapPx={4}
      className={className}
      dataKind="timeline-content"
      style={composeStyles(
        { layout: { flexGrow: 1, padding: insets(0, 0, item?.isLast ? 0 : 16, 0) } },
        style,
      )}
    >
      {children}
    </Stack>
  );
}

export const Timeline = Object.assign(TimelineRoot, {
  Item: TimelineItem,
  Rail: TimelineRail,
  Marker: TimelineMarker,
  Connector: TimelineConnector,
  Content: TimelineContent,
});
