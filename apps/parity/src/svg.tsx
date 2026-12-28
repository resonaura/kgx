/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { CSSProperties } from 'react';

type Style = CSSProperties | readonly Style[] | null | undefined | false;

const flatten = (style: Style): CSSProperties =>
  Array.isArray(style)
    ? Object.assign({}, ...style.map(flatten))
    : ((style || {}) as CSSProperties);

const SINGLE = new Set(['button', 'img', 'link', 'switch', 'checkbox', 'radio', 'tab', 'menuitem']);

/** Stands in for `react-native-svg`, which has no build for a plain browser bundle. */
export function SvgXml({
  xml,
  width,
  height,
  color,
  style,
  role,
  preserveAspectRatio,
  accessibilityLabel,
}: {
  readonly xml: string | null;
  readonly width?: number | string;
  readonly height?: number | string;
  readonly color?: string;
  readonly style?: Style;
  readonly role?: string;
  readonly preserveAspectRatio?: string;
  readonly accessibilityLabel?: string;
}) {
  // The view's own size wins over that of the drawing, as it does there.
  const root = [
    'aria-hidden="true"',
    preserveAspectRatio && `preserveAspectRatio="${preserveAspectRatio}"`,
    (width !== undefined || height !== undefined) && 'style="width: 100%; height: 100%"',
  ].filter(Boolean);
  const markup = xml?.replace('<svg', ['<svg', ...root].join(' '));
  // On a phone a view that has a name is one element, and nothing inside it is another. A name
  // on something that holds others, such as a list or a scroller, does not make it one.
  const hide = (element: HTMLSpanElement | null) => {
    const named = element?.parentElement?.closest('[aria-label]');
    const role = named?.getAttribute('role');
    const single = role
      ? SINGLE.has(role)
      : named && !named.querySelector('[role=button],[role=textbox],button,input,textarea');
    if (single) element?.setAttribute('aria-hidden', 'true');
  };
  return (
    <span
      ref={hide}
      role={accessibilityLabel ? role : undefined}
      aria-label={accessibilityLabel}
      aria-hidden={accessibilityLabel ? undefined : true}
      style={{ display: 'inline-flex', flexShrink: 0, width, height, color, ...flatten(style) }}
      dangerouslySetInnerHTML={{ __html: markup ?? '' }}
    />
  );
}
