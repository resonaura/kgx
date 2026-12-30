/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, Glass, KgxIcon, KgxSwitch, Pressable, Row, Slider, Stack, Text } from '@kgx/ui';

/** Sizes of the panels in points, as the owner measured them. */
export const PANEL = {
  width: 308,
  radius: 14,
  padding: 5,
  row: 32,
  inset: 8,
  rowRadius: 7,
  circle: 28,
  symbol: 15,
} as const;

export function Panel({
  label,
  width = PANEL.width,
  children,
}: {
  readonly label: string;
  readonly width?: number;
  readonly children: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack
      role="group"
      ariaLabel={label}
      gapPx={0}
      paddingPx={PANEL.padding}
      style={{ layout: { width: px(width) } }}
    >
      {children}
    </Stack>
  );
}

export function PanelHeader({
  title,
  detail,
  checked,
  disabled = false,
  onChange,
}: {
  readonly title: string;
  readonly detail?: string;
  readonly checked?: boolean;
  readonly disabled?: boolean;
  readonly onChange?: (checked: boolean) => void;
}): React.ReactElement {
  return (
    <Row
      justify="between"
      style={{ layout: { height: px(PANEL.row), padding: insets(0, PANEL.inset), flexShrink: 0 } }}
    >
      <Text tone="primary" size={13} weight={600}>
        {title}
      </Text>
      {detail !== undefined && (
        <Text tone="secondary" size={13}>
          {detail}
        </Text>
      )}
      {checked !== undefined && (
        <KgxSwitch
          size="md"
          aria-label={title}
          checked={checked}
          disabled={disabled}
          onChange={onChange}
        />
      )}
    </Row>
  );
}

export function PanelSection({ children }: { readonly children: string }): React.ReactElement {
  return (
    <Box style={{ layout: { padding: insets(6, PANEL.inset, 3, PANEL.inset) } }}>
      <Text tone="secondary" size={11} weight={600}>
        {children}
      </Text>
    </Box>
  );
}

export function PanelNote({ children }: { readonly children: string }): React.ReactElement {
  return (
    <Box style={{ layout: { padding: insets(5, PANEL.inset) } }}>
      <Text tone="secondary" size={12}>
        {children}
      </Text>
    </Box>
  );
}

/** Compact secondary diagnostic lines shown when Option-clicking menu bar panels. */
export function PanelMeta({
  lines,
  indent = false,
}: {
  readonly lines: readonly (string | false | undefined)[];
  readonly indent?: boolean;
}): React.ReactElement | null {
  const shown = lines.filter((line): line is string => typeof line === 'string' && line !== '');
  if (shown.length === 0) return null;
  const left = indent ? PANEL.inset + PANEL.circle + PANEL.inset : PANEL.inset;
  return (
    <Stack gapPx={2} style={{ layout: { padding: insets(2, PANEL.inset, 4, left) } }}>
      {shown.map((line, index) => (
        <Text
          key={`${index}:${line}`}
          tone="secondary"
          size={11.5}
          style={{ typography: { lineHeight: 1.35, truncate: true } }}
        >
          {line}
        </Text>
      ))}
    </Stack>
  );
}

export function PanelLine(): React.ReactElement {
  return (
    <Box
      role="separator"
      style={{
        layout: { height: px(1), margin: insets(5, PANEL.inset), flexShrink: 0 },
        material: new SolidMaterial(colorToken('separator')),
      }}
    />
  );
}

/** The round button beside a row: in the accent colour while what it stands for is on. */
export function Disc({
  on,
  children,
}: {
  readonly on: boolean;
  readonly children: React.ReactNode;
}): React.ReactElement {
  return (
    <Box
      ariaHidden
      style={{
        layout: {
          width: px(PANEL.circle),
          height: px(PANEL.circle),
          flexShrink: 0,
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'center',
        },
        corners: corners(999, 'round'),
        material: new SolidMaterial(on ? colorToken('accent') : colorToken('glassWithinActive')),
        typography: { color: on ? colorToken('accentForeground') : colorToken('textPrimary') },
      }}
    >
      {children}
    </Box>
  );
}

export interface PanelRowProps {
  readonly label: string;
  readonly detail?: string;
  /** A symbol on a disc that shows whether the row is on. */
  readonly symbol?: React.ReactNode;
  /** An inline badge placed immediately before the label without a round disc (e.g. input source). */
  readonly badge?: React.ReactNode;
  readonly on?: boolean;
  readonly checked?: boolean;
  readonly trailing?: React.ReactNode;
  readonly expanded?: boolean;
  /** Whether the row heads a section, and looks as its title. */
  readonly heading?: boolean;
  readonly disabled?: boolean;
  readonly onActivate?: () => void;
}

export function PanelRow({
  label,
  detail,
  symbol,
  badge,
  on,
  checked,
  trailing,
  expanded,
  heading = false,
  disabled,
  onActivate,
}: PanelRowProps): React.ReactElement {
  const chosen = on ?? checked;
  return (
    <Pressable
      dataKind="shell-panel-row"
      disabled={disabled}
      ariaPressed={chosen}
      ariaExpanded={expanded}
      ariaLabel={detail === undefined ? label : `${label}, ${detail}`}
      onActivate={onActivate}
      style={{
        layout: {
          width: pct(100),
          minHeight: px(symbol ? PANEL.row + 4 : 26),
          padding: insets(symbol ? 4 : 3, PANEL.inset),
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(PANEL.inset),
          flexShrink: 0,
        },
        corners: corners(PANEL.rowRadius, 'superellipse', 1.4),
        material: new SolidMaterial(transparentColor),
        cursor: 'default',
        selectNone: true,
        states: {
          hover: { material: new SolidMaterial(colorToken('selectionHighlight')) },
          disabled: { opacity: 0.45 },
        },
      }}
    >
      {checked !== undefined && (
        <Box ariaHidden style={{ layout: { width: px(14), flexShrink: 0 } }}>
          {checked && <KgxIcon name="check" size={13} strokeWidth={2.4} />}
        </Box>
      )}
      {badge}
      {symbol !== undefined && <Disc on={on === true}>{symbol}</Disc>}
      <Stack gapPx={0} style={{ layout: { flexGrow: 1, minWidth: px(0), alignItems: 'start' } }}>
        <Text
          tone={heading ? 'secondary' : 'primary'}
          size={heading ? 11 : 13}
          weight={heading ? 600 : undefined}
          style={{ typography: { truncate: true } }}
        >
          {label}
        </Text>
        {detail !== undefined && (
          <Text tone="secondary" size={11} style={{ typography: { truncate: true } }}>
            {detail}
          </Text>
        )}
      </Stack>
      {trailing}
      {expanded !== undefined && (
        <KgxIcon
          name={expanded ? 'chevron-down' : 'chevron-right'}
          size={13}
          color={colorToken('textSecondary')}
        />
      )}
    </Pressable>
  );
}

export function PanelSlider({
  label,
  value,
  disabled,
  leading,
  trailing,
  onChange,
}: {
  readonly label: string;
  readonly value: number;
  readonly disabled?: boolean;
  readonly leading: React.ReactNode;
  readonly trailing: React.ReactNode;
  readonly onChange?: (value: number) => void;
}): React.ReactElement {
  return (
    <Row
      gapPx={8}
      style={{
        layout: { padding: insets(4, PANEL.inset), minHeight: px(PANEL.row) },
        typography: { color: colorToken('textSecondary') },
        ...(disabled ? { opacity: 0.45 } : {}),
      }}
    >
      {leading}
      <Slider
        aria-label={label}
        value={value}
        min={0}
        max={100}
        step={1}
        disabled={disabled}
        onChange={onChange}
        style={{ layout: { flexGrow: 1, minWidth: px(0) } }}
      />
      {trailing}
    </Row>
  );
}

/** A tile inside of a panel, as Control Center is made of. */
export function PanelGroup({
  children,
  grow,
}: {
  readonly children: React.ReactNode;
  readonly grow?: boolean;
}): React.ReactElement {
  return (
    <Glass
      paddingPx={5}
      radiusPx={12}
      style={{ layout: { minWidth: px(0), ...(grow ? { flexGrow: 1, width: pct(50) } : {}) } }}
    >
      {children}
    </Glass>
  );
}
