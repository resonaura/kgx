/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import { inputContract } from '@kgx/contracts';
import { useSkin } from '../../design/skin.js';
import { INSIDE_LAYER } from '../../styles/feedback.js';
import { composeStyles } from '../../styles/sheet.js';
import { CONTROL_SIZES, type ControlSize } from '../../tokens/controls.js';
import { useKgxUi } from '../context.js';
import { Pressable, Row, Stack, Text } from '../elements.js';
import { useControllable } from '../kit/controllable.js';
import { Popover } from '../kit/picker/menu.js';
import { FieldContext } from '../form/context.js';
import { RangeCalendar } from './range-calendar.js';
import { DatePickerTriggerIndicator } from './pickers.js';
import {
  formatCalendarDate,
  parseDate,
  type DateRangeValue,
  type DateValue,
  type NormalizedDateRange,
} from './model.js';
import { useSay, useUiLanguage } from '../provider/language.js';

interface DateRangePickerCtx {
  readonly id: string;
  readonly value: NormalizedDateRange | null;
  readonly setValue: (range: NormalizedDateRange) => void;
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  readonly isDisabled: boolean;
  readonly isInvalid: boolean;
  readonly minValue?: DateValue;
  readonly maxValue?: DateValue;
  readonly locale?: string;
  readonly calendarSystem?: string;
  readonly size: ControlSize;
}

const DateRangePickerContext = React.createContext<DateRangePickerCtx | null>(null);

export interface DateRangePickerProps {
  readonly id?: string;
  readonly startName?: string;
  readonly endName?: string;
  readonly value?: DateRangeValue | null;
  readonly defaultValue?: DateRangeValue | null;
  readonly onChange?: (range: NormalizedDateRange) => void;
  readonly isOpen?: boolean;
  readonly defaultOpen?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly minValue?: DateValue;
  readonly maxValue?: DateValue;
  readonly locale?: string;
  readonly calendarSystem?: string;
  readonly isDisabled?: boolean;
  readonly isInvalid?: boolean;
  readonly isRequired?: boolean;
  readonly fullWidth?: boolean;
  readonly size?: ControlSize;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function normalizeDrp(v: DateRangeValue | null | undefined): NormalizedDateRange | null {
  if (!v) return null;
  const start = parseDate(v.start);
  const end = parseDate(v.end);
  return start.compare(end) <= 0 ? { start, end } : { start: end, end: start };
}

function DateRangePickerRoot({
  id: explicitId,
  value: controlledValue,
  defaultValue,
  onChange,
  isOpen: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  minValue,
  maxValue,
  locale: ownLocale,
  calendarSystem,
  isDisabled = false,
  isInvalid = false,
  isRequired = false,
  fullWidth = false,
  size = 'md',
  className,
  style,
  children,
}: DateRangePickerProps): React.ReactElement {
  const spokenLocale = useUiLanguage().locale;
  const locale = ownLocale ?? spokenLocale;
  const autoId = React.useId();
  const id = explicitId ?? autoId;
  const controlledNorm = controlledValue === undefined ? undefined : normalizeDrp(controlledValue);
  const [value, setValue] = useControllable<NormalizedDateRange | null, NormalizedDateRange>(
    controlledNorm,
    normalizeDrp(defaultValue),
    onChange,
  );
  const [open, setOpen] = useControllable(controlledOpen, defaultOpen, onOpenChange);

  const handleSelect = (next: NormalizedDateRange) => {
    setValue(next);
    setOpen(false);
  };

  return (
    <FieldContext.Provider
      value={{
        id,
        labelId: `${id}-label`,
        descriptionId: `${id}-desc`,
        errorId: `${id}-error`,
        isDisabled,
        isReadOnly: false,
        isRequired,
        isInvalid,
        validationErrors: [],
        fullWidth,
      }}
    >
      <DateRangePickerContext.Provider
        value={{
          id,
          value,
          setValue: handleSelect,
          open,
          setOpen,
          isDisabled,
          isInvalid,
          minValue,
          maxValue,
          locale,
          calendarSystem,
          size,
        }}
      >
        <Stack
          gapPx={6}
          className={className}
          dataKind="date-range-picker"
          style={composeStyles(fullWidth ? { layout: { width: pct(100) } } : undefined, style)}
        >
          {children ?? <DateRangePickerPopover />}
        </Stack>
      </DateRangePickerContext.Provider>
    </FieldContext.Provider>
  );
}

export function DateRangePickerRangeSeparator({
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
      {children ?? '–'}
    </Text>
  );
}

export function DateRangePickerTrigger({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  const { theme } = useKgxUi();
  const drp = React.useContext(DateRangePickerContext);
  const skin = useSkin(inputContract.name, { size: drp?.size ?? 'md' });
  const dim = CONTROL_SIZES[drp?.size ?? 'md'];
  return (
    <Pressable
      ariaExpanded={drp?.open}
      ariaHasPopup="dialog"
      disabled={drp?.isDisabled}
      className={className}
      dataKind="date-range-picker-trigger"
      onActivate={() => drp && !drp.isDisabled && drp.setOpen(!drp.open)}
      style={composeStyles(
        skin.style(
          'field',
          {
            layout: {
              display: 'inline-flex',
              direction: 'row',
              alignItems: 'center',
              justifyContent: 'between',
              gap: px(10),
              minHeight: px(dim.height),
              minWidth: px(240),
              padding: insets(0, 12),
            },
            material: new SolidMaterial(colorToken('card')),
            corners: corners(theme.palette.radii.field),
            border: {
              width: 1,
              style: 'solid',
              color: drp?.isInvalid ? colorToken('critical') : colorToken('border'),
            },
            opacity: drp?.isDisabled ? 0.5 : 1,
            cursor: drp?.isDisabled ? 'default' : 'pointer',
          },
          ['field', 'card'],
        ),
        style,
      )}
    >
      {children ?? (
        <>
          <Row gapPx={6} align="center">
            <Text size={13.5} tone={drp?.value ? 'primary' : 'muted'}>
              {drp?.value
                ? formatCalendarDate(drp.value.start, drp.locale, drp.calendarSystem)
                : t('Start date')}
            </Text>
            <DateRangePickerRangeSeparator />
            <Text size={13.5} tone={drp?.value ? 'primary' : 'muted'}>
              {drp?.value
                ? formatCalendarDate(drp.value.end, drp.locale, drp.calendarSystem)
                : t('End date')}
            </Text>
          </Row>
          <DatePickerTriggerIndicator />
        </>
      )}
    </Pressable>
  );
}

export function DateRangePickerPopover({
  trigger,
  children,
}: {
  readonly trigger?: React.ReactNode;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  const drp = React.useContext(DateRangePickerContext);
  return (
    <Popover
      baseId={drp?.id ?? 'date-range-picker'}
      open={Boolean(drp?.open)}
      minWidth={268}
      maxHeight={400}
      paddingPx={4}
      ariaLabel={t('Choose date range')}
      onOpenChange={(next) => drp?.setOpen(next)}
      trigger={trigger ?? <DateRangePickerTrigger />}
    >
      {children ?? (
        <RangeCalendar
          style={INSIDE_LAYER}
          value={drp?.value}
          minValue={drp?.minValue}
          maxValue={drp?.maxValue}
          locale={drp?.locale}
          calendarSystem={drp?.calendarSystem}
          isDisabled={drp?.isDisabled}
          onChange={(next) => drp?.setValue(next)}
        />
      )}
    </Popover>
  );
}

export const DateRangePicker = Object.assign(DateRangePickerRoot, {
  Root: DateRangePickerRoot,
  Trigger: DateRangePickerTrigger,
  TriggerIndicator: DatePickerTriggerIndicator,
  RangeSeparator: DateRangePickerRangeSeparator,
  Popover: DateRangePickerPopover,
});
