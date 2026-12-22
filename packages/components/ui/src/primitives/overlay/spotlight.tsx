/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import type { HostTextInputProps } from '@kgx/host';
import {
  colorToken,
  corners,
  GradientMaterial,
  insets,
  rgba,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type CaretStyleSpec,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Box, Pressable, TextInput } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { useControllable } from '../kit/controllable.js';
import { Glass } from '../kit/glass.js';

export interface SpotlightState {
  readonly value: string;
  readonly setValue: (value: string) => void;
  readonly submit: () => void;
}

export interface SpotlightProps extends Pick<
  HostTextInputProps,
  | 'id'
  | 'name'
  | 'autoFocus'
  | 'disabled'
  | 'inputRef'
  | 'onKeyDown'
  | 'onFocus'
  | 'onBlur'
  | 'placeholder'
  | 'className'
  | 'style'
> {
  readonly value?: string;
  readonly defaultValue?: string;
  readonly 'aria-label'?: string;
  readonly onChange?: (query: string) => void;
  readonly onSubmit?: (query: string) => void;
  readonly onDismiss?: () => void;
  readonly onVoice?: () => void;
  readonly leading?: React.ReactNode;
  readonly trailing?: React.ReactNode;
  readonly caret?: CaretStyleSpec;
  readonly fieldStyle?: UiStyleSpec;
  readonly panelStyle?: UiStyleSpec;
  /** Use a custom panel when the content already supplies its own background or scrolling. */
  readonly panel?: 'glass' | 'custom';
  readonly children?: React.ReactNode | ((state: SpotlightState) => React.ReactNode);
}

/** An inline search surface. The parent owns presentation, shortcuts and the results model. */
export function Spotlight({
  value: controlled,
  defaultValue = '',
  onChange,
  onSubmit,
  onDismiss,
  onVoice,
  placeholder = 'Search or Ask',
  'aria-label': ariaLabel,
  leading,
  trailing,
  caret,
  className,
  style,
  fieldStyle,
  panelStyle,
  panel = 'glass',
  children,
  ...input
}: SpotlightProps) {
  const { caret: global, theme } = useKgxUi();
  const dark = theme.mode === 'dark';
  const shape = fieldStyle?.corners ?? corners(33, 'round');
  const noBorder = { width: 0, style: 'none', color: transparentColor } as const;
  const [value, setValue] = useControllable(controlled, defaultValue, onChange);
  const submit = () => {
    if (!input.disabled) onSubmit?.(value);
  };
  const content = typeof children === 'function' ? children({ value, setValue, submit }) : children;
  const customColor =
    global?.color !== undefined ||
    global?.glowColor !== undefined ||
    (global?.variant !== undefined && global.variant !== 'plain');
  const voice = onVoice && (
    <Pressable
      ariaLabel="Voice search"
      onActivate={onVoice}
      disabled={input.disabled}
      style={{
        layout: {
          width: px(32),
          height: px(32),
          alignItems: 'center',
          justifyContent: 'center',
          padding: insets(0),
        },
        corners: corners(16),
        material: new SolidMaterial(transparentColor),
        typography: { color: colorToken('textMuted') },
        states: { hover: { material: new SolidMaterial(colorToken('glassWithin')) } },
      }}
    >
      <KgxIcon name="mic" size={19} />
    </Pressable>
  );
  return (
    <Box
      className={className}
      dataKind="spotlight"
      style={composeStyles(
        {
          layout: {
            display: 'flex',
            direction: 'column',
            gap: px(8),
            width: pct(100),
            maxWidth: px(400),
            minWidth: px(0),
          },
        },
        style,
      )}
    >
      <Glass
        radiusPx={33}
        paddingPx={0}
        dataKind="spotlight-field"
        style={composeStyles(
          {
            layout: {
              direction: 'row',
              alignItems: 'center',
              gap: px(10),
              height: px(66),
              padding: insets(0, 20, 0, 28),
            },
            corners: shape,
            border: noBorder,
            opacity: input.disabled ? 0.5 : 1,
          },
          fieldStyle,
        )}
      >
        <Box
          ariaHidden
          dataKind="spotlight-shade"
          style={{
            layout: { position: 'absolute', inset: insets(0), zIndex: -1 },
            corners: shape,
            material: new GradientMaterial(
              [
                { offset: 0, color: rgba(0, 0, 0, dark ? 0.94 : 0.16) },
                { offset: 1, color: transparentColor },
              ],
              180,
            ),
            pointerEvents: 'none',
          }}
        />
        {leading}
        <TextInput
          {...input}
          value={value}
          placeholder={placeholder}
          ariaLabel={ariaLabel ?? placeholder}
          role="searchbox"
          autoComplete="off"
          spellCheck={false}
          caret={{ ...(!customColor ? { variant: 'prismatic' } : {}), ...caret }}
          onChange={setValue}
          onSubmit={submit}
          onKeyDown={(event) => {
            input.onKeyDown?.(event);
            if (event.key === 'Escape' && onDismiss) {
              event.preventDefault();
              event.stopPropagation();
              onDismiss();
            }
          }}
          style={{
            layout: {
              flexGrow: 1,
              flexShrink: 1,
              minWidth: px(0),
              height: pct(100),
              padding: insets(0),
            },
            material: new SolidMaterial(transparentColor),
            border: { width: 0, style: 'none', color: transparentColor },
            typography: { size: 17, color: colorToken('textPrimary') },
          }}
        />
        {trailing === undefined ? voice : trailing}
      </Glass>
      {content != null &&
        content !== false &&
        (panel === 'custom' ? (
          content
        ) : (
          <Glass
            radiusPx={28}
            paddingPx={10}
            dataKind="spotlight-panel"
            style={composeStyles({ border: noBorder }, panelStyle)}
          >
            {content}
          </Glass>
        ))}
    </Box>
  );
}
