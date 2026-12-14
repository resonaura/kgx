/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { pct, type UiStyleSpec } from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { Stack } from '../elements.js';
import { useControllable } from '../kit/controllable.js';
import {
  FieldContext,
  FormValidationContext,
  normalizeValidationErrors,
  resolveFormErrors,
  type FieldValidateFn,
} from './context.js';

export interface TextFieldRenderState {
  readonly isFocused: boolean;
  readonly isFocusWithin: boolean;
  readonly isFocusVisible: boolean;
  readonly isDisabled: boolean;
  readonly isReadOnly: boolean;
  readonly isInvalid: boolean;
  readonly isRequired: boolean;
}

export interface TextFieldProps {
  readonly id?: string;
  readonly name?: string;
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onChange?: (value: string) => void;
  readonly isRequired?: boolean;
  readonly isInvalid?: boolean;
  readonly validate?: FieldValidateFn<string>;
  readonly validationBehavior?: 'native' | 'aria';
  readonly validationErrors?: string | readonly string[];
  readonly isDisabled?: boolean;
  readonly isReadOnly?: boolean;
  readonly fullWidth?: boolean;
  readonly variant?: 'primary' | 'secondary';
  readonly autoFocus?: boolean;
  readonly 'aria-label'?: string;
  readonly 'aria-labelledby'?: string;
  readonly 'aria-describedby'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly render?: (props: TextFieldProps, state: TextFieldRenderState) => React.ReactElement;
  readonly children?: React.ReactNode | ((state: TextFieldRenderState) => React.ReactNode);
}

/**
 * Compound text field container providing label, input, description, and validation error
 * coordination via `FieldContext`.
 */
export function TextField(props: TextFieldProps): React.ReactElement {
  const {
    id: explicitId,
    name,
    value: controlledValue,
    defaultValue = '',
    onChange,
    isRequired = false,
    isInvalid: explicitInvalid,
    validate,
    validationErrors: explicitErrors,
    isDisabled = false,
    isReadOnly = false,
    fullWidth = false,
    variant,
    className,
    style,
    render,
    children,
  } = props;
  const autoId = React.useId();
  const id = explicitId ?? autoId;
  const form = React.useContext(FormValidationContext);
  const [value, setValue] = useControllable(controlledValue, defaultValue, onChange);
  const [focused, setFocused] = React.useState(false);
  const [submittedErrors, setSubmittedErrors] = React.useState<readonly string[]>([]);

  const computeErrors = React.useCallback(
    (nextValue: string): readonly string[] => {
      if (isRequired && nextValue.trim().length === 0) return ['This field is required.'];
      if (validate) return normalizeValidationErrors(validate(nextValue));
      return [];
    },
    [isRequired, validate],
  );

  React.useEffect(() => {
    if (!form) return undefined;
    const unregVal = form.registerValidator(id, () => {
      const errs = computeErrors(value);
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
  }, [computeErrors, controlledValue, defaultValue, form, id, setValue, value]);

  const formErrors = resolveFormErrors(form, name, explicitErrors);
  const liveErrors = validate && !form ? normalizeValidationErrors(validate(value)) : [];
  const allErrors =
    formErrors.length > 0 ? formErrors : submittedErrors.length > 0 ? submittedErrors : liveErrors;
  const isInvalid = explicitInvalid ?? allErrors.length > 0;

  const state: TextFieldRenderState = {
    isFocused: focused,
    isFocusWithin: focused,
    isFocusVisible: focused,
    isDisabled,
    isReadOnly,
    isInvalid,
    isRequired,
  };

  const contextValue = React.useMemo(
    () => ({
      id,
      labelId: `${id}-label`,
      descriptionId: `${id}-desc`,
      errorId: `${id}-error`,
      name,
      value,
      onValueChange: (next: string) => {
        setValue(next);
        if (submittedErrors.length > 0) setSubmittedErrors(computeErrors(next));
      },
      onFocusChange: setFocused,
      isDisabled,
      isReadOnly,
      isRequired,
      isInvalid,
      validationErrors: allErrors,
      fullWidth,
      variant,
    }),
    [
      allErrors,
      computeErrors,
      fullWidth,
      id,
      isDisabled,
      isInvalid,
      isReadOnly,
      isRequired,
      name,
      setValue,
      submittedErrors.length,
      value,
      variant,
    ],
  );

  if (render) {
    return (
      <FieldContext.Provider value={contextValue}>{render(props, state)}</FieldContext.Provider>
    );
  }

  return (
    <FieldContext.Provider value={contextValue}>
      <Stack
        gapPx={6}
        className={className}
        dataKind="text-field"
        style={composeStyles(fullWidth ? { layout: { width: pct(100) } } : undefined, style)}
      >
        {typeof children === 'function' ? children(state) : children}
      </Stack>
    </FieldContext.Provider>
  );
}
