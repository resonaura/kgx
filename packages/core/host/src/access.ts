/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Where an element is, in the coordinates of the window that is drawn into. */
export interface AccessBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** What an element says of itself, in the words of ARIA. What it does not tell is left out. */
export interface AccessStates {
  readonly checked?: boolean;
  readonly selected?: boolean;
  readonly pressed?: boolean;
  readonly expanded?: boolean;
  readonly disabled?: boolean;
  readonly required?: boolean;
  readonly invalid?: boolean;
  readonly busy?: boolean;
  readonly modal?: boolean;
  readonly readOnly?: boolean;
  /** What is written in it must not be told. */
  readonly secret?: boolean;
  /** A press opens a menu or something like it. */
  readonly opens?: boolean;
}

export interface AccessNode {
  /** The same for as long as the element is there. */
  readonly id: string;
  /** The `id` that a program gave the element. */
  readonly mark?: string;
  /** Of ARIA; none for what only holds others, and for text. */
  readonly role?: string;
  readonly label?: string;
  /** Text that the element itself has, without that of its children. */
  readonly text?: string;
  readonly value?: string;
  readonly states: AccessStates;
  readonly level?: number;
  readonly live?: 'polite' | 'assertive';
  /** It hears a press. */
  readonly presses?: boolean;
  /** The keyboard can be on it. */
  readonly focuses?: boolean;
  /** None while it is not drawn. */
  readonly box?: AccessBox;
  readonly children: readonly AccessNode[];
}

/**
 * What is on the screen, for a screen reader. Each host has a way of its own to read it: a page
 * has its elements, and the engine tells what it painted.
 */
export interface AccessTree {
  /** Walks everything, so it is asked for only while somebody listens. */
  readonly read: () => AccessNode | null;
  /** The element that has the keyboard. */
  readonly focused: () => string | null;
  readonly focus: (id: string) => void;
  /** Does what a press on it does. Tells whether anything heard it. */
  readonly press: (id: string) => boolean;
  /** One step more or less of a slider. */
  readonly adjust: (id: string, by: 1 | -1) => boolean;
  /** Scrolls so that it can be seen. */
  readonly reveal: (id: string) => void;
  /** Tells where the pointer goes. Left out where nobody can say. */
  readonly pointer?: (moved: (x: number, y: number) => void) => () => void;
}

export interface HostAccess {
  /** A hook that hands out what is on the screen, for a screen reader. */
  useAccess?(): AccessTree;
}
