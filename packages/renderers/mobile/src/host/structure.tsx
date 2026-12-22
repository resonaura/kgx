/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createContext, useContext, useState, type ReactNode } from 'react';
import { Linking, Pressable, ScrollView, Text, View, type ViewStyle } from 'react-native';
import type {
  HostCodeProps,
  HostDisclosureProps,
  HostFileInputProps,
  HostFormProps,
  HostLinkProps,
  RenderContext,
} from '@kgx/host';
import { useNativePorts } from './ports.js';
import { nativeStyle, splitInherited } from './style.js';
import {
  InsideText,
  LINE_HEIGHT,
  NativeText,
  TextScope,
  useInheritedText,
  ViewChildren,
} from './text.js';

const SubmitContext = createContext<(() => void) | undefined>(undefined);

/** Submits the form around a control, as Enter or a submit button does in a browser. */
export function useNativeSubmit(): (() => void) | undefined {
  return useContext(SubmitContext);
}

export function NativeForm({
  props,
  context,
}: {
  readonly props: HostFormProps;
  readonly context: RenderContext;
}): ReactNode {
  return (
    <SubmitContext.Provider value={props.onSubmit}>
      <View nativeID={props.id} style={nativeStyle(props.style, context)}>
        <ViewChildren context={context}>{props.children}</ViewChildren>
      </View>
    </SubmitContext.Provider>
  );
}

/** Addresses a link may open. Anything else, `javascript:` included, is not a link. */
const OPENABLE = /^(?:https?|mailto|tel|sms|geo):/i;

export function NativeLink({
  props,
  context,
}: {
  readonly props: HostLinkProps;
  readonly context: RenderContext;
}): ReactNode {
  const { box, text } = splitInherited(nativeStyle(props.style, context));
  const open = () => {
    props.onPress?.();
    if (OPENABLE.test(props.href)) Linking.openURL(props.href).catch(() => {});
  };
  return (
    <Pressable
      nativeID={props.id}
      role="link"
      aria-label={props.title}
      hitSlop={8}
      onPress={open}
      style={box}
    >
      <TextScope style={text}>
        <ViewChildren context={context}>{props.children}</ViewChildren>
      </TextScope>
    </Pressable>
  );
}

/** Code between words does not push the lines apart: its padding is over the space of the line. */
function inLine({ paddingTop, paddingBottom }: ViewStyle): ViewStyle {
  return {
    marginTop: typeof paddingTop === 'number' ? -paddingTop : 0,
    marginBottom: typeof paddingBottom === 'number' ? -paddingBottom : 0,
  };
}

export function NativeCode({
  props,
  context,
}: {
  readonly props: HostCodeProps;
  readonly context: RenderContext;
}): ReactNode {
  const inherited = useInheritedText(context);
  const between = useContext(InsideText);
  const { box, text } = splitInherited(nativeStyle(props.style, context));
  const code = (
    <Text
      selectable
      aria-label={props.ariaLabel}
      style={[
        inherited,
        { fontFamily: context.theme.palette.fontFamilies.mono },
        // Next to other views it is a line of its own, as high as any other text of its size.
        !props.block && !between && { lineHeight: LINE_HEIGHT * (text?.fontSize ?? 16) },
        text,
      ]}
    >
      {props.children}
    </Text>
  );
  // Long lines scroll sideways, so code keeps its line breaks on a narrow screen.
  return props.block ? (
    <ScrollView horizontal nativeID={props.id} style={box}>
      {code}
    </ScrollView>
  ) : (
    <View nativeID={props.id} style={[box, between && inLine(box)]}>
      {code}
    </View>
  );
}

export function NativeDisclosure({
  props,
  context,
}: {
  readonly props: HostDisclosureProps;
  readonly context: RenderContext;
}): ReactNode {
  const [open, setOpen] = useState(props.defaultOpen ?? false);
  return (
    <View nativeID={props.id} style={nativeStyle(props.style, context)}>
      <Pressable
        role="button"
        aria-expanded={open}
        onPress={() => {
          setOpen(!open);
          props.onToggle?.(!open);
        }}
        // As tall as its words, as elsewhere, and as easy to hit as a finger needs.
        hitSlop={{ top: 11, bottom: 11 }}
      >
        <ViewChildren context={context}>{props.summary}</ViewChildren>
      </Pressable>
      {/* Hidden, not removed: a closed section keeps its drafts. */}
      <View style={{ display: open ? 'flex' : 'none' }}>
        <ViewChildren context={context}>{props.children}</ViewChildren>
      </View>
    </View>
  );
}

export function NativeFileInput({
  props,
  context,
}: {
  readonly props: HostFileInputProps;
  readonly context: RenderContext;
}): ReactNode {
  const { pickFile } = useNativePorts();
  const [failed, setFailed] = useState(false);
  // Without a picker the control says it cannot be used rather than doing nothing when pressed.
  const disabled = props.disabled || !pickFile;
  const label = props.ariaLabel ?? 'Choose file';
  const pick = async () => {
    setFailed(false);
    try {
      const picked = await pickFile?.(props.accept);
      if (picked) props.onFileChange?.(picked.file);
    } catch {
      setFailed(true);
    }
  };
  return (
    <Pressable
      nativeID={props.id}
      role="button"
      aria-label={label}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={() => void pick()}
      style={[
        { minHeight: 44, justifyContent: 'center', opacity: disabled ? 0.5 : 1 },
        nativeStyle(props.style, context),
      ]}
    >
      <NativeText
        props={{ children: failed ? `${label} (failed, try again)` : label }}
        context={context}
      />
    </Pressable>
  );
}
