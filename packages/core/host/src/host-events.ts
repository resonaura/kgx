/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

export interface HostBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface HostPointerEvent {
  readonly target: unknown;
  readonly currentTarget: { contains(node: unknown): boolean };
  stopPropagation(): void;
}

export type HostDataAttrs = Readonly<Record<string, string | boolean | undefined>>;
export type HostSurfaceTokens = Readonly<Record<string, string | number | undefined>>;

export type HostBoxSemantic =
  | 'box'
  | 'section'
  | 'header'
  | 'footer'
  | 'main'
  | 'aside'
  | 'nav'
  | 'article'
  | 'list'
  | 'ordered-list'
  | 'listitem'
  | 'dl'
  | 'dt'
  | 'dd'
  | 'fieldset'
  | 'legend'
  | 'table'
  | 'colgroup'
  | 'col'
  | 'thead'
  | 'tbody'
  | 'tr'
  | 'th'
  | 'td';

export type HostTextSemantic =
  | 'span'
  | 'p'
  | 'strong'
  | 'small'
  | 'em'
  | 'label'
  | 'swatch'
  | 'kbd'
  | 'time'
  | 'output'
  | 'bold'
  | 'break';

export interface HostBlurEvent {
  readonly currentTarget: { contains(node: unknown): boolean };
  readonly relatedTarget: unknown;
}

export interface HostKeyEvent {
  readonly key: string;
  /** The key is held down, and this is not its first event. */
  readonly repeat?: boolean;
  readonly altKey?: boolean;
  readonly shiftKey?: boolean;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly target: unknown;
  readonly currentTarget: unknown;
  preventDefault(): void;
  stopPropagation(): void;
}

/** A press with the pointer or the keys. */
export interface HostPressEvent {
  /** Which press in a row it is, and 0 for the keys. */
  readonly detail: number;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  /** The main button of the pointer is 0. */
  readonly button?: number;
  /** A program did it, and no hand, when this is `false`. */
  readonly isTrusted?: boolean;
}

export interface HostScrollEvent {
  readonly scrollLeft: number;
  readonly scrollTop: number;
}

export interface HostTouchEvent {
  readonly currentTarget: {
    scrollTo(options: { left: number; behavior: 'instant' }): void;
    setChildStyleProperty(name: string, value: string): void;
  };
}
