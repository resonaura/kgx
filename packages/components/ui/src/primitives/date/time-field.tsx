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
import { pad2, parseTime, parseTimeOptional, Time, type TimeValue } from './model.js';
import {
  TimeFieldContext,
  TimeFieldGroup,
  TimeFieldInput,
  TimeFieldPrefix,
  TimeFieldSegment,
  TimeFieldSuffix,
  type TimeSegmentData,
  type TimeSegmentType,
} from './time-segments.js';

export {
  TimeFieldGroup,
  TimeFieldInput,
  TimeFieldSegment,
  TimeFieldPrefix,
  TimeFieldSuffix,
  type TimeSegmentType,
  type TimeSegmentData,
};

export interface TimeFieldRenderState {
  readonly value: Time | null;
  readonly isFocused: boolean;
  readonly isFocusWithin: boolean;
  readonly isFocusVisible: boolean;
  readonly isDisabled: boolean;
  readonly isReadOnly: boolean;
  readonly isInvalid: boolean;
}

export interface TimeFieldProps {
  readonly id?: string;
  readonly name?: string;
  readonly value?: TimeValue | null;
  readonly defaultValue?: TimeValue | null;
  readonly placeholderValue?: TimeValue;
  readonly onChange?: (value: Time | null) => void;
  readonly minValue?: TimeValue;
  readonly maxValue?: TimeValue;
  readonly granularity?: 'hour' | 'minute' | 'second';
  readonly hourCycle?: 12 | 24;
  readonly shouldForceLeadingZeros?: boolean;
  readonly isRequired?: boolean;
  readonly isInvalid?: boolean;
  readonly validate?: FieldValidateFn<Time | null>;
  readonly validationErrors?: string | readonly string[];
  readonly isDisabled?: boolean;
  readonly isReadOnly?: boolean;
  readonly fullWidth?: boolean;
  readonly variant?: 'primary' | 'secondary';
  readonly size?: ControlSize;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly render?: (props: TimeFieldProps, state: TimeFieldRenderState) => React.ReactElement;
  readonly children?: React.ReactNode | ((state: TimeFieldRenderState) => React.ReactNode);
}

function buildTimeSegments(
  value: Time | null,
  granularity: 'hour' | 'minute' | 'second',
  hourCycle: 12 | 24,
  leadingZeros: boolean,
): readonly TimeSegmentData[] {
  const fmt = (n: number) => (leadingZeros ? pad2(n) : String(n));
  const h24 = value?.hour ?? 0;
  const hDisplay = hourCycle === 12 ? h24 % 12 || 12 : h24;
  const segs: TimeSegmentData[] = [
    {
      type: 'hour',
      text: value ? fmt(hDisplay) : 'hh',
      value: hDisplay,
      isPlaceholder: !value,
      isEditable: true,
    },
  ];
  if (granularity === 'minute' || granularity === 'second') {
    segs.push(
      { type: 'literal', text: ':', isPlaceholder: false, isEditable: false },
      {
        type: 'minute',
        text: value ? pad2(value.minute) : 'mm',
        value: value?.minute,
        isPlaceholder: !value,
        isEditable: true,
      },
    );
  }
  if (granularity === 'second') {
    segs.push(
      { type: 'literal', text: ':', isPlaceholder: false, isEditable: false },
      {
        type: 'second',
        text: value ? pad2(value.second) : 'ss',
        value: value?.second,
        isPlaceholder: !value,
        isEditable: true,
      },
    );
  }
  if (hourCycle === 12) {
    segs.push(
      { type: 'literal', text: ' ', isPlaceholder: false, isEditable: false },
      {
        type: 'dayPeriod',
        text: value ? (h24 >= 12 ? 'PM' : 'AM') : 'AM',
        isPlaceholder: !value,
        isEditable: true,
      },
    );
  }
  return segs;
}

function TimeFieldRoot(props: TimeFieldProps): React.ReactElement {
  const {
    id: explicitId,
    name,
    value: controlledValue,
    defaultValue,
    placeholderValue,
    onChange,
    minValue,
    maxValue,
    granularity = 'minute',
    hourCycle = 12,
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

  const initialVal = parseTimeOptional(defaultValue);
  const controlledNormalized =
    controlledValue === undefined ? undefined : parseTimeOptional(controlledValue);
  const [value, setValue] = useControllable<Time | null>(
    controlledNormalized,
    initialVal,
    onChange,
  );
  const [focused, setFocused] = React.useState(false);
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [submittedErrors, setSubmittedErrors] = React.useState<readonly string[]>([]);
  const digitBufRef = React.useRef<{ type: TimeSegmentType; digits: string; at: number } | null>(
    null,
  );

  const baseTime = React.useCallback((): Time => {
    if (value) return value;
    if (placeholderValue) return parseTime(placeholderValue);
    return new Time(9, 0, 0);
  }, [placeholderValue, value]);

  const adjustSegment = React.useCallback(
    (type: TimeSegmentType, delta: number) => {
      if (isDisabled || isReadOnly) return;
      const cur = baseTime();
      if (type === 'hour') setValue(new Time((cur.hour + delta + 24) % 24, cur.minute, cur.second));
      else if (type === 'minute')
        setValue(new Time(cur.hour, (cur.minute + delta + 60) % 60, cur.second));
      else if (type === 'second')
        setValue(new Time(cur.hour, cur.minute, (cur.second + delta + 60) % 60));
      else if (type === 'dayPeriod')
        setValue(new Time((cur.hour + 12) % 24, cur.minute, cur.second));
    },
    [baseTime, isDisabled, isReadOnly, setValue],
  );

  const typeSegmentDigit = React.useCallback(
    (type: TimeSegmentType, digit: number) => {
      if (isDisabled || isReadOnly || type === 'literal' || type === 'dayPeriod') return;
      const now = Date.now();
      const prev = digitBufRef.current;
      const nextDigits =
        prev && prev.type === type && now - prev.at < 1200 && prev.digits.length < 2
          ? `${prev.digits}${digit}`
          : String(digit);
      digitBufRef.current = { type, digits: nextDigits, at: now };
      const num = Number(nextDigits);
      const cur = baseTime();
      if (type === 'hour') {
        const h =
          hourCycle === 12
            ? (Math.max(1, Math.min(12, num)) % 12) + (cur.hour >= 12 ? 12 : 0)
            : Math.max(0, Math.min(23, num));
        setValue(new Time(h, cur.minute, cur.second));
      } else if (type === 'minute')
        setValue(new Time(cur.hour, Math.max(0, Math.min(59, num)), cur.second));
      else if (type === 'second')
        setValue(new Time(cur.hour, cur.minute, Math.max(0, Math.min(59, num))));
    },
    [baseTime, hourCycle, isDisabled, isReadOnly, setValue],
  );

  const outOfRange = Boolean(
    value &&
    ((minValue !== undefined && value.compare(parseTime(minValue)) < 0) ||
      (maxValue !== undefined && value.compare(parseTime(maxValue)) > 0)),
  );

  React.useEffect(() => {
    if (!form) return undefined;
    const unregVal = form.registerValidator(id, () => {
      const errs: string[] = [];
      if (isRequired && !value) errs.push('Enter a time.');
      if (outOfRange) errs.push('Time is out of range.');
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
  }, [controlledValue, form, id, initialVal, isRequired, outOfRange, setValue, validate, value]);

  const segments = React.useMemo(
    () => buildTimeSegments(value, granularity, hourCycle, shouldForceLeadingZeros),
    [granularity, hourCycle, shouldForceLeadingZeros, value],
  );
  const formErrors = resolveFormErrors(form, name, explicitErrors);
  const allErrors = formErrors.length > 0 ? formErrors : submittedErrors;
  const isInvalid = explicitInvalid ?? (outOfRange || allErrors.length > 0);
  const state: TimeFieldRenderState = {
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
      <TimeFieldContext.Provider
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
            if (!isDisabled && !isReadOnly) setValue(null);
          },
        }}
      >
        {render ? (
          render(props, state)
        ) : (
          <Stack
            gapPx={6}
            className={className}
            dataKind="time-field"
            style={composeStyles(fullWidth ? { layout: { width: pct(100) } } : undefined, style)}
          >
            {typeof children === 'function'
              ? children(state)
              : (children ?? (
                  <TimeFieldGroup>
                    <TimeFieldInput />
                  </TimeFieldGroup>
                ))}
          </Stack>
        )}
      </TimeFieldContext.Provider>
    </FieldContext.Provider>
  );
}

export const TimeField = Object.assign(TimeFieldRoot, {
  Group: TimeFieldGroup,
  Input: TimeFieldInput,
  Segment: TimeFieldSegment,
  Prefix: TimeFieldPrefix,
  Suffix: TimeFieldSuffix,
});
