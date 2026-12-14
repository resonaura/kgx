/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import type { UiStyleSpec } from '@kgx/ir';
import { px } from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { KgxForm } from '../feedback.js';
import { FormStyleContext, type FormStyle } from '../layout/style-context.js';
import { FormValidationContext, type ValidationErrors } from './context.js';

export interface FormProps {
  readonly id?: string;
  readonly action?: string;
  readonly encType?: string;
  readonly method?: string;
  readonly target?: string;
  readonly validationBehavior?: 'native' | 'aria';
  readonly validationErrors?: ValidationErrors;
  /** Visual layout preset for `Section` and `LabeledContent` children (`'automatic'`, `'grouped'`, or `'columns'`). */
  readonly formStyle?: FormStyle;
  readonly 'aria-label'?: string;
  readonly 'aria-labelledby'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onSubmit?: (event?: React.FormEvent<HTMLFormElement>) => void;
  readonly onReset?: () => void;
  readonly onInvalid?: () => void;
  readonly render?: (props: FormProps) => React.ReactElement;
  readonly children?: React.ReactNode;
}

/**
 * Validating form container built on `KgxForm`. Coordinates field validators,
 * distributes server/external `validationErrors` by field name, and handles reset.
 */
export function Form(props: FormProps): React.ReactElement {
  const {
    id,
    validationBehavior = 'native',
    validationErrors,
    formStyle = 'automatic',
    className,
    style,
    onSubmit,
    onReset: _onReset,
    onInvalid,
    render,
    children,
  } = props;

  const validatorsRef = React.useRef(new Map<string, () => boolean>());
  const resetsRef = React.useRef(new Map<string, () => void>());

  const registerValidator = React.useCallback((key: string, check: () => boolean) => {
    validatorsRef.current.set(key, check);
    return () => {
      validatorsRef.current.delete(key);
    };
  }, []);

  const registerReset = React.useCallback((key: string, reset: () => void) => {
    resetsRef.current.set(key, reset);
    return () => {
      resetsRef.current.delete(key);
    };
  }, []);

  const contextValue = React.useMemo(
    () => ({
      validationErrors,
      validationBehavior,
      registerValidator,
      registerReset,
    }),
    [registerReset, registerValidator, validationBehavior, validationErrors],
  );

  if (render) {
    return (
      <FormValidationContext.Provider value={contextValue}>
        {render(props)}
      </FormValidationContext.Provider>
    );
  }

  const handleSubmit = () => {
    let allValid = true;
    for (const check of validatorsRef.current.values()) {
      if (!check()) allValid = false;
    }
    if (!allValid) {
      onInvalid?.();
      return;
    }
    onSubmit?.();
  };

  return (
    <FormValidationContext.Provider value={contextValue}>
      <FormStyleContext.Provider value={formStyle}>
        <KgxForm
          id={id}
          className={className}
          noValidate={validationBehavior === 'aria'}
          style={composeStyles(
            {
              layout: {
                display: 'flex',
                direction: 'column',
                gap: px(formStyle === 'grouped' ? 14 : 16),
              },
            },
            style,
          )}
          onSubmit={handleSubmit}
        >
          {children}
        </KgxForm>
      </FormStyleContext.Provider>
    </FormValidationContext.Provider>
  );
}
