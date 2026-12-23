/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** The browser, which the others are compared with, React Native's views, and KGX's own engine. */
export type Renderer = 'dom' | 'mobile' | 'native';

/**
 * Everything a scene can be looked at under besides the usual: a person who wants more contrast,
 * the focus on the first control or a finger on it, type one and a half times as large, and a page
 * that is read from right to left.
 */
export const CONDITIONS = ['contrast', 'focus', 'pressed', 'large', 'rtl'] as const;
export type Condition = (typeof CONDITIONS)[number];

export interface Scene {
  readonly id: string;
  readonly width: number;
  readonly mode: 'light' | 'dark';
  readonly renderer: Renderer;
  readonly condition?: Condition;
  /** How high the window of the engine is, which cannot show more than fits in it. */
  readonly height?: number;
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
  /** Surfaces with two outlines, of which there should be none. */
  readonly doubled: readonly string[];
  /** Texts that stick out of what they are on. */
  readonly spilled: readonly string[];
}

/** What the page offers the runner, as `globalThis.kgxParity`. */
export interface PageApi {
  list(): string[];
  /** Starts the engine, which takes time that a clock standing still does not give. */
  start(): Promise<void>;
  show(scene: Scene): void;
  measure(): Shown;
  /** A finger on the engine's canvas, whose elements the page does not know. */
  press(x: number, y: number): void;
  /** The same finger, which stays there. */
  hold(x: number, y: number): void;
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
  readonly renderer: Renderer;
  readonly id: string;
  readonly width: number;
  readonly mode: Scene['mode'];
  readonly state: 'rest' | 'open' | Condition;
  readonly difference?: Difference;
  readonly error?: string;
}

/** What a run drew, beside its results, so that the runs of several machines add up to one. */
export interface Drawn {
  /** Which part of how many this is. */
  readonly part: readonly [number, number];
  readonly components: readonly string[];
  /** Surfaces with two outlines. */
  readonly doubled: readonly string[];
}
