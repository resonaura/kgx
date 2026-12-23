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
import { useRetroLook } from '../../tokens/retro.js';
import { Box, Grid, Pressable, Text } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { CalendarContext } from './calendar-context.js';
import { CalendarHeading } from './calendar-parts.js';
import { today } from './model.js';

export function CalendarYearPickerTrigger({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const cal = React.useContext(CalendarContext);
  const retro = useRetroLook();
  return (
    <Pressable
      ariaExpanded={cal?.yearPickerOpen}
      disabled={cal?.isDisabled}
      className={className}
      dataKind="calendar-year-trigger"
      onActivate={() => cal?.setYearPickerOpen(!cal.yearPickerOpen)}
      style={composeStyles(
        {
          layout: {
            display: 'inline-flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(4),
            padding: insets(retro?.kind === 'classic' ? 2 : 4, 8),
          },
          material: new SolidMaterial(transparentColor),
          corners: corners(retro ? retro.radii.control : 8),
          border: { width: 0, style: 'none', color: transparentColor },
          cursor: 'pointer',
          states: { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
        },
        style,
      )}
    >
      {children}
    </Pressable>
  );
}

export function CalendarYearPickerTriggerHeading(props: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return <CalendarHeading {...props} />;
}

export function CalendarYearPickerTriggerIndicator({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const cal = React.useContext(CalendarContext);
  const retro = useRetroLook();
  return (
    <Box
      ariaHidden
      className={className}
      style={composeStyles(
        {
          transform: cal?.yearPickerOpen ? { rotateDeg: 180 } : undefined,
          transitionMs: retro ? retro.motion.transitionMs : 140,
        },
        style,
      )}
    >
      {children ?? (
        <KgxIcon
          name="chevron-down"
          size={13}
          strokeWidth={1.8}
          color={retro ? retro.headerTextColor : undefined}
        />
      )}
    </Box>
  );
}

export function CalendarYearPickerGrid({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement | null {
  const cal = React.useContext(CalendarContext);
  if (cal && !cal.yearPickerOpen) return null;
  return (
    <Box className={className} dataKind="calendar-year-grid" style={style}>
      {children}
    </Box>
  );
}

export function CalendarYearPickerGridBody({
  startYear,
  endYear,
  className,
  style,
  children,
}: {
  readonly startYear?: number;
  readonly endYear?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: (year: number) => React.ReactNode;
}): React.ReactElement {
  const cal = React.useContext(CalendarContext);
  const center = cal?.visibleYear ?? today().year;
  const from = startYear ?? center - 6;
  const to = endYear ?? center + 5;
  const years = Array.from({ length: Math.max(1, to - from + 1) }, (_, i) => from + i);
  return (
    <Grid
      columns={3}
      gapPx={6}
      className={className}
      style={composeStyles({ layout: { width: pct(100) } }, style)}
    >
      {years.map((year) =>
        children ? (
          <React.Fragment key={year}>{children(year)}</React.Fragment>
        ) : (
          <CalendarYearPickerCell key={year} year={year} />
        ),
      )}
    </Grid>
  );
}

export function CalendarYearPickerCell({
  year,
  className,
  style,
}: {
  readonly year: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const cal = React.useContext(CalendarContext);
  const selected = cal?.visibleYear === year;
  return (
    <Pressable
      ariaSelected={selected}
      className={className}
      onActivate={() => cal?.selectYear(year)}
      style={composeStyles(
        {
          layout: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            height: px(32),
          },
          material: new SolidMaterial(selected ? colorToken('accent') : transparentColor),
          corners: corners(theme.palette.radii.control),
          border: { width: 0, style: 'none', color: transparentColor },
          cursor: 'pointer',
          states: {
            hover: {
              material: new SolidMaterial(
                selected ? colorToken('accentHover') : colorToken('surfaceHover'),
              ),
            },
          },
        },
        style,
      )}
    >
      <Text
        size={13}
        weight={selected ? 600 : 400}
        style={{
          typography: {
            color: selected ? colorToken('accentForeground') : colorToken('textPrimary'),
            tabularNums: true,
          },
        }}
      >
        {year}
      </Text>
    </Pressable>
  );
}
