/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { Box, Pressable, Stack } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import {
  Checkbox as KitCheckbox,
  type CheckboxProps as KitCheckboxProps,
} from '../kit/checkbox.js';
import { useControllable } from '../kit/controllable.js';
import {
  FieldContext,
  FormValidationContext,
  normalizeValidationErrors,
  resolveFormErrors,
  type FieldValidateFn,
} from './context.js';

export interface CheckboxGroupContextValue {
  readonly value: readonly string[];
  readonly toggle: (itemValue: string) => void;
  readonly isDisabled: boolean;
  readonly isReadOnly: boolean;
  readonly isInvalid: boolean;
  readonly name?: string;
}

export const CheckboxGroupContext = React.createContext<CheckboxGroupContextValue | null>(null);

export interface CheckboxGroupRenderState {
  readonly value: readonly string[];
  readonly isDisabled: boolean;
  readonly isReadOnly: boolean;
  readonly isInvalid: boolean;
  readonly isRequired: boolean;
}

export interface CheckboxGroupProps {
  readonly id?: string;
  readonly name?: string;
  readonly value?: readonly string[];
  readonly defaultValue?: readonly string[];
  readonly onChange?: (values: string[]) => void;
  readonly orientation?: 'vertical' | 'horizontal';
  readonly isDisabled?: boolean;
  readonly isReadOnly?: boolean;
  readonly isRequired?: boolean;
  readonly isInvalid?: boolean;
  readonly validate?: FieldValidateFn<readonly string[]>;
  readonly validationErrors?: string | readonly string[];
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly render?: (
    props: CheckboxGroupProps,
    state: CheckboxGroupRenderState,
  ) => React.ReactElement;
  readonly children?: React.ReactNode | ((state: CheckboxGroupRenderState) => React.ReactNode);
}

/** Accessible group of checkboxes supporting controlled/uncontrolled arrays and validation. */
export function CheckboxGroup(props: CheckboxGroupProps): React.ReactElement {
  const {
    id: explicitId,
    name,
    value: controlledValue,
    defaultValue = [],
    onChange,
    orientation = 'vertical',
    isDisabled = false,
    isReadOnly = false,
    isRequired = false,
    isInvalid: explicitInvalid,
    validate,
    validationErrors: explicitErrors,
    'aria-label': ariaLabel,
    className,
    style,
    render,
    children,
  } = props;
  const autoId = React.useId();
  const id = explicitId ?? autoId;
  const form = React.useContext(FormValidationContext);
  const [value, setValue] = useControllable<readonly string[], string[]>(
    controlledValue,
    defaultValue,
    onChange,
  );
  const [submittedErrors, setSubmittedErrors] = React.useState<readonly string[]>([]);

  const toggle = React.useCallback(
    (itemValue: string) => {
      if (isDisabled || isReadOnly) return;
      const exists = value.includes(itemValue);
      const next = exists ? value.filter((v) => v !== itemValue) : [...value, itemValue];
      setValue(next);
      if (submittedErrors.length > 0 && next.length > 0) setSubmittedErrors([]);
    },
    [isDisabled, isReadOnly, setValue, submittedErrors.length, value],
  );

  React.useEffect(() => {
    if (!form) return undefined;
    const unregVal = form.registerValidator(id, () => {
      const errs: string[] = [];
      if (isRequired && value.length === 0) errs.push('Select at least one option.');
      if (validate) errs.push(...normalizeValidationErrors(validate(value)));
      setSubmittedErrors(errs);
      return errs.length === 0;
    });
    const unregReset = form.registerReset(id, () => {
      if (controlledValue === undefined) setValue([...defaultValue]);
      setSubmittedErrors([]);
    });
    return () => {
      unregVal();
      unregReset();
    };
  }, [controlledValue, defaultValue, form, id, isRequired, setValue, validate, value]);

  const formErrors = resolveFormErrors(form, name, explicitErrors);
  const liveErrors = validate && !form ? normalizeValidationErrors(validate(value)) : [];
  const allErrors =
    formErrors.length > 0 ? formErrors : submittedErrors.length > 0 ? submittedErrors : liveErrors;
  const isInvalid = explicitInvalid ?? allErrors.length > 0;

  const state: CheckboxGroupRenderState = {
    value,
    isDisabled,
    isReadOnly,
    isInvalid,
    isRequired,
  };

  const fieldCtx = React.useMemo(
    () => ({
      id,
      labelId: `${id}-label`,
      descriptionId: `${id}-desc`,
      errorId: `${id}-error`,
      name,
      isDisabled,
      isReadOnly,
      isRequired,
      isInvalid,
      validationErrors: allErrors,
      fullWidth: false,
    }),
    [allErrors, id, isDisabled, isInvalid, isReadOnly, isRequired, name],
  );

  const groupCtx = React.useMemo(
    () => ({ value, toggle, isDisabled, isReadOnly, isInvalid, name }),
    [isDisabled, isInvalid, isReadOnly, name, toggle, value],
  );

  const inner = render ? (
    render(props, state)
  ) : (
    <Box
      id={id}
      role="group"
      ariaLabel={ariaLabel}
      className={className}
      dataKind="checkbox-group"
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
      {typeof children === 'function' ? children(state) : children}
    </Box>
  );

  return (
    <FieldContext.Provider value={fieldCtx}>
      <CheckboxGroupContext.Provider value={groupCtx}>{inner}</CheckboxGroupContext.Provider>
    </FieldContext.Provider>
  );
}

interface CheckboxItemCtx {
  readonly isSelected: boolean;
  readonly isIndeterminate: boolean;
  readonly isDisabled: boolean;
  readonly isInvalid: boolean;
  readonly isRounded: boolean;
}

const CheckboxItemContext = React.createContext<CheckboxItemCtx | null>(null);

export interface CheckboxRenderState {
  readonly isSelected: boolean;
  readonly isIndeterminate: boolean;
  readonly isDisabled: boolean;
  readonly isInvalid: boolean;
  readonly isReadOnly: boolean;
}

export interface CompoundCheckboxProps extends Omit<KitCheckboxProps, 'onChange'> {
  readonly isSelected?: boolean;
  readonly defaultSelected?: boolean;
  readonly isIndeterminate?: boolean;
  readonly isDisabled?: boolean;
  readonly isReadOnly?: boolean;
  readonly isRequired?: boolean;
  readonly isInvalid?: boolean;
  readonly name?: string;
  readonly value?: string;
  readonly variant?: 'primary' | 'secondary';
  readonly fullRounded?: boolean;
  readonly onChange?: (isSelected: boolean) => void;
  readonly render?: (
    props: CompoundCheckboxProps,
    state: CheckboxRenderState,
  ) => React.ReactElement;
  readonly children?: React.ReactNode | ((state: CheckboxRenderState) => React.ReactNode);
}

function CheckboxRoot(props: CompoundCheckboxProps): React.ReactElement {
  const group = React.useContext(CheckboxGroupContext);
  const {
    id,
    checked,
    isSelected: explicitSelected,
    defaultChecked,
    defaultSelected,
    indeterminate,
    isIndeterminate,
    disabled,
    isDisabled,
    isReadOnly = false,
    isInvalid: explicitInvalid,
    value,
    fullRounded = false,
    accentColor,
    label,
    'aria-label': ariaLabel,
    className,
    style,
    onChange,
    onCheckedChange,
    render,
    children,
  } = props;

  const isGrouped = group !== null && value !== undefined;
  const effDisabled = Boolean(isDisabled ?? disabled ?? group?.isDisabled);
  const effReadOnly = Boolean(isReadOnly || group?.isReadOnly);
  const effIndeterminate = Boolean(isIndeterminate ?? indeterminate);
  const effInvalid = Boolean(explicitInvalid ?? group?.isInvalid);

  const hasCompoundChildren = children !== undefined || render !== undefined;

  const emit = React.useCallback(
    (next: boolean) => {
      onChange?.(next);
      onCheckedChange?.(next);
    },
    [onChange, onCheckedChange],
  );

  const [localSelected, setLocalSelected] = useControllable(
    checked ?? explicitSelected,
    defaultChecked ?? defaultSelected ?? false,
    emit,
  );
  const selected = isGrouped ? group.value.includes(value) : localSelected;

  const toggle = () => {
    if (effDisabled || effReadOnly) return;
    if (isGrouped) {
      group.toggle(value);
      emit(!selected);
    } else {
      setLocalSelected(!selected);
    }
  };

  if (!hasCompoundChildren) {
    return (
      <KitCheckbox
        id={id}
        checked={isGrouped ? selected : (checked ?? explicitSelected)}
        defaultChecked={defaultChecked ?? defaultSelected}
        indeterminate={effIndeterminate}
        disabled={effDisabled}
        accentColor={accentColor}
        label={label}
        aria-label={ariaLabel}
        className={className}
        style={style}
        onChange={
          isGrouped
            ? (next) => {
                if (!effReadOnly) {
                  group.toggle(value);
                  emit(next);
                }
              }
            : effReadOnly
              ? undefined
              : emit
        }
      />
    );
  }

  const state: CheckboxRenderState = {
    isSelected: selected,
    isIndeterminate: effIndeterminate,
    isDisabled: effDisabled,
    isInvalid: effInvalid,
    isReadOnly: effReadOnly,
  };

  const itemCtx: CheckboxItemCtx = {
    isSelected: selected,
    isIndeterminate: effIndeterminate,
    isDisabled: effDisabled,
    isInvalid: effInvalid,
    isRounded: fullRounded,
  };

  return (
    <CheckboxItemContext.Provider value={itemCtx}>
      {render ? (
        render(props, state)
      ) : (
        <Pressable
          id={id}
          role="checkbox"
          ariaChecked={effIndeterminate ? true : selected}
          ariaLabel={ariaLabel}
          disabled={effDisabled}
          className={className}
          dataKind="checkbox"
          onActivate={toggle}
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
    </CheckboxItemContext.Provider>
  );
}

export interface CheckboxPartProps {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode | ((state: CheckboxItemCtx) => React.ReactNode);
}

export function CheckboxControl({
  className,
  style,
  children,
}: CheckboxPartProps): React.ReactElement {
  const ctx = React.useContext(CheckboxItemContext);
  const active = Boolean(ctx?.isSelected || ctx?.isIndeterminate);
  const content =
    typeof children === 'function'
      ? ctx
        ? children(ctx)
        : null
      : (children ?? <CheckboxIndicator />);
  return (
    <Box
      ariaHidden
      className={className}
      dataKind="checkbox-control"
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
            active ? colorToken('accent') : colorToken('surfaceSecondary'),
          ),
          corners: corners(ctx?.isRounded ? 999 : 5),
          border: {
            width: active ? 0 : 1.5,
            style: active ? 'none' : 'solid',
            color: ctx?.isInvalid ? colorToken('critical') : colorToken('border'),
          },
          typography: { color: colorToken('accentForeground') },
          transitionMs: 130,
        },
        style,
      )}
    >
      {content}
    </Box>
  );
}

export function CheckboxIndicator({
  className,
  style,
  children,
}: CheckboxPartProps): React.ReactElement | null {
  const ctx = React.useContext(CheckboxItemContext);
  if (!ctx || (!ctx.isSelected && !ctx.isIndeterminate)) return null;
  return (
    <Box
      ariaHidden
      className={className}
      dataKind="checkbox-indicator"
      style={composeStyles(
        { pointerEvents: 'none', typography: { color: colorToken('accentForeground') } },
        style,
      )}
    >
      {typeof children === 'function'
        ? children(ctx)
        : (children ?? (
            <KgxIcon name={ctx.isIndeterminate ? 'minus' : 'check'} size={12} strokeWidth={2.25} />
          ))}
    </Box>
  );
}

export function CheckboxContent({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack gapPx={2} className={className} dataKind="checkbox-content" style={style}>
      {children}
    </Stack>
  );
}

export const Checkbox = Object.assign(CheckboxRoot, {
  Control: CheckboxControl,
  Indicator: CheckboxIndicator,
  Content: CheckboxContent,
});
