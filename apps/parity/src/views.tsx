/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * React Native's views as a run needs them. On a phone the system makes text larger by itself, with
 * its lines and up to the limit that a text sets. The views for a browser do not, so these do.
 */
import {
  createContext,
  createElement,
  useCallback,
  useContext,
  type ReactNode,
  type Ref,
} from 'react';
import * as Web from 'react-native-web';

export * from 'react-native-web';

let scale = 1;
/** How much larger than usual the person has the text. */
export const setTextScale = (next: number): void => void (scale = next);

interface Sizes {
  readonly fontSize?: number;
  readonly lineHeight?: number;
  readonly letterSpacing?: number;
}
interface TextProps {
  readonly allowFontScaling?: boolean;
  readonly maxFontSizeMultiplier?: number;
  readonly style?: unknown;
  readonly children?: ReactNode;
}
const Limit = createContext<number | undefined>(undefined);
/** What the system gives text without a size of its own. */
const DEFAULT_SIZE = 14;

function larger(props: TextProps, limit: number | undefined, nested: boolean): Sizes | undefined {
  const by = props.allowFontScaling === false ? 1 : Math.min(scale, limit ?? Infinity);
  if (by === 1) return undefined;
  const { fontSize, lineHeight, letterSpacing } = (Web.StyleSheet.flatten(props.style) ??
    {}) as Sizes;
  const size = fontSize ?? (nested ? undefined : DEFAULT_SIZE);
  return {
    ...(size === undefined ? {} : { fontSize: size * by }),
    ...(lineHeight === undefined ? {} : { lineHeight: lineHeight * by }),
    ...(letterSpacing === undefined ? {} : { letterSpacing: letterSpacing * by }),
  };
}

export function Text(props: TextProps): ReactNode {
  const outer = useContext(Limit);
  const limit = props.maxFontSizeMultiplier ?? outer;
  const style = [props.style, larger(props, limit, outer !== undefined)];
  return (
    <Limit.Provider value={limit ?? Infinity}>
      {createElement(Web.Text, { ...props, style })}
    </Limit.Provider>
  );
}

const SELECTION = '--parity-selection';
let hasRule = false;
/** The colour of a selection, which a phone takes from the field and a browser from a style sheet. */
function paintSelection(field: HTMLElement, color: string): void {
  if (!hasRule) {
    hasRule = true;
    const rule = document.createElement('style');
    rule.textContent = `:is(input, textarea)::selection { background-color: var(${SELECTION}); }`;
    document.head.append(rule);
  }
  field.style.setProperty(SELECTION, color);
}

export function TextInput({
  ref,
  selectionColor,
  ...props
}: TextProps & {
  readonly ref?: Ref<HTMLElement>;
  readonly selectionColor?: string;
}): ReactNode {
  const attach = useCallback(
    (field: HTMLElement | null) => {
      if (field && selectionColor) paintSelection(field, selectionColor);
      if (typeof ref === 'function') return ref(field);
      if (ref) ref.current = field;
      return undefined;
    },
    [ref, selectionColor],
  );
  const style = [props.style, larger(props, props.maxFontSizeMultiplier, false)];
  return createElement(Web.TextInput, { ...props, ref: attach, style });
}
