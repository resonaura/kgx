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
import { inputContract } from '@kgx/contracts';
import { useSkin } from '../../design/skin.js';
import { composeStyles } from '../../styles/sheet.js';
import { CONTROL_SIZES, type ControlSize } from '../../tokens/controls.js';
import { useKgxUi } from '../context.js';
import { Box, Pressable, Row, Stack, TextInput } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { useControllable } from '../kit/controllable.js';
import {
  SearchField as KitSearchField,
  type SearchFieldProps as KitSearchFieldProps,
} from '../kit/input.js';
import {
  FieldContext,
  FormValidationContext,
  normalizeValidationErrors,
  resolveFormErrors,
  useSurfaceVariant,
  type FieldValidateFn,
} from './context.js';
import { useSay } from '../provider/language.js';

export interface SearchFieldRenderState {
  readonly value: string;
  readonly isEmpty: boolean;
  readonly isFocused: boolean;
  readonly isFocusWithin: boolean;
  readonly isFocusVisible: boolean;
  readonly isDisabled: boolean;
  readonly isReadOnly: boolean;
  readonly isInvalid: boolean;
}

interface SearchFieldCtx {
  readonly id: string;
  readonly name?: string;
  readonly value: string;
  readonly setValue: (next: string) => void;
  readonly clear: () => void;
  readonly submit: () => void;
  readonly isDisabled: boolean;
  readonly isReadOnly: boolean;
  readonly isInvalid: boolean;
  readonly isRequired: boolean;
  readonly fullWidth: boolean;
  readonly variant: 'primary' | 'secondary';
  readonly size: ControlSize;
  readonly focused: boolean;
  readonly setFocused: (focused: boolean) => void;
}

const SearchFieldContext = React.createContext<SearchFieldCtx | null>(null);

export interface CompoundSearchFieldProps extends Omit<KitSearchFieldProps, 'onSubmit'> {
  readonly isDisabled?: boolean;
  readonly isReadOnly?: boolean;
  readonly isRequired?: boolean;
  readonly isInvalid?: boolean;
  readonly fullWidth?: boolean;
  readonly variant?: 'primary' | 'secondary';
  readonly validate?: FieldValidateFn<string>;
  readonly validationErrors?: string | readonly string[];
  readonly onSubmit?: (value?: string) => void;
  readonly onClear?: () => void;
  readonly render?: (
    props: CompoundSearchFieldProps,
    state: SearchFieldRenderState,
  ) => React.ReactElement;
  readonly children?: React.ReactNode | ((state: SearchFieldRenderState) => React.ReactNode);
}

function SearchFieldRoot(props: CompoundSearchFieldProps): React.ReactElement {
  const {
    id: explicitId,
    name,
    value: controlledValue,
    defaultValue = '',
    onChange,
    onValueChange,
    onSubmit,
    onClear,
    disabled,
    isDisabled,
    readOnly,
    isReadOnly,
    required,
    isRequired,
    isInvalid: explicitInvalid,
    fullWidth = false,
    variant,
    size = 'md',
    validate,
    validationErrors: explicitErrors,
    className,
    style,
    render,
    children,
    ...rest
  } = props;

  const autoId = React.useId();
  const id = explicitId ?? autoId;
  const surface = useSurfaceVariant();
  const form = React.useContext(FormValidationContext);
  const effDisabled = Boolean(isDisabled ?? disabled);
  const effReadOnly = Boolean(isReadOnly ?? readOnly);
  const effRequired = Boolean(isRequired ?? required);
  const resolvedVariant = variant ?? (surface === 'secondary' ? 'secondary' : 'primary');

  const emit = React.useCallback(
    (next: string) => {
      onChange?.(next);
      onValueChange?.(next);
    },
    [onChange, onValueChange],
  );
  const [value, setValue] = useControllable(controlledValue, defaultValue, emit);
  const [focused, setFocused] = React.useState(false);
  const [submittedErrors, setSubmittedErrors] = React.useState<readonly string[]>([]);

  React.useEffect(() => {
    if (!form) return undefined;
    const unregVal = form.registerValidator(id, () => {
      const errs: string[] = [];
      if (effRequired && value.trim().length === 0) errs.push('Enter a search query.');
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
  }, [controlledValue, defaultValue, effRequired, form, id, setValue, validate, value]);

  if (children === undefined && render === undefined) {
    return (
      <KitSearchField
        {...rest}
        id={explicitId}
        name={name}
        value={controlledValue}
        defaultValue={defaultValue}
        disabled={effDisabled}
        readOnly={effReadOnly}
        required={effRequired}
        size={size}
        fullWidth={fullWidth}
        className={className}
        style={composeStyles(fullWidth ? { layout: { width: pct(100) } } : undefined, style)}
        onChange={emit}
        onSubmit={onSubmit ? () => onSubmit(value) : undefined}
      />
    );
  }

  const formErrors = resolveFormErrors(form, name, explicitErrors);
  const liveErrors = validate && !form ? normalizeValidationErrors(validate(value)) : [];
  const allErrors =
    formErrors.length > 0 ? formErrors : submittedErrors.length > 0 ? submittedErrors : liveErrors;
  const isInvalid = explicitInvalid ?? allErrors.length > 0;

  const state: SearchFieldRenderState = {
    value,
    isEmpty: value.length === 0,
    isFocused: focused,
    isFocusWithin: focused,
    isFocusVisible: focused,
    isDisabled: effDisabled,
    isReadOnly: effReadOnly,
    isInvalid,
  };

  const clear = () => {
    if (effDisabled || effReadOnly) return;
    setValue('');
    onClear?.();
  };

  const fieldCtx = {
    id,
    labelId: `${id}-label`,
    descriptionId: `${id}-desc`,
    errorId: `${id}-error`,
    name,
    value,
    onValueChange: setValue,
    onFocusChange: setFocused,
    isDisabled: effDisabled,
    isReadOnly: effReadOnly,
    isRequired: effRequired,
    isInvalid,
    validationErrors: allErrors,
    fullWidth,
    variant: resolvedVariant,
  };

  return (
    <FieldContext.Provider value={fieldCtx}>
      <SearchFieldContext.Provider
        value={{
          id,
          name,
          value,
          setValue,
          clear,
          submit: () => onSubmit?.(value),
          isDisabled: effDisabled,
          isReadOnly: effReadOnly,
          isInvalid,
          isRequired: effRequired,
          fullWidth,
          variant: resolvedVariant,
          size,
          focused,
          setFocused,
        }}
      >
        {render ? (
          render(props, state)
        ) : (
          <Stack
            gapPx={6}
            className={className}
            dataKind="search-field"
            style={composeStyles(fullWidth ? { layout: { width: pct(100) } } : undefined, style)}
          >
            {typeof children === 'function' ? children(state) : children}
          </Stack>
        )}
      </SearchFieldContext.Provider>
    </FieldContext.Provider>
  );
}

export function SearchFieldGroup({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const sf = React.useContext(SearchFieldContext);
  const skin = useSkin(inputContract.name, { size: sf?.size ?? 'md' });
  const dim = CONTROL_SIZES[sf?.size ?? 'md'];
  return (
    <Row
      role="search"
      gapPx={6}
      align="center"
      className={className}
      dataKind="search-field-group"
      style={composeStyles(
        skin.style(
          'field',
          {
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              minHeight: px(dim.height),
              padding: insets(0, 10),
              ...(sf?.fullWidth ? { width: pct(100) } : {}),
            },
            material: new SolidMaterial(
              colorToken(sf?.variant === 'secondary' ? 'surfaceSecondary' : 'card'),
            ),
            corners: corners(theme.palette.radii.field),
            border: {
              width: sf?.focused ? 1.5 : 1,
              style: 'solid',
              color: sf?.isInvalid
                ? colorToken('critical')
                : sf?.focused
                  ? colorToken('focusRing')
                  : colorToken('border'),
            },
            opacity: sf?.isDisabled ? 0.5 : 1,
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

export function SearchFieldSearchIcon({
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
      dataKind="search-field-icon"
      style={composeStyles(
        {
          layout: { display: 'inline-flex', alignItems: 'center', flexShrink: 0 },
          typography: { color: colorToken('textMuted') },
        },
        style,
      )}
    >
      {children ?? <KgxIcon name="search" size={15} strokeWidth={1.6} />}
    </Box>
  );
}

export function SearchFieldInput({
  placeholder: ownPlaceholder,
  'aria-label': ariaLabel,
  className,
  style,
}: {
  readonly placeholder?: string;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const t = useSay();
  const placeholder = ownPlaceholder ?? t('Search');
  const sf = React.useContext(SearchFieldContext);
  return (
    <TextInput
      id={sf?.id}
      name={sf?.name}
      inputType="search"
      value={sf?.value ?? ''}
      placeholder={placeholder}
      disabled={sf?.isDisabled}
      readOnly={sf?.isReadOnly}
      required={sf?.isRequired}
      ariaLabel={ariaLabel}
      ariaInvalid={sf?.isInvalid}
      className={className}
      style={composeStyles(
        {
          layout: {
            flexGrow: 1,
            flexShrink: 1,
            minWidth: px(0),
            width: pct(100),
            padding: insets(6, 2),
          },
          material: new SolidMaterial(transparentColor),
          border: { width: 0, style: 'none', color: transparentColor },
          typography: { size: 13.5, color: colorToken('textPrimary') },
        },
        style,
      )}
      onChange={(next) => sf?.setValue(next)}
      onSubmit={() => sf?.submit()}
      onFocus={() => sf?.setFocused(true)}
      onBlur={() => sf?.setFocused(false)}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && sf && sf.value.length > 0) {
          event.preventDefault();
          sf.clear();
        }
      }}
    />
  );
}

export function SearchFieldClearButton({
  'aria-label': ownAriaLabel,
  className,
  style,
  children,
}: {
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement | null {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Clear search');
  const sf = React.useContext(SearchFieldContext);
  if (!sf || sf.value.length === 0 || sf.isDisabled || sf.isReadOnly) return null;
  return (
    <Pressable
      ariaLabel={ariaLabel}
      className={className}
      dataKind="search-field-clear"
      onActivate={() => sf.clear()}
      style={composeStyles(
        {
          layout: {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: px(20),
            height: px(20),
            flexShrink: 0,
          },
          material: new SolidMaterial(colorToken('surfaceHover')),
          corners: corners(999, 'round'),
          border: { width: 0, style: 'none', color: transparentColor },
          typography: { color: colorToken('textMuted') },
          cursor: 'pointer',
        },
        style,
      )}
    >
      {children ?? <KgxIcon name="close" size={12} strokeWidth={1.8} />}
    </Pressable>
  );
}

export const SearchField = Object.assign(SearchFieldRoot, {
  Group: SearchFieldGroup,
  SearchIcon: SearchFieldSearchIcon,
  Input: SearchFieldInput,
  ClearButton: SearchFieldClearButton,
});
