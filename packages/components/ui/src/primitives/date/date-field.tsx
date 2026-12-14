/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { pct, type UiStyleSpec } from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import type { ControlSize } from '../../tokens/controls.js';
import { Stack } from '../elements.js';
import { useControllable } from '../kit/controllable.js';
import {
  FieldContext,
  FormValidationContext,
  normalizeValidationErrors,
  resolveFormErrors,
  useSurfaceVariant,
  type FieldValidateFn,
} from '../form/context.js';
import {
  CalendarDateTime,
  daysInMonth,
  isDateOutOfBounds,
  parseDateTime,
  today,
  type DateValue,
} from './model.js';
import { buildDateSegments } from './date-format.js';
import {
  DateFieldContext,
  DateFieldGroup,
  DateFieldInput,
  DateFieldInputContainer,
  DateFieldPrefix,
  DateFieldSegment,
  DateFieldSuffix,
  type DateSegmentData,
  type DateSegmentType,
} from './date-segments.js';

export {
  DateFieldGroup,
  DateFieldInputContainer,
  DateFieldInput,
  DateFieldSegment,
  DateFieldPrefix,
  DateFieldSuffix,
  type DateSegmentType,
  type DateSegmentData,
};

export interface DateFieldRenderState {
  readonly value: CalendarDateTime | null;
  readonly isFocused: boolean;
  readonly isFocusWithin: boolean;
  readonly isFocusVisible: boolean;
  readonly isDisabled: boolean;
  readonly isReadOnly: boolean;
  readonly isInvalid: boolean;
}

export interface DateFieldProps {
  readonly id?: string;
  readonly name?: string;
  readonly value?: DateValue | null;
  readonly defaultValue?: DateValue | null;
  readonly placeholderValue?: DateValue;
  readonly onChange?: (value: CalendarDateTime | null) => void;
  readonly minValue?: DateValue;
  readonly maxValue?: DateValue;
  readonly isDateUnavailable?: (date: CalendarDateTime) => boolean;
  readonly granularity?: 'day' | 'hour' | 'minute' | 'second';
  readonly hourCycle?: 12 | 24;
  readonly shouldForceLeadingZeros?: boolean;
  readonly isRequired?: boolean;
  readonly isInvalid?: boolean;
  readonly validate?: FieldValidateFn<CalendarDateTime | null>;
  readonly validationErrors?: string | readonly string[];
  readonly isDisabled?: boolean;
  readonly isReadOnly?: boolean;
  readonly fullWidth?: boolean;
  readonly variant?: 'primary' | 'secondary';
  readonly size?: ControlSize;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly render?: (props: DateFieldProps, state: DateFieldRenderState) => React.ReactElement;
  readonly children?: React.ReactNode | ((state: DateFieldRenderState) => React.ReactNode);
}

function DateFieldRoot(props: DateFieldProps): React.ReactElement {
  const {
    id: explicitId,
    name,
    value: controlledValue,
    defaultValue,
    placeholderValue,
    onChange,
    minValue,
    maxValue,
    isDateUnavailable,
    granularity = 'day',
    hourCycle = 24,
    shouldForceLeadingZeros = true,
    isRequired = false,
    isInvalid: explicitInvalid,
    validate,
    validationErrors: explicitErrors,
    isDisabled = false,
    isReadOnly = false,
    fullWidth = false,
    variant,
    size = 'md',
    className,
    style,
    render,
    children,
  } = props;

  const autoId = React.useId();
  const id = explicitId ?? autoId;
  const surface = useSurfaceVariant();
  const form = React.useContext(FormValidationContext);
  const resolvedVariant = variant ?? (surface === 'secondary' ? 'secondary' : 'primary');

  const initialVal = defaultValue != null ? parseDateTime(defaultValue) : null;
  const controlledNormalized =
    controlledValue === undefined
      ? undefined
      : controlledValue === null
        ? null
        : parseDateTime(controlledValue);
  const [value, setValue] = useControllable<CalendarDateTime | null>(
    controlledNormalized,
    initialVal,
    onChange,
  );
  const [focused, setFocused] = React.useState(false);
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [submittedErrors, setSubmittedErrors] = React.useState<readonly string[]>([]);
  const digitBufRef = React.useRef<{ type: DateSegmentType; digits: string; at: number } | null>(
    null,
  );

  const baseDate = React.useCallback((): CalendarDateTime => {
    if (value) return value;
    if (placeholderValue) return parseDateTime(placeholderValue);
    const t = today();
    return new CalendarDateTime(t.year, t.month, t.day, 0, 0, 0);
  }, [placeholderValue, value]);

  const adjustSegment = React.useCallback(
    (type: DateSegmentType, delta: number) => {
      if (isDisabled || isReadOnly) return;
      const cur = baseDate();
      if (type === 'year')
        setValue(
          new CalendarDateTime(
            Math.max(1, cur.year + delta),
            cur.month,
            cur.day,
            cur.hour,
            cur.minute,
            cur.second,
          ),
        );
      else if (type === 'month') {
        const m = ((((cur.month - 1 + delta) % 12) + 12) % 12) + 1;
        setValue(
          new CalendarDateTime(
            cur.year,
            m,
            Math.min(cur.day, daysInMonth(cur.year, m)),
            cur.hour,
            cur.minute,
            cur.second,
          ),
        );
      } else if (type === 'day') {
        const maxD = daysInMonth(cur.year, cur.month);
        const d = ((((cur.day - 1 + delta) % maxD) + maxD) % maxD) + 1;
        setValue(new CalendarDateTime(cur.year, cur.month, d, cur.hour, cur.minute, cur.second));
      } else if (type === 'hour')
        setValue(
          new CalendarDateTime(
            cur.year,
            cur.month,
            cur.day,
            (cur.hour + delta + 24) % 24,
            cur.minute,
            cur.second,
          ),
        );
      else if (type === 'minute')
        setValue(
          new CalendarDateTime(
            cur.year,
            cur.month,
            cur.day,
            cur.hour,
            (cur.minute + delta + 60) % 60,
            cur.second,
          ),
        );
      else if (type === 'second')
        setValue(
          new CalendarDateTime(
            cur.year,
            cur.month,
            cur.day,
            cur.hour,
            cur.minute,
            (cur.second + delta + 60) % 60,
          ),
        );
      else if (type === 'dayPeriod')
        setValue(
          new CalendarDateTime(
            cur.year,
            cur.month,
            cur.day,
            (cur.hour + 12) % 24,
            cur.minute,
            cur.second,
          ),
        );
    },
    [baseDate, isDisabled, isReadOnly, setValue],
  );

  const typeSegmentDigit = React.useCallback(
    (type: DateSegmentType, digit: number) => {
      if (isDisabled || isReadOnly || type === 'literal' || type === 'dayPeriod') return;
      const now = Date.now();
      const prev = digitBufRef.current;
      const maxDigits = type === 'year' ? 4 : 2;
      const nextDigits =
        prev && prev.type === type && now - prev.at < 1200 && prev.digits.length < maxDigits
          ? `${prev.digits}${digit}`
          : String(digit);
      digitBufRef.current = { type, digits: nextDigits, at: now };
      const num = Number(nextDigits);
      const cur = baseDate();
      if (type === 'year') {
        const y = Math.max(1, Math.min(9999, num));
        setValue(
          new CalendarDateTime(
            y,
            cur.month,
            Math.min(cur.day, daysInMonth(y, cur.month)),
            cur.hour,
            cur.minute,
            cur.second,
          ),
        );
      } else if (type === 'month') {
        const m = Math.max(1, Math.min(12, num));
        setValue(
          new CalendarDateTime(
            cur.year,
            m,
            Math.min(cur.day, daysInMonth(cur.year, m)),
            cur.hour,
            cur.minute,
            cur.second,
          ),
        );
      } else if (type === 'day') {
        setValue(
          new CalendarDateTime(
            cur.year,
            cur.month,
            Math.max(1, Math.min(daysInMonth(cur.year, cur.month), num)),
            cur.hour,
            cur.minute,
            cur.second,
          ),
        );
      } else if (type === 'hour')
        setValue(
          new CalendarDateTime(
            cur.year,
            cur.month,
            cur.day,
            Math.max(0, Math.min(23, num)),
            cur.minute,
            cur.second,
          ),
        );
      else if (type === 'minute')
        setValue(
          new CalendarDateTime(
            cur.year,
            cur.month,
            cur.day,
            cur.hour,
            Math.max(0, Math.min(59, num)),
            cur.second,
          ),
        );
      else if (type === 'second')
        setValue(
          new CalendarDateTime(
            cur.year,
            cur.month,
            cur.day,
            cur.hour,
            cur.minute,
            Math.max(0, Math.min(59, num)),
          ),
        );
    },
    [baseDate, isDisabled, isReadOnly, setValue],
  );

  React.useEffect(() => {
    if (!form) return undefined;
    const unregVal = form.registerValidator(id, () => {
      const errs: string[] = [];
      if (isRequired && !value) errs.push('Enter a date.');
      if (value && isDateOutOfBounds(value, minValue, maxValue)) errs.push('Date is out of range.');
      if (value && isDateUnavailable?.(value)) errs.push('Selected date is unavailable.');
      if (validate) errs.push(...normalizeValidationErrors(validate(value)));
      setSubmittedErrors(errs);
      return errs.length === 0;
    });
    const unregReset = form.registerReset(id, () => {
      if (controlledValue === undefined) setValue(initialVal);
      setSubmittedErrors([]);
    });
    return () => {
      unregVal();
      unregReset();
    };
  }, [
    controlledValue,
    form,
    id,
    initialVal,
    isDateUnavailable,
    isRequired,
    maxValue,
    minValue,
    setValue,
    validate,
    value,
  ]);

  const segments = React.useMemo(
    () => buildDateSegments(value, granularity, hourCycle, shouldForceLeadingZeros),
    [granularity, hourCycle, shouldForceLeadingZeros, value],
  );
  const rangeInvalid = Boolean(
    value && (isDateOutOfBounds(value, minValue, maxValue) || isDateUnavailable?.(value)),
  );
  const formErrors = resolveFormErrors(form, name, explicitErrors);
  const allErrors = formErrors.length > 0 ? formErrors : submittedErrors;
  const isInvalid = explicitInvalid ?? (rangeInvalid || allErrors.length > 0);
  const state: DateFieldRenderState = {
    value,
    isFocused: focused,
    isFocusWithin: focused,
    isFocusVisible: focused,
    isDisabled,
    isReadOnly,
    isInvalid,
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
        isReadOnly,
        isRequired,
        isInvalid,
        validationErrors: allErrors,
        fullWidth,
        variant: resolvedVariant,
      }}
    >
      <DateFieldContext.Provider
        value={{
          id,
          value,
          segments,
          activeIndex,
          focused,
          isDisabled,
          isReadOnly,
          isInvalid,
          fullWidth,
          variant: resolvedVariant,
          size,
          setFocused,
          setActiveIndex,
          adjustSegment,
          typeSegmentDigit,
          clearSegment: () => {
            if (!isDisabled && !isReadOnly) {
              digitBufRef.current = null;
              setValue(null);
            }
          },
        }}
      >
        {render ? (
          render(props, state)
        ) : (
          <Stack
            gapPx={6}
            className={className}
            dataKind="date-field"
            style={composeStyles(fullWidth ? { layout: { width: pct(100) } } : undefined, style)}
          >
            {typeof children === 'function'
              ? children(state)
              : (children ?? (
                  <DateFieldGroup>
                    <DateFieldInput />
                  </DateFieldGroup>
                ))}
          </Stack>
        )}
      </DateFieldContext.Provider>
    </FieldContext.Provider>
  );
}

export const DateField = Object.assign(DateFieldRoot, {
  Group: DateFieldGroup,
  InputContainer: DateFieldInputContainer,
  Input: DateFieldInput,
  Segment: DateFieldSegment,
  Prefix: DateFieldPrefix,
  Suffix: DateFieldSuffix,
});
