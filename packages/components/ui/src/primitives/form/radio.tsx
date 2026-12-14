/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  px,
  SolidMaterial,
  transparentColor,
  type ColorValue,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { Box, Pressable, Stack } from '../elements.js';
import {
  RadioGroup as KitRadioGroup,
  type RadioGroupItem,
  type RadioGroupProps as KitRadioGroupProps,
} from '../kit/checkbox.js';
import { useControllable } from '../kit/controllable.js';
import {
  FieldContext,
  FormValidationContext,
  normalizeValidationErrors,
  resolveFormErrors,
  type FieldValidateFn,
} from './context.js';

export interface RadioGroupContextValue {
  readonly value: string | null;
  readonly select: (value: string) => void;
  readonly isDisabled: boolean;
  readonly isReadOnly: boolean;
  readonly isInvalid: boolean;
  readonly name?: string;
  readonly accentColor?: ColorValue;
}

export const RadioGroupContext = React.createContext<RadioGroupContextValue | null>(null);

export interface CompoundRadioGroupProps<T extends string = string> {
  readonly id?: string;
  readonly name?: string;
  readonly items?: readonly RadioGroupItem<T>[];
  readonly value?: T | null;
  readonly defaultValue?: T | null;
  readonly disabled?: boolean;
  readonly isDisabled?: boolean;
  readonly isReadOnly?: boolean;
  readonly isRequired?: boolean;
  readonly isInvalid?: boolean;
  readonly validate?: FieldValidateFn<T | null>;
  readonly validationErrors?: string | readonly string[];
  readonly variant?: 'primary' | 'secondary';
  readonly accentColor?: ColorValue;
  readonly orientation?: 'vertical' | 'horizontal';
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onChange?: (value: T) => void;
  readonly onValueChange?: (value: T) => void;
  readonly children?: React.ReactNode;
}

/**
 * Supports both flat `{ items }` radio groups (existing kit behavior) and compound
 * `<RadioGroup><Radio value="...">...</Radio></RadioGroup>` composition.
 */
export function RadioGroup<T extends string = string>({
  id: explicitId,
  name,
  items,
  value: controlledValue,
  defaultValue = null,
  disabled,
  isDisabled,
  isReadOnly = false,
  isRequired = false,
  isInvalid: explicitInvalid,
  validate,
  validationErrors: explicitErrors,
  accentColor,
  orientation = 'vertical',
  'aria-label': ariaLabel,
  className,
  style,
  onChange,
  onValueChange,
  children,
}: CompoundRadioGroupProps<T>): React.ReactElement {
  const autoId = React.useId();
  const id = explicitId ?? autoId;
  const effDisabled = Boolean(isDisabled ?? disabled);
  const form = React.useContext(FormValidationContext);
  const [submittedErrors, setSubmittedErrors] = React.useState<readonly string[]>([]);

  const emit = React.useCallback(
    (next: T) => {
      onChange?.(next);
      onValueChange?.(next);
    },
    [onChange, onValueChange],
  );

  const [value, setValue] = useControllable<T | null, T>(controlledValue, defaultValue, emit);

  React.useEffect(() => {
    if (!form) return undefined;
    const unregVal = form.registerValidator(id, () => {
      const errs: string[] = [];
      if (isRequired && value == null) errs.push('Select an option.');
      if (validate) errs.push(...normalizeValidationErrors(validate(value)));
      setSubmittedErrors(errs);
      return errs.length === 0;
    });
    const unregReset = form.registerReset(id, () => {
      if (controlledValue === undefined && defaultValue != null) setValue(defaultValue);
      setSubmittedErrors([]);
    });
    return () => {
      unregVal();
      unregReset();
    };
  }, [controlledValue, defaultValue, form, id, isRequired, setValue, validate, value]);

  if (items !== undefined && children === undefined) {
    const kitProps: KitRadioGroupProps<T> = {
      id: explicitId,
      items,
      value: controlledValue,
      defaultValue,
      disabled: effDisabled,
      accentColor,
      orientation,
      'aria-label': ariaLabel,
      className,
      style,
      onChange,
      onValueChange,
    };
    return <KitRadioGroup {...kitProps} />;
  }

  const formErrors = resolveFormErrors(form, name, explicitErrors);
  const liveErrors = validate && !form ? normalizeValidationErrors(validate(value)) : [];
  const allErrors =
    formErrors.length > 0 ? formErrors : submittedErrors.length > 0 ? submittedErrors : liveErrors;
  const isInvalid = explicitInvalid ?? allErrors.length > 0;

  const fieldCtx = {
    id,
    labelId: `${id}-label`,
    descriptionId: `${id}-desc`,
    errorId: `${id}-error`,
    name,
    value: value ?? undefined,
    isDisabled: effDisabled,
    isReadOnly,
    isRequired,
    isInvalid,
    validationErrors: allErrors,
    fullWidth: false,
  };

  return (
    <FieldContext.Provider value={fieldCtx}>
      <RadioGroupContext.Provider
        value={{
          value,
          select: (next) => {
            if (effDisabled || isReadOnly) return;
            setValue(next as T);
            if (submittedErrors.length > 0) setSubmittedErrors([]);
          },
          isDisabled: effDisabled,
          isReadOnly,
          isInvalid,
          name,
          accentColor,
        }}
      >
        <Box
          id={id}
          role="radiogroup"
          ariaLabel={ariaLabel}
          className={className}
          dataKind="radio-group"
          style={composeStyles(
            {
              layout: {
                display: 'flex',
                direction: orientation === 'horizontal' ? 'row' : 'column',
                gap: px(orientation === 'horizontal' ? 16 : 10),
                ...(orientation === 'horizontal' ? { wrap: 'wrap' } : {}),
              },
            },
            style,
          )}
        >
          {children}
        </Box>
      </RadioGroupContext.Provider>
    </FieldContext.Provider>
  );
}

export interface RadioRenderState {
  readonly isSelected: boolean;
  readonly isDisabled: boolean;
  readonly isInvalid: boolean;
}

const RadioItemContext = React.createContext<RadioRenderState | null>(null);

export interface RadioProps {
  readonly id?: string;
  readonly value: string;
  readonly isDisabled?: boolean;
  readonly disabled?: boolean;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly render?: (props: RadioProps, state: RadioRenderState) => React.ReactElement;
  readonly children?: React.ReactNode | ((state: RadioRenderState) => React.ReactNode);
}

function RadioRoot(props: RadioProps): React.ReactElement {
  const group = React.useContext(RadioGroupContext);
  const {
    id,
    value,
    isDisabled,
    disabled,
    'aria-label': ariaLabel,
    className,
    style,
    render,
    children,
  } = props;
  const effDisabled = Boolean(isDisabled ?? disabled ?? group?.isDisabled);
  const isSelected = group?.value === value;
  const state: RadioRenderState = {
    isSelected,
    isDisabled: effDisabled,
    isInvalid: Boolean(group?.isInvalid),
  };

  return (
    <RadioItemContext.Provider value={state}>
      {render ? (
        render(props, state)
      ) : (
        <Pressable
          id={id}
          role="radio"
          ariaChecked={isSelected}
          ariaLabel={ariaLabel}
          disabled={effDisabled}
          className={className}
          dataKind="radio"
          onActivate={() => {
            if (!effDisabled) group?.select(value);
          }}
          style={composeStyles(
            {
              layout: {
                display: 'inline-flex',
                direction: 'row',
                alignItems: 'center',
                gap: px(10),
                padding: insets(2, 0),
              },
              material: new SolidMaterial(transparentColor),
              border: { width: 0, style: 'none', color: transparentColor },
              opacity: effDisabled ? 0.45 : 1,
              cursor: effDisabled ? 'default' : 'pointer',
              selectNone: true,
            },
            style,
          )}
        >
          {typeof children === 'function' ? children(state) : children}
        </Pressable>
      )}
    </RadioItemContext.Provider>
  );
}

export interface RadioPartProps {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode | ((state: RadioRenderState) => React.ReactNode);
}

export function RadioControl({ className, style, children }: RadioPartProps): React.ReactElement {
  const state = React.useContext(RadioItemContext);
  const selected = Boolean(state?.isSelected);
  return (
    <Box
      ariaHidden
      className={className}
      dataKind="radio-control"
      style={composeStyles(
        {
          layout: {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: px(18),
            height: px(18),
            flexShrink: 0,
          },
          material: new SolidMaterial(
            selected ? colorToken('accent') : colorToken('surfaceSecondary'),
          ),
          corners: corners(999, 'round'),
          border: {
            width: selected ? 0 : 1.5,
            style: selected ? 'none' : 'solid',
            color: state?.isInvalid ? colorToken('critical') : colorToken('border'),
          },
          transitionMs: 130,
        },
        style,
      )}
    >
      {typeof children === 'function'
        ? state
          ? children(state)
          : null
        : (children ?? <RadioIndicator />)}
    </Box>
  );
}

export function RadioIndicator({
  className,
  style,
  children,
}: RadioPartProps): React.ReactElement | null {
  const state = React.useContext(RadioItemContext);
  if (!state?.isSelected) return null;
  const content = typeof children === 'function' ? children(state) : children;
  return (
    <Box
      ariaHidden
      className={className}
      dataKind="radio-indicator"
      style={composeStyles(
        {
          layout: { width: px(7), height: px(7) },
          material: new SolidMaterial(colorToken('accentForeground')),
          corners: corners(999, 'round'),
          pointerEvents: 'none',
        },
        style,
      )}
    >
      {content}
    </Box>
  );
}

export function RadioContent({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack gapPx={2} className={className} dataKind="radio-content" style={style}>
      {children}
    </Stack>
  );
}

export const Radio = Object.assign(RadioRoot, {
  Control: RadioControl,
  Indicator: RadioIndicator,
  Content: RadioContent,
});
