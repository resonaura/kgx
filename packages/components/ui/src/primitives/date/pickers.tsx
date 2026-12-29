/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import { inputContract } from '@kgx/contracts';
import { useSkin } from '../../design/skin.js';
import { INSIDE_LAYER } from '../../styles/feedback.js';
import { composeStyles } from '../../styles/sheet.js';
import { CONTROL_SIZES, type ControlSize } from '../../tokens/controls.js';
import { useKgxUi } from '../context.js';
import { Box, Pressable, Stack, Text } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { useControllable } from '../kit/controllable.js';
import { Popover } from '../kit/picker/menu.js';
import { FieldContext } from '../form/context.js';
import { Calendar } from './calendar.js';
import { CalendarDate, formatCalendarDate, parseDateOptional, type DateValue } from './model.js';
import { useSay, useUiLanguage } from '../provider/language.js';

interface DatePickerCtx {
  readonly id: string;
  readonly value: CalendarDate | null;
  readonly setValue: (date: CalendarDate) => void;
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  readonly isDisabled: boolean;
  readonly isInvalid: boolean;
  readonly minValue?: DateValue;
  readonly maxValue?: DateValue;
  readonly locale?: string;
  readonly calendarSystem?: string;
  readonly placeholder: string;
  readonly size: ControlSize;
}

const DatePickerContext = React.createContext<DatePickerCtx | null>(null);

export interface DatePickerProps {
  readonly id?: string;
  readonly name?: string;
  readonly value?: DateValue | null;
  readonly defaultValue?: DateValue | null;
  readonly onChange?: (value: CalendarDate) => void;
  readonly isOpen?: boolean;
  readonly defaultOpen?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly minValue?: DateValue;
  readonly maxValue?: DateValue;
  readonly locale?: string;
  readonly calendarSystem?: string;
  readonly placeholder?: string;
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

function DatePickerRoot({
  id: explicitId,
  name,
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
  placeholder: ownPlaceholder,
  isDisabled = false,
  isInvalid = false,
  isRequired = false,
  fullWidth = false,
  size = 'md',
  className,
  style,
  children,
}: DatePickerProps): React.ReactElement {
  const spokenLocale = useUiLanguage().locale;
  const locale = ownLocale ?? spokenLocale;
  const t = useSay();
  const placeholder = ownPlaceholder ?? t('Select date');
  const autoId = React.useId();
  const id = explicitId ?? autoId;
  const controlledParsed =
    controlledValue === undefined ? undefined : parseDateOptional(controlledValue);
  const [value, setValue] = useControllable<CalendarDate | null, CalendarDate>(
    controlledParsed,
    parseDateOptional(defaultValue),
    onChange,
  );
  const [open, setOpen] = useControllable(controlledOpen, defaultOpen, onOpenChange);

  const handleSelect = (next: CalendarDate) => {
    setValue(next);
    setOpen(false);
  };

  const ctxVal: DatePickerCtx = {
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
    placeholder,
    size,
  };

  return (
    <FieldContext.Provider
      value={{
        id,
        labelId: `${id}-label`,
        descriptionId: `${id}-desc`,
        errorId: `${id}-error`,
        name,
        value: value?.toString() ?? '',
        isDisabled,
        isReadOnly: false,
        isRequired,
        isInvalid,
        validationErrors: [],
        fullWidth,
      }}
    >
      <DatePickerContext.Provider value={ctxVal}>
        <Stack
          gapPx={6}
          className={className}
          dataKind="date-picker"
          style={composeStyles(fullWidth ? { layout: { width: pct(100) } } : undefined, style)}
        >
          {children ?? (
            <DatePickerPopover>
              <Calendar
                style={INSIDE_LAYER}
                value={value}
                minValue={minValue}
                maxValue={maxValue}
                locale={locale}
                calendarSystem={calendarSystem}
                isDisabled={isDisabled}
                onChange={(d) => {
                  if (d instanceof CalendarDate) handleSelect(d);
                }}
              />
            </DatePickerPopover>
          )}
        </Stack>
      </DatePickerContext.Provider>
    </FieldContext.Provider>
  );
}

export function DatePickerTrigger({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const dp = React.useContext(DatePickerContext);
  const skin = useSkin(inputContract.name, { size: dp?.size ?? 'md' });
  const dim = CONTROL_SIZES[dp?.size ?? 'md'];
  return (
    <Pressable
      ariaExpanded={dp?.open}
      ariaHasPopup="dialog"
      disabled={dp?.isDisabled}
      className={className}
      dataKind="date-picker-trigger"
      onActivate={() => dp && !dp.isDisabled && dp.setOpen(!dp.open)}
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
              minWidth: px(180),
              padding: insets(0, 12),
            },
            material: new SolidMaterial(colorToken('card')),
            corners: corners(theme.palette.radii.field),
            border: {
              width: 1,
              style: 'solid',
              color: dp?.isInvalid ? colorToken('critical') : colorToken('border'),
            },
            opacity: dp?.isDisabled ? 0.5 : 1,
            cursor: dp?.isDisabled ? 'default' : 'pointer',
          },
          ['field', 'card'],
        ),
        style,
      )}
    >
      {children ?? (
        <>
          <Text size={13.5} tone={dp?.value ? 'primary' : 'muted'}>
            {dp?.value
              ? formatCalendarDate(dp.value, dp.locale, dp.calendarSystem)
              : dp?.placeholder}
          </Text>
          <DatePickerTriggerIndicator />
        </>
      )}
    </Pressable>
  );
}

export function DatePickerTriggerIndicator({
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
      ariaHidden
      className={className}
      style={composeStyles({ typography: { color: colorToken('textMuted') } }, style)}
    >
      {children ?? <KgxIcon name="calendar" size={15} strokeWidth={1.55} />}
    </Box>
  );
}

export function DatePickerPopover({
  trigger,
  children,
}: {
  readonly trigger?: React.ReactNode;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  const dp = React.useContext(DatePickerContext);
  return (
    <Popover
      baseId={dp?.id ?? 'date-picker'}
      open={Boolean(dp?.open)}
      minWidth={268}
      maxHeight={380}
      paddingPx={4}
      ariaLabel={t('Choose date')}
      onOpenChange={(next) => dp?.setOpen(next)}
      trigger={trigger ?? <DatePickerTrigger />}
    >
      {children ?? (
        <Calendar
          style={INSIDE_LAYER}
          value={dp?.value}
          minValue={dp?.minValue}
          maxValue={dp?.maxValue}
          locale={dp?.locale}
          calendarSystem={dp?.calendarSystem}
          isDisabled={dp?.isDisabled}
          onChange={(d) => {
            if (d instanceof CalendarDate) dp?.setValue(d);
          }}
        />
      )}
    </Popover>
  );
}

export const DatePicker = Object.assign(DatePickerRoot, {
  Root: DatePickerRoot,
  Trigger: DatePickerTrigger,
  TriggerIndicator: DatePickerTriggerIndicator,
  Popover: DatePickerPopover,
});
