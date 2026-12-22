/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export type Renderer = 'dom' | 'mobile';

export interface Scene {
  readonly id: string;
  readonly width: number;
  readonly mode: 'light' | 'dark';
  readonly renderer: Renderer;
}

export interface TextBox {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface Shown {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  readonly texts: readonly TextBox[];
  /** Names of the library's components on the page. */
  readonly components: readonly string[];
}

/** What the page offers the runner, as `globalThis.kgxParity`. */
export interface PageApi {
  list(): string[];
  show(scene: Scene): void;
  measure(): Shown;
}

export interface Difference {
  /** Part of the picture that is visibly not the same, from 0 to 1. */
  readonly pixels: number;
  /** Difference of the height of the specimen, in logical pixels. */
  readonly height: number;
  /** How far the most displaced text is from its place in the reference, in logical pixels. */
  readonly text: number;
  /** Lines of the accessibility tree that only one of the two has. */
  readonly semantics: number;
}

/** A difference that is there and why. Without the reason the run fails. */
export interface Known extends Difference {
  readonly reason: string;
}

export interface Result {
  readonly id: string;
  readonly width: number;
  readonly mode: Scene['mode'];
  readonly state: 'rest' | 'open';
  readonly difference?: Difference;
  readonly error?: string;
}
