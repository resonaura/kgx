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
