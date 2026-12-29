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
import type { HostKeyEvent } from '@kgx/host';
import { inputContract } from '@kgx/contracts';
import { useSkin } from '../../design/skin.js';
import { composeStyles } from '../../styles/sheet.js';
import { CONTROL_SIZES, type ControlSize } from '../../tokens/controls.js';
import { useKgxUi } from '../context.js';
import { Row, Stack, TextInput } from '../elements.js';
import { useControllable } from '../kit/controllable.js';
import {
  FieldContext,
  FormValidationContext,
  normalizeValidationErrors,
  resolveFormErrors,
  useSurfaceVariant,
  type FieldValidateFn,
} from './context.js';
import {
  NumberFieldContext,
  NumberFieldDecrementButton,
  NumberFieldIncrementButton,
  type NumberFieldCtx,
  type NumberFieldRenderState,
  type NumberFieldStepButtonProps,
} from './number-field-buttons.js';
import { clampNumberStep, formatNumberValue, parseLocaleNumber } from './number-format.js';
import { useUiLanguage } from '../provider/language.js';

export {
  NumberFieldDecrementButton,
  NumberFieldIncrementButton,
  type NumberFieldRenderState,
  type NumberFieldStepButtonProps,
};

export interface NumberFieldProps {
  readonly id?: string;
  readonly name?: string;
  readonly value?: number;
  readonly defaultValue?: number;
  readonly onChange?: (value: number) => void;
  readonly minValue?: number;
  readonly maxValue?: number;
  readonly step?: number;
  readonly formatOptions?: Intl.NumberFormatOptions;
  readonly locale?: string;
  readonly isRequired?: boolean;
  readonly isInvalid?: boolean;
  readonly validate?: FieldValidateFn<number>;
  readonly validationBehavior?: 'native' | 'aria';
  readonly validationErrors?: string | readonly string[];
  readonly isDisabled?: boolean;
  readonly isReadOnly?: boolean;
  readonly fullWidth?: boolean;
  readonly variant?: 'primary' | 'secondary';
  readonly size?: ControlSize;
  readonly autoFocus?: boolean;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly render?: (props: NumberFieldProps, state: NumberFieldRenderState) => React.ReactElement;
  readonly children?: React.ReactNode | ((state: NumberFieldRenderState) => React.ReactNode);
}

function NumberFieldRoot(props: NumberFieldProps): React.ReactElement {
  const {
    id: explicitId,
    name,
    value: controlledValue,
    defaultValue = Number.NaN,
    onChange,
    minValue = -Infinity,
    maxValue = Infinity,
    step = 1,
    formatOptions,
    locale: ownLocale,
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
  const spokenLocale = useUiLanguage().locale;
  const locale = ownLocale ?? spokenLocale;

  const autoId = React.useId();
  const id = explicitId ?? autoId;
  const surface = useSurfaceVariant();
  const form = React.useContext(FormValidationContext);
  const resolvedVariant = variant ?? (surface === 'secondary' ? 'secondary' : 'primary');

  const [value, setValue] = useControllable(controlledValue, defaultValue, onChange);
  const [focused, setFocused] = React.useState(false);
  const [text, setText] = React.useState(() => formatNumberValue(value, locale, formatOptions));
  const [submittedErrors, setSubmittedErrors] = React.useState<readonly string[]>([]);

  React.useEffect(() => {
    if (!focused) setText(formatNumberValue(value, locale, formatOptions));
  }, [focused, formatOptions, locale, value]);

  const setNumeric = React.useCallback(
    (nextRaw: number) => {
      if (isDisabled || isReadOnly) return;
      const next = Number.isFinite(nextRaw)
        ? clampNumberStep(nextRaw, minValue, maxValue, step)
        : Number.NaN;
      setValue(next);
      setText(formatNumberValue(next, locale, formatOptions));
    },
    [formatOptions, isDisabled, isReadOnly, locale, maxValue, minValue, setValue, step],
  );

  const stepBy = React.useCallback(
    (dir: 1 | -1, multiplier = 1) => {
      const base = Number.isFinite(value) ? value : Number.isFinite(minValue) ? minValue : 0;
      setNumeric(base + dir * step * multiplier);
    },
    [minValue, setNumeric, step, value],
  );

  const commitText = React.useCallback(() => {
    const parsed = parseLocaleNumber(text, formatOptions);
    if (!Number.isFinite(parsed)) {
      if (text.trim() === '') setNumeric(Number.NaN);
      else setText(formatNumberValue(value, locale, formatOptions));
      return;
    }
    setNumeric(parsed);
  }, [formatOptions, locale, setNumeric, text, value]);

  React.useEffect(() => {
    if (!form) return undefined;
    const unregVal = form.registerValidator(id, () => {
      const errs: string[] = [];
      if (isRequired && !Number.isFinite(value)) errs.push('Enter a number.');
      if (Number.isFinite(value) && value < minValue)
        errs.push(`Value must be at least ${minValue}.`);
      if (Number.isFinite(value) && value > maxValue)
        errs.push(`Value must be at most ${maxValue}.`);
      if (validate) errs.push(...normalizeValidationErrors(validate(value)));
      setSubmittedErrors(errs);
      return errs.length === 0;
    });
    const unregReset = form.registerReset(id, () => {
      if (controlledValue === undefined) setValue(defaultValue);
      setSubmittedErrors([]);
    });
    return () => {
      unregVal();
      unregReset();
    };
  }, [
    controlledValue,
    defaultValue,
    form,
    id,
    isRequired,
    maxValue,
    minValue,
    setValue,
    validate,
    value,
  ]);

  const formErrors = resolveFormErrors(form, name, explicitErrors);
  const liveErrors = validate && !form ? normalizeValidationErrors(validate(value)) : [];
  const allErrors =
    formErrors.length > 0 ? formErrors : submittedErrors.length > 0 ? submittedErrors : liveErrors;
  const isInvalid = explicitInvalid ?? allErrors.length > 0;

  const renderState: NumberFieldRenderState = {
    value,
    isFocused: focused,
    isFocusWithin: focused,
    isFocusVisible: focused,
    isDisabled,
    isReadOnly,
    isInvalid,
  };

  const fieldCtx = React.useMemo(
    () => ({
      id,
      labelId: `${id}-label`,
      descriptionId: `${id}-desc`,
      errorId: `${id}-error`,
      name,
      value: text,
      isDisabled,
      isReadOnly,
      isRequired,
      isInvalid,
      validationErrors: allErrors,
      fullWidth,
      variant: resolvedVariant,
    }),
    [
      allErrors,
      fullWidth,
      id,
      isDisabled,
      isInvalid,
      isReadOnly,
      isRequired,
      name,
      resolvedVariant,
      text,
    ],
  );

  const ctxValue: NumberFieldCtx = {
    id,
    name,
    value,
    text,
    minValue,
    maxValue,
    step,
    isDisabled,
    isReadOnly,
    isInvalid,
    isRequired,
    fullWidth,
    variant: resolvedVariant,
    size,
    focused,
    setFocused,
    onTextChange: setText,
    commitText,
    stepBy,
    setNumeric,
  };

  const body = (
    <FieldContext.Provider value={fieldCtx}>
      <NumberFieldContext.Provider value={ctxValue}>
        {render ? (
          render(props, renderState)
        ) : (
          <Stack
            gapPx={6}
            className={className}
            dataKind="number-field"
            style={composeStyles(fullWidth ? { layout: { width: pct(100) } } : undefined, style)}
          >
            {typeof children === 'function'
              ? children(renderState)
              : (children ?? (
                  <NumberFieldGroup>
                    <NumberFieldDecrementButton />
                    <NumberFieldInput />
                    <NumberFieldIncrementButton />
                  </NumberFieldGroup>
                ))}
          </Stack>
        )}
      </NumberFieldContext.Provider>
    </FieldContext.Provider>
  );
  return body;
}

export interface NumberFieldGroupProps {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

export function NumberFieldGroup({
  className,
  style,
  children,
}: NumberFieldGroupProps): React.ReactElement {
  const { theme } = useKgxUi();
  const nf = React.useContext(NumberFieldContext);
  const skin = useSkin(inputContract.name, { size: nf?.size ?? 'md' });
  const dim = CONTROL_SIZES[nf?.size ?? 'md'];
  return (
    <Row
      role="group"
      gapPx={0}
      align="stretch"
      className={className}
      dataKind="number-field-group"
      style={composeStyles(
        skin.style(
          'field',
          {
            layout: {
              display: 'inline-flex',
              direction: 'row',
              alignItems: 'center',
              minHeight: px(dim.height),
              overflow: 'hidden',
              ...(nf?.fullWidth ? { width: pct(100) } : {}),
            },
            material: new SolidMaterial(
              colorToken(nf?.variant === 'secondary' ? 'surfaceSecondary' : 'card'),
            ),
            corners: corners(theme.palette.radii.field),
            border: {
              width: nf?.focused ? 1.5 : 1,
              style: 'solid',
              color: nf?.isInvalid
                ? colorToken('critical')
                : nf?.focused
                  ? colorToken('focusRing')
                  : colorToken('border'),
            },
            opacity: nf?.isDisabled ? 0.5 : 1,
          },
          ['field', 'card'],
        ),
        style,
      )}
    >
      {children}
    </Row>
  );
}

export interface NumberFieldInputProps {
  readonly placeholder?: string;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}

export function NumberFieldInput({
  placeholder,
  'aria-label': ariaLabel,
  className,
  style,
}: NumberFieldInputProps): React.ReactElement {
  const nf = React.useContext(NumberFieldContext);
  const handleKeyDown = (event: HostKeyEvent) => {
    if (!nf || nf.isDisabled || nf.isReadOnly) return;
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      nf.stepBy(1);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      nf.stepBy(-1);
    } else if (event.key === 'PageUp') {
      event.preventDefault();
      nf.stepBy(1, 10);
    } else if (event.key === 'PageDown') {
      event.preventDefault();
      nf.stepBy(-1, 10);
    } else if (event.key === 'Home' && Number.isFinite(nf.minValue)) {
      event.preventDefault();
      nf.setNumeric(nf.minValue);
    } else if (event.key === 'End' && Number.isFinite(nf.maxValue)) {
      event.preventDefault();
      nf.setNumeric(nf.maxValue);
    } else if (event.key === 'Enter') {
      nf.commitText();
    }
  };
  return (
    <TextInput
      id={nf?.id}
      name={nf?.name}
      role="spinbutton"
      inputMode="decimal"
      value={nf?.text ?? ''}
      placeholder={placeholder}
      disabled={nf?.isDisabled}
      readOnly={nf?.isReadOnly}
      required={nf?.isRequired}
      ariaLabel={ariaLabel}
      ariaInvalid={nf?.isInvalid}
      className={className}
      style={composeStyles(
        {
          layout: {
            flexGrow: 1,
            flexShrink: 1,
            minWidth: px(56),
            padding: insets(6, 10),
          },
          material: new SolidMaterial(transparentColor),
          border: { width: 0, style: 'none', color: transparentColor },
          typography: { size: 13.5, tabularNums: true, color: colorToken('textPrimary') },
        },
        style,
      )}
      onChange={(next) => nf?.onTextChange(next)}
      onFocus={() => nf?.setFocused(true)}
      onBlur={() => {
        nf?.setFocused(false);
        nf?.commitText();
      }}
      onKeyDown={handleKeyDown}
    />
  );
}

export const NumberField = Object.assign(NumberFieldRoot, {
  Group: NumberFieldGroup,
  Input: NumberFieldInput,
  DecrementButton: NumberFieldDecrementButton,
  IncrementButton: NumberFieldIncrementButton,
});
