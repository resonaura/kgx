/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  Children,
  createContext,
  Fragment,
  isValidElement,
  useContext,
  type ReactNode,
} from 'react';
import { Text, type TextStyle } from 'react-native';
import type { HostHeadingProps, HostTextProps, RenderContext } from '@kgx/host';
import { hiddenFromAccessibility, nativeRole } from './accessibility.js';
import { nativeStyle, rootTextStyle } from './style.js';

/** The line height the browser reset gives every page, as a multiple of the font size. */
const LINE_HEIGHT = 1.4;

/** Text style handed down by the views above, and whether this text is already inside another. */
const InheritedText = createContext<TextStyle | undefined>(undefined);
const InsideText = createContext(false);

export function TextScope({
  style,
  children,
}: {
  readonly style: TextStyle | undefined;
  readonly children?: ReactNode;
}): ReactNode {
  const outer = useContext(InheritedText);
  if (!style) return children;
  return <InheritedText.Provider value={{ ...outer, ...style }}>{children}</InheritedText.Provider>;
}

export function useInheritedText(context: RenderContext): TextStyle {
  return { ...rootTextStyle(context), ...useContext(InheritedText) };
}

/** Bare strings are text in a browser and a crash inside a native view, so they get a `Text`. */
export function ViewChildren({
  context,
  children,
}: {
  readonly context: RenderContext;
  readonly children?: ReactNode;
}): ReactNode {
  const parts: ReactNode[] = [];
  let run: string[] = [];
  const flush = () => {
    const text = run.join('');
    run = [];
    if (text.trim())
      parts.push(
        <NativeText key={`text-${parts.length}`} props={{ children: text }} context={context} />,
      );
  };
  Children.forEach(children, (child) => {
    if (typeof child === 'string' || typeof child === 'number') run.push(String(child));
    else {
      flush();
      if (isValidElement(child) && child.type === Fragment) {
        const { children: inner } = child.props as { readonly children?: ReactNode };
        parts.push(
          <ViewChildren key={child.key ?? `fragment-${parts.length}`} context={context}>
            {inner}
          </ViewChildren>,
        );
      } else if (child !== null && child !== undefined && typeof child !== 'boolean') {
        parts.push(
          isValidElement(child) ? (
            <Fragment key={child.key ?? parts.length}>{child}</Fragment>
          ) : (
            child
          ),
        );
      }
    }
  });
  flush();
  return parts;
}

export function NativeText({
  props,
  context,
  heading,
}: {
  readonly props: HostTextProps & Pick<HostHeadingProps, 'level'>;
  readonly context: RenderContext;
  readonly heading?: boolean;
}): ReactNode {
  const inherited = useInheritedText(context);
  const nested = useContext(InsideText);
  const own = nativeStyle(props.style, context);
  const typography = props.style?.typography;
  const size = own.fontSize ?? inherited.fontSize ?? 16;
  const lines =
    typography?.maxLines ??
    (typography?.truncate || typography?.whiteSpace === 'nowrap' ? 1 : undefined);
  if (props.semantic === 'break') return <Text>{'\n'}</Text>;
  return (
    <InsideText.Provider value>
      <Text
        nativeID={props.id}
        role={heading ? 'heading' : nativeRole(props.role)}
        aria-label={props.ariaLabel}
        aria-live={props.ariaLive}
        {...hiddenFromAccessibility(props.ariaHidden)}
        numberOfLines={lines}
        // Text inside text already has its parent's style, and a line cannot shrink there.
        style={nested ? own : [{ flexShrink: 1, lineHeight: LINE_HEIGHT * size }, inherited, own]}
      >
        {props.children}
      </Text>
    </InsideText.Provider>
  );
}
