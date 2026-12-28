/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import type * as React from 'react';
import type { UiStyleSpec } from '@kgx/ir';
import type { HostDataAttrs, HostSurfaceTokens, HostTextSemantic } from './host-events.js';

export interface HostTextProps {
  readonly id?: string;
  readonly className?: string;
  readonly semantic?: HostTextSemantic;
  readonly htmlFor?: string;
  readonly dateTime?: string;
  readonly style?: UiStyleSpec;
  readonly surfaceTokens?: HostSurfaceTokens;
  readonly role?: string;
  readonly title?: string;
  readonly ariaLabel?: string;
  readonly ariaHidden?: boolean;
  readonly ariaLive?: 'polite' | 'assertive' | 'off';
  readonly asParagraph?: boolean;
  readonly dataKind?: string;
  readonly dataAttrs?: HostDataAttrs;
  readonly textRef?: React.Ref<unknown>;
  readonly children?: React.ReactNode;
}

export interface HostHeadingProps {
  readonly id?: string;
  readonly className?: string;
  readonly title?: string;
  readonly tabIndex?: number;
  readonly headingRef?: React.Ref<unknown>;
  readonly style?: UiStyleSpec;
  readonly level?: 1 | 2 | 3 | 4 | 5;
  readonly dataKind?: string;
  readonly dataAttrs?: HostDataAttrs;
  readonly children?: React.ReactNode;
}

/**
 * A font chosen by its name, with those of the theme behind it. A browser that has no such font
 * would otherwise take its own default, which has serifs. A stack stays as it is.
 */
export function namedFontStack(name: string, fallback: string): string {
  if (name.includes(',')) return name;
  const bare = name.trim().replace(/^(["'])(.*)\1$/, '$2');
  return `"${bare.replaceAll('"', '')}", ${fallback}`;
}
