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
import { designField } from '../../design/field.js';
import { DecorationLayer } from '../../design/layer.js';
import { composeStyles } from '../../styles/sheet.js';
import { createGlassSurfaceMaterial } from '../../tokens/controls.js';
import { useKgxUi } from '../context.js';
import { Box, Row, Stack, Text, TextInput } from '../elements.js';
import { GlassRim } from '../glass-rim.js';
import { GlassWithinContext, useControllable } from '../kit/controllable.js';
import {
  FieldContext,
  FormValidationContext,
  normalizeValidationErrors,
  resolveFormErrors,
  useSurfaceVariant,
} from './context.js';
import { useSay } from '../provider/language.js';
import { resolveOtpNext } from './otp-value.js';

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
  const [echo, setEcho] = React.useState<string | null>(null);
  const [focused, setFocused] = React.useState(false);
  const [submittedErrors, setSubmittedErrors] = React.useState<readonly string[]>([]);
  const lastCompletedRef = React.useRef<string | null>(null);

  React.useLayoutEffect(() => {
    if (echo !== null) setEcho(null);
  }, [echo]);

  React.useEffect(() => {
    if (value.length < maxLength) lastCompletedRef.current = null;
  }, [value, maxLength]);

  const activeIndex = Math.min(value.length, Math.max(0, maxLength - 1));

  const commit = React.useCallback(
    (nextRaw: string) => {
      if (isDisabled) return;
      const cleaned = resolveOtpNext(value, nextRaw, maxLength, pattern, pasteTransformer);
      if (cleaned !== value) {
        setValue(cleaned);
      } else if (cleaned !== nextRaw) {
        // Force controlled prop change so native TextInput drops rejected chars and re-anchors its caret.
        setEcho(nextRaw);
      }
      if (cleaned.length === maxLength && lastCompletedRef.current !== cleaned) {
        lastCompletedRef.current = cleaned;
        onComplete?.(cleaned);
      } else if (cleaned.length < maxLength) {
        lastCompletedRef.current = null;
      }
      if (submittedErrors.length > 0 && cleaned.length === maxLength) setSubmittedErrors([]);
    },
    [isDisabled, maxLength, onComplete, pasteTransformer, pattern, setValue, submittedErrors.length, value],
  );

  const handleKeyDown = React.useCallback(
    (event: HostKeyEvent) => {
      if (isDisabled) return;
      if (
        event.key === 'ArrowLeft' ||
        event.key === 'ArrowRight' ||
        event.key === 'Home' ||
        event.key === 'End'
      ) {
        event.preventDefault();
        return;
      }
      if (event.key === 'Enter' && value.length === maxLength) {
        event.preventDefault();
        lastCompletedRef.current = value;
        onComplete?.(value);
      }
    },
    [isDisabled, maxLength, onComplete, value],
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
        }}
      >
        <Stack
          id={id}
          gapPx={6}
          className={className}
          dataKind="input-otp"
          style={composeStyles({ layout: { position: 'relative' } }, style)}
        >
          <Box
            style={{
              layout: { position: 'relative', display: 'inline-flex', alignSelf: 'start' },
            }}
          >
            <Row
              gapPx={10}
              align="center"
              style={{
                layout: { position: 'relative', writingDirection: 'ltr' },
                pointerEvents: 'none',
              }}
            >
              {children ?? defaultSlots}
            </Row>
            <Box
              style={{
                layout: {
                  position: 'absolute',
                  inset: insets(0),
                  width: pct(100),
                  height: pct(100),
                  overflow: 'hidden',
                  zIndex: 2,
                },
                opacity: 0.001,
                cursor: isDisabled ? 'default' : 'text',
              }}
            >
              <TextInput
                name={name}
                value={echo ?? value}
                inputMode={inputMode}
                autoComplete="one-time-code"
                autoFocus={autoFocus}
                disabled={isDisabled}
                ariaLabel={ariaLabel}
                ariaInvalid={isInvalid}
                onChange={commit}
                onKeyDown={handleKeyDown}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                style={{
                  layout: { width: pct(100), height: pct(100), padding: insets(0) },
                  material: new SolidMaterial(transparentColor),
                  border: { width: 0, style: 'none', color: transparentColor },
                  typography: { color: transparentColor, size: 1 },
                }}
              />
            </Box>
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
      gapPx={8}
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

const SLOT_RADIUS = 12;

const SLOT_LAYOUT = {
  position: 'relative' as const,
  display: 'inline-flex' as const,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
  width: px(42),
  height: px(48),
  padding: insets(0),
  overflow: 'hidden' as const,
};

export function InputOTPSlot({ index, className, style }: InputOTPSlotProps): React.ReactElement {
  const ctx = useKgxUi();
  const within = React.useContext(GlassWithinContext);
  const otp = React.useContext(InputOTPContext);
  const char = otp?.value[index] ?? '';
  const isActive = Boolean(otp?.focused && otp.activeIndex === index);
  const isInvalid = Boolean(otp?.isInvalid);
  const isDisabled = Boolean(otp?.isDisabled);
  const placeholderChar =
    !char && otp?.placeholder ? (otp.placeholder[index] ?? otp.placeholder[0]) : '';
  const slotBorder = isInvalid
    ? { width: 1.5, style: 'solid' as const, color: colorToken('critical') }
    : isActive
      ? { width: 2, style: 'solid' as const, color: colorToken('focusRing') }
      : { width: 0.5, style: 'solid' as const, color: colorToken('materialEdge') };
  const slotMaterial = createGlassSurfaceMaterial(ctx.theme, {
    variant: within ? 'within' : 'field',
    rimPreset: 'none',
    reducedTransparency: ctx.viewport.reducedTransparency,
  });
  const slotCorners = corners(SLOT_RADIUS, 'superellipse', 1.4);
  const designed = ctx.design
    ? designField({
        design: ctx.design,
        size: 'lg',
        focused: isActive,
        disabled: isDisabled,
        structure: { layout: SLOT_LAYOUT },
        kitLook: {
          material: slotMaterial,
          corners: slotCorners,
          border: slotBorder,
          typography: { color: isDisabled ? colorToken('placeholder') : colorToken('textPrimary') },
        },
        kitRim: ctx.viewport.reducedTransparency
          ? null
          : { preset: 'pill', radiusPx: SLOT_RADIUS, opacity: 0.56 },
      })
    : undefined;

  return (
    <Box
      ariaHidden
      className={className}
      dataKind="input-otp-slot"
      dataAttrs={{ active: isActive ? 'true' : undefined, filled: char ? 'true' : undefined }}
      style={composeStyles(
        designed?.style ?? {
          layout: SLOT_LAYOUT,
          material: slotMaterial,
          corners: slotCorners,
          border: slotBorder,
          opacity: isDisabled ? 0.55 : 1,
          transitionMs: 120,
        },
        style,
      )}
    >
      {char ? (
        <Text mono size={18} weight={600} tone="primary">
          {char}
        </Text>
      ) : isActive ? (
        <Box
          style={{
            layout: { width: px(2), height: px(20) },
            corners: corners(1, 'round'),
            material: new SolidMaterial(colorToken('accent')),
          }}
        />
      ) : placeholderChar ? (
        <Text mono size={18} weight={600} tone="muted" style={{ opacity: 0.4 }}>
          {placeholderChar}
        </Text>
      ) : null}
      {designed ? (
        <DecorationLayer decoration={designed.decoration} />
      ) : (
        !ctx.viewport.reducedTransparency && (
          <GlassRim preset="pill" radiusPx={SLOT_RADIUS} opacity={0.56} />
        )
      )}
    </Box>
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
          layout: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: insets(0, 2) },
          material: new SolidMaterial(transparentColor),
        },
        style,
      )}
    >
      {children ?? (
        <Box
          style={{
            layout: { width: px(8), height: px(2) },
            material: new SolidMaterial(colorToken('textMuted', 0.45)),
            corners: corners(1, 'round'),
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
