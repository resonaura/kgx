/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ReactNode } from 'react';
import {
  Pressable,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import {
  assignRef,
  resolveCaretCssColor,
  resolveColorToCss,
  resolveSelectionCssColor,
  type HostCheckboxProps,
  type HostTextAreaProps,
  type HostTextInputProps,
  type RenderContext,
} from '@kgx/host';
import { colorToken } from '@kgx/ir';
import { nativeRole, useReachable } from './accessibility.js';
import { useNameOf } from './labels.js';
import { toHostKeyEvent } from './press.js';
import { nativeStyle } from './style.js';
import { LINE_HEIGHT, NativeText, useInheritedText } from './text.js';

function keyboard(props: HostTextInputProps): KeyboardTypeOptions {
  switch (props.inputMode ?? props.inputType) {
    case 'tel':
      return 'phone-pad';
    case 'url':
      return 'url';
    case 'email':
      return 'email-address';
    case 'numeric':
      return 'number-pad';
    case 'decimal':
    case 'number':
      return 'decimal-pad';
    default:
      return 'default';
  }
}

/** Identifiers, addresses and secrets must not be corrected or capitalized by the keyboard. */
const LITERAL = new Set(['password', 'email', 'url', 'number', 'color']);

function capitalize(value: string | undefined, literal: boolean): TextInputProps['autoCapitalize'] {
  if (value === 'words' || value === 'characters' || value === 'none') return value;
  if (value === 'off') return 'none';
  return literal ? 'none' : 'sentences';
}

function useColors(props: Pick<HostTextInputProps, 'placeholderColor'>, context: RenderContext) {
  return {
    placeholderTextColor: resolveColorToCss(
      props.placeholderColor ?? colorToken('textMuted'),
      context.theme,
      false,
    ),
    cursorColor: resolveCaretCssColor(context.caret, context.theme, false),
    selectionColor: resolveSelectionCssColor(context.selectionColor, context.theme, false),
  };
}

/** How high a line of a field is, and how much its padding and border take around the text. */
function lineOf(own: ViewStyle & TextStyle, inherited: TextStyle) {
  const size = own.fontSize ?? inherited.fontSize ?? 16;
  const edge = (value: unknown) => (typeof value === 'number' ? value : 0);
  return {
    line: own.lineHeight ?? size * LINE_HEIGHT,
    around: edge(own.paddingTop) + edge(own.paddingBottom) + 2 * edge(own.borderWidth),
  };
}

export function NativeTextInput({
  props,
  context,
}: {
  readonly props: HostTextInputProps;
  readonly context: RenderContext;
}): ReactNode {
  const { inputRef } = props;
  const inherited = useInheritedText(context);
  const name = useNameOf(props.id);
  const role = nativeRole(props.role) ?? (props.inputType === 'search' ? 'searchbox' : undefined);
  const literal = LITERAL.has(props.inputType ?? 'text');
  const stop = useReachable(!props.disabled);
  const own = nativeStyle(props.style, context);
  // As high as one line of its text, with the room around it, whatever the font calls a line.
  const { line, around } = lineOf(own, inherited);
  const oneLine =
    own.height === undefined && own.minHeight === undefined ? line + around : own.minHeight;
  return (
    <TextInput
      ref={(next) => assignRef(inputRef, next)}
      nativeID={props.id}
      {...(role && role !== 'none' ? { role } : {})}
      aria-label={props.ariaLabel ?? name}
      aria-disabled={props.disabled}
      aria-expanded={props.ariaExpanded}
      accessibilityHint={props.ariaInvalid ? 'Invalid value' : undefined}
      value={props.value}
      placeholder={props.placeholder}
      {...useColors(props, context)}
      editable={!props.disabled && !props.readOnly && stop.focusable}
      {...stop}
      maxLength={props.maxLength}
      autoFocus={props.autoFocus}
      autoCapitalize={capitalize(props.autoCapitalize, literal)}
      autoCorrect={!literal && props.spellCheck !== false}
      spellCheck={!literal && props.spellCheck !== false}
      autoComplete={props.autoComplete as TextInputProps['autoComplete']}
      secureTextEntry={props.inputType === 'password'}
      keyboardType={keyboard(props)}
      returnKeyType={props.inputType === 'search' ? 'search' : 'done'}
      onChangeText={props.onChange}
      onSubmitEditing={props.onSubmit}
      onFocus={props.onFocus}
      onBlur={props.onBlur}
      onKeyPress={props.onKeyDown ? (event) => props.onKeyDown?.(toHostKeyEvent(event)) : undefined}
      style={[inherited, { padding: 0 }, own, { minHeight: oneLine }]}
    />
  );
}

export function NativeTextArea({
  props,
  context,
}: {
  readonly props: HostTextAreaProps;
  readonly context: RenderContext;
}): ReactNode {
  const { textAreaRef } = props;
  const inherited = useInheritedText(context);
  const name = useNameOf(props.id);
  const stop = useReachable(!props.disabled);
  const own = nativeStyle(props.style, context);
  const { line, around } = lineOf(own, inherited);
  return (
    <TextInput
      ref={(next) => assignRef(textAreaRef, next)}
      nativeID={props.id}
      aria-label={props.ariaLabel ?? name}
      aria-disabled={props.disabled}
      accessibilityHint={props.customValidity || undefined}
      multiline
      // A page gives it two rows when nothing is said. On a phone its least height is enough.
      {...(typeof document === 'undefined' ? {} : { rows: props.rows ?? 4 })}
      value={props.value}
      placeholder={props.placeholder}
      {...useColors(props, context)}
      editable={!props.disabled && !props.readOnly && stop.focusable}
      {...stop}
      spellCheck={props.spellCheck}
      onChangeText={props.onChange}
      textAlignVertical="top"
      style={[inherited, { lineHeight: line, minHeight: line * (props.rows ?? 4) + around }, own]}
    />
  );
}

/** The bare checkbox leaf. The kit's Checkbox draws its own and does not come through here. */
export function NativeCheckbox({
  props,
  context,
}: {
  readonly props: HostCheckboxProps;
  readonly context: RenderContext;
}): ReactNode {
  const color = (token: 'accent' | 'materialEdge') =>
    resolveColorToCss(colorToken(token), context.theme, false);
  const marked = props.checked || props.indeterminate;
  return (
    <Pressable
      nativeID={props.id}
      role="checkbox"
      aria-label={props.ariaLabel}
      aria-checked={props.indeterminate ? 'mixed' : props.checked}
      aria-disabled={props.disabled ?? false}
      disabled={props.disabled}
      hitSlop={12}
      onPress={() => props.onChange?.(!props.checked)}
      style={[
        {
          width: 20,
          height: 20,
          borderRadius: 6,
          borderWidth: 1,
          alignItems: 'center',
          justifyContent: 'center',
          borderColor: marked ? color('accent') : color('materialEdge'),
          backgroundColor: marked ? color('accent') : 'transparent',
          opacity: props.disabled ? 0.5 : 1,
        },
        nativeStyle(props.style, context),
      ]}
    >
      {marked ? (
        <View aria-hidden>
          <NativeText
            props={{
              children: props.indeterminate ? '–' : '✓',
              style: {
                typography: { size: 13, weight: 700, color: colorToken('accentForeground') },
              },
            }}
            context={context}
          />
        </View>
      ) : null}
    </Pressable>
  );
}
