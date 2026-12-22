/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useState, type ReactNode } from 'react';
import { FlatList, Modal, Pressable, View } from 'react-native';
import { colorToken } from '@kgx/ir';
import { resolveColorToCss, type HostSelectProps, type RenderContext } from '@kgx/host';
import { nativeStyle } from './style.js';
import { NativeText } from './text.js';

/** The bare select leaf: a button that opens the options in a sheet at the bottom of the window. */
export function NativeSelect({
  props,
  context,
}: {
  readonly props: HostSelectProps;
  readonly context: RenderContext;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const chosen = new Set(props.multiple ? (props.values ?? []) : [props.value]);
  const label =
    props.options
      .filter((option) => chosen.has(option.value))
      .map((option) => option.label)
      .join(', ') || '—';
  const color = (token: 'backdropFallback' | 'materialEdge') =>
    resolveColorToCss(colorToken(token), context.theme, false);
  const choose = (value: string) => {
    if (!props.multiple) {
      setOpen(false);
      if (value !== props.value) props.onChange?.(value);
      return;
    }
    if (!chosen.delete(value)) chosen.add(value);
    props.onMultiChange?.(
      props.options.filter((option) => chosen.has(option.value)).map((option) => option.value),
    );
  };
  const close = () => setOpen(false);
  return (
    <>
      <Pressable
        nativeID={props.id}
        role="combobox"
        aria-label={props.ariaLabel}
        aria-expanded={open}
        aria-disabled={props.disabled ?? false}
        aria-hidden={props.ariaHidden}
        accessibilityValue={{ text: label }}
        disabled={props.disabled}
        onPress={() => setOpen(true)}
        style={nativeStyle(props.style, context)}
      >
        <NativeText props={{ children: label }} context={context} />
      </Pressable>
      <Modal
        transparent
        visible={open}
        animationType={context.viewport.reducedMotion ? 'none' : 'slide'}
        onRequestClose={close}
      >
        <Pressable
          role="button"
          aria-label="Close"
          onPress={close}
          style={{ flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.32)' }}
        />
        <View
          accessibilityViewIsModal
          onAccessibilityEscape={close}
          style={{
            maxHeight: '60%',
            paddingBottom: 24,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            backgroundColor: color('backdropFallback'),
          }}
        >
          <FlatList
            data={props.options}
            keyExtractor={(option) => option.value}
            renderItem={({ item }) => (
              <Pressable
                role={props.multiple ? 'checkbox' : 'radio'}
                aria-checked={chosen.has(item.value)}
                aria-disabled={item.disabled ?? false}
                disabled={item.disabled}
                onPress={() => choose(item.value)}
                style={{
                  minHeight: 48,
                  paddingHorizontal: 20,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  borderBottomWidth: 1,
                  borderBottomColor: color('materialEdge'),
                  opacity: item.disabled ? 0.4 : 1,
                }}
              >
                <NativeText props={{ children: item.label }} context={context} />
                {chosen.has(item.value) ? (
                  <NativeText props={{ children: '✓', ariaHidden: true }} context={context} />
                ) : null}
              </Pressable>
            )}
          />
        </View>
      </Modal>
    </>
  );
}
