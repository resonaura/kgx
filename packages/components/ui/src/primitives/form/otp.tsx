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
import type { HostKeyEvent } from '@kgx/host';
import { inputContract } from '@kgx/contracts';
import { useSkin } from '../../design/skin.js';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Box, Pressable, Row, Stack, Text, TextInput } from '../elements.js';
import { useControllable } from '../kit/controllable.js';
import {
  FieldContext,
  FormValidationContext,
  normalizeValidationErrors,
  resolveFormErrors,
  useSurfaceVariant,
} from './context.js';
import { useSay } from '../provider/language.js';

export const REGEXP_ONLY_DIGITS = '^[0-9]+$';
export const REGEXP_ONLY_CHARS = '^[a-zA-Z]+$';
export const REGEXP_ONLY_DIGITS_AND_CHARS = '^[a-zA-Z0-9]+$';

interface OtpCtx {
  readonly value: string;
  readonly maxLength: number;
  readonly activeIndex: number;
  readonly focused: boolean;
  readonly isDisabled: boolean;
  readonly isInvalid: boolean;
  readonly variant: 'primary' | 'secondary';
  readonly placeholder?: string;
  readonly selectSlot: (index: number) => void;
  readonly handleSlotKey: (index: number, event: HostKeyEvent) => void;
}

const InputOTPContext = React.createContext<OtpCtx | null>(null);

export interface InputOTPProps {
  readonly id?: string;
  readonly name?: string;
  readonly maxLength: number;
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onChange?: (value: string) => void;
  readonly onComplete?: (value: string) => void;
  readonly pattern?: string | RegExp;
  readonly pasteTransformer?: (pasted: string) => string;
  readonly inputMode?: 'numeric' | 'text';
  readonly placeholder?: string;
  readonly autoFocus?: boolean;
  readonly isDisabled?: boolean;
  readonly isInvalid?: boolean;
  readonly isRequired?: boolean;
  readonly variant?: 'primary' | 'secondary';
  readonly validationErrors?: string | readonly string[];
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly containerClassName?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function sanitizeOtp(raw: string, maxLength: number, pattern?: string | RegExp): string {
  const regex =
    typeof pattern === 'string' ? new RegExp(pattern) : pattern instanceof RegExp ? pattern : null;
  let out = '';
  for (const ch of raw) {
    if (out.length >= maxLength) break;
    if (!regex || regex.test(ch)) out += ch;
  }
  return out;
}

function InputOTPRoot({
  id: explicitId,
  name,
  maxLength,
  value: controlledValue,
  defaultValue = '',
  onChange,
  onComplete,
  pattern,
  pasteTransformer,
  inputMode = 'numeric',
  placeholder,
  autoFocus = false,
  isDisabled = false,
  isInvalid: explicitInvalid,
  isRequired = false,
  variant,
  validationErrors: explicitErrors,
  'aria-label': ownAriaLabel,
  className,
  style,
  children,
}: InputOTPProps): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('One-time code');
  const autoId = React.useId();
  const id = explicitId ?? autoId;
  const surface = useSurfaceVariant();
  const form = React.useContext(FormValidationContext);
  const resolvedVariant = variant ?? (surface === 'secondary' ? 'secondary' : 'primary');
  const [value, setValue] = useControllable(controlledValue, defaultValue, onChange);
  const [focused, setFocused] = React.useState(false);
  const [activeIndex, setActiveIndex] = React.useState(
    Math.min(value.length, Math.max(0, maxLength - 1)),
  );
  const [submittedErrors, setSubmittedErrors] = React.useState<readonly string[]>([]);
  const lastCompletedRef = React.useRef<string | null>(null);

  const commit = React.useCallback(
    (nextRaw: string) => {
      if (isDisabled) return;
      const transformed =
        pasteTransformer && nextRaw.length > value.length + 1 ? pasteTransformer(nextRaw) : nextRaw;
      const cleaned = sanitizeOtp(transformed, maxLength, pattern);
      setValue(cleaned);
      setActiveIndex(Math.min(cleaned.length, Math.max(0, maxLength - 1)));
      if (cleaned.length === maxLength && lastCompletedRef.current !== cleaned) {
        lastCompletedRef.current = cleaned;
        onComplete?.(cleaned);
      } else if (cleaned.length < maxLength) {
        lastCompletedRef.current = null;
      }
      if (submittedErrors.length > 0 && cleaned.length === maxLength) setSubmittedErrors([]);
    },
    [
      isDisabled,
      maxLength,
      onComplete,
      pasteTransformer,
      pattern,
      setValue,
      submittedErrors.length,
      value.length,
    ],
  );

  React.useEffect(() => {
    if (!form) return undefined;
    const unregVal = form.registerValidator(id, () => {
      const errs =
        isRequired && value.length < maxLength
          ? normalizeValidationErrors(`Enter all ${maxLength} characters.`)
          : [];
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
  }, [controlledValue, defaultValue, form, id, isRequired, maxLength, setValue, value.length]);

  const formErrors = resolveFormErrors(form, name, explicitErrors);
  const allErrors = formErrors.length > 0 ? formErrors : submittedErrors;
  const isInvalid = explicitInvalid ?? allErrors.length > 0;

  const handleSlotKey = React.useCallback(
    (index: number, event: HostKeyEvent) => {
      if (isDisabled) return;
      if (event.key === 'Backspace') {
        event.preventDefault();
        if (value[index]) {
          commit(value.slice(0, index) + value.slice(index + 1));
          setActiveIndex(index);
        } else if (index > 0) {
          commit(value.slice(0, index - 1) + value.slice(index));
          setActiveIndex(index - 1);
        }
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        setActiveIndex(Math.max(0, index - 1));
        return;
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        setActiveIndex(Math.min(maxLength - 1, index + 1));
        return;
      }
      if (event.key === 'Home') {
        event.preventDefault();
        setActiveIndex(0);
        return;
      }
      if (event.key === 'End') {
        event.preventDefault();
        setActiveIndex(Math.min(value.length, maxLength - 1));
        return;
      }
      if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const filtered = sanitizeOtp(event.key, 1, pattern);
        if (filtered.length === 1) {
          event.preventDefault();
          const chars = value.split('');
          chars[index] = filtered;
          commit(chars.join(''));
          setActiveIndex(Math.min(maxLength - 1, index + 1));
        }
      }
    },
    [commit, isDisabled, maxLength, pattern, value],
  );

  const fieldCtx = React.useMemo(
    () => ({
      id,
      labelId: `${id}-label`,
      descriptionId: `${id}-desc`,
      errorId: `${id}-error`,
      name,
      value,
      onValueChange: commit,
      isDisabled,
      isReadOnly: false,
      isRequired,
      isInvalid,
      validationErrors: allErrors,
      fullWidth: false,
      variant: resolvedVariant,
    }),
    [allErrors, commit, id, isDisabled, isInvalid, isRequired, name, resolvedVariant, value],
  );

  const defaultSlots = React.useMemo(() => {
    if (children !== undefined) return null;
    const count = Math.max(1, Math.min(16, Math.round(maxLength || 6)));
    if (count === 6 || count === 8) {
      const half = count / 2;
      return (
        <>
          <InputOTPGroup>
            {Array.from({ length: half }, (_, i) => (
              <InputOTPSlot key={i} index={i} />
            ))}
          </InputOTPGroup>
          <InputOTPSeparator />
          <InputOTPGroup>
            {Array.from({ length: count - half }, (_, i) => (
              <InputOTPSlot key={i + half} index={i + half} />
            ))}
          </InputOTPGroup>
        </>
      );
    }
    return (
      <InputOTPGroup>
        {Array.from({ length: count }, (_, i) => (
          <InputOTPSlot key={i} index={i} />
        ))}
      </InputOTPGroup>
    );
  }, [children, maxLength]);

  return (
    <FieldContext.Provider value={fieldCtx}>
      <InputOTPContext.Provider
        value={{
          value,
          maxLength,
          activeIndex,
          focused,
          isDisabled,
          isInvalid,
          variant: resolvedVariant,
          placeholder,
          selectSlot: (idx) => {
            if (isDisabled) return;
            setFocused(true);
            setActiveIndex(idx);
          },
          handleSlotKey,
        }}
      >
        <Stack
          id={id}
          gapPx={6}
          className={className}
          dataKind="input-otp"
          style={composeStyles({ layout: { position: 'relative' } }, style)}
        >
          <Row
            gapPx={8}
            align="center"
            style={{ layout: { position: 'relative', writingDirection: 'ltr' } }}
          >
            {children ?? defaultSlots}
          </Row>
          <Box
            style={{
              layout: {
                position: 'absolute',
                width: px(1),
                height: px(1),
                overflow: 'hidden',
              },
              opacity: 0,
            }}
          >
            <TextInput
              name={name}
              value={value}
              inputMode={inputMode}
              autoComplete="one-time-code"
              maxLength={maxLength}
              autoFocus={autoFocus}
              disabled={isDisabled}
              ariaLabel={ariaLabel}
              ariaInvalid={isInvalid}
              onChange={commit}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
            />
          </Box>
        </Stack>
      </InputOTPContext.Provider>
    </FieldContext.Provider>
  );
}

export interface InputOTPGroupProps {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

export function InputOTPGroup({
  className,
  style,
  children,
}: InputOTPGroupProps): React.ReactElement {
  return (
    <Row
      role="group"
      gapPx={6}
      align="center"
      className={className}
      dataKind="input-otp-group"
      style={style}
    >
      {children}
    </Row>
  );
}

export interface InputOTPSlotProps {
  readonly index: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}

export function InputOTPSlot({ index, className, style }: InputOTPSlotProps): React.ReactElement {
  const t = useSay();
  const { theme } = useKgxUi();
  const otp = React.useContext(InputOTPContext);
  const skin = useSkin(inputContract.name, { size: 'md' });
  const char = otp?.value[index] ?? '';
  const isActive = Boolean(otp?.focused && otp.activeIndex === index);
  const isInvalid = Boolean(otp?.isInvalid);
  const isDisabled = Boolean(otp?.isDisabled);
  const placeholderChar =
    !char && otp?.placeholder ? (otp.placeholder[index] ?? otp.placeholder[0]) : '';

  return (
    <Pressable
      role="textbox"
      tabIndex={isDisabled ? -1 : 0}
      ariaLabel={t('Character {index} of {maxLength}', {
        index: index + 1,
        maxLength: otp?.maxLength ?? 0,
      })}
      disabled={isDisabled}
      className={className}
      dataKind="input-otp-slot"
      dataAttrs={{ active: isActive ? 'true' : undefined, filled: char ? 'true' : undefined }}
      onFocus={() => otp?.selectSlot(index)}
      onActivate={() => otp?.selectSlot(index)}
      onKeyDown={(event) => otp?.handleSlotKey(index, event)}
      style={composeStyles(
        skin.style(
          'field',
          {
            layout: {
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: px(40),
              height: px(44),
              padding: insets(0),
            },
            material: new SolidMaterial(
              colorToken(otp?.variant === 'secondary' ? 'surfaceSecondary' : 'card'),
            ),
            corners: corners(theme.palette.radii.field),
            border: {
              width: isActive ? 2 : 1,
              style: 'solid',
              color: isInvalid
                ? colorToken('critical')
                : isActive
                  ? colorToken('focusRing')
                  : colorToken('border'),
            },
            opacity: isDisabled ? 0.5 : 1,
            cursor: isDisabled ? 'default' : 'text',
            transitionMs: 120,
          },
          ['field', 'card'],
        ),
        style,
      )}
    >
      <Text
        mono
        size={16}
        weight={600}
        tone={char ? 'primary' : 'muted'}
        style={{ opacity: char ? 1 : 0.45 }}
      >
        {char || placeholderChar || (isActive ? '|' : '')}
      </Text>
    </Pressable>
  );
}

export interface InputOTPSeparatorProps {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

export function InputOTPSeparator({
  className,
  style,
  children,
}: InputOTPSeparatorProps): React.ReactElement {
  return (
    <Box
      ariaHidden
      className={className}
      dataKind="input-otp-separator"
      style={composeStyles(
        {
          layout: {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: insets(0, 2),
          },
          material: new SolidMaterial(transparentColor),
        },
        style,
      )}
    >
      {children ?? (
        <Box
          style={{
            layout: { width: px(8), height: px(2) },
            material: new SolidMaterial(colorToken('border')),
            corners: corners(1),
          }}
        />
      )}
    </Box>
  );
}

export const InputOTP = Object.assign(InputOTPRoot, {
  Group: InputOTPGroup,
  Slot: InputOTPSlot,
  Separator: InputOTPSeparator,
});
