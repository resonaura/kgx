/* SPDX-License-Identifier: Apache-2.0. */
// Every case `kgx catalogue` distinguishes, in one small package.
import type * as React from 'react';

export type Size = 'sm' | 'md' | 'lg';

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Tree {
  readonly label: string;
  readonly children?: readonly Tree[];
}

export class Engine {
  run(): void {}
}

export interface CardHandle {
  /** Moves focus into the card. */
  focus(): void;
  scrollTo(offset: number): Promise<boolean>;
}

export interface CardProps {
  /** The heading. */
  readonly title: string;
  readonly size?: Size;
  readonly tint?: string | Point;
  readonly points?: readonly Point[];
  readonly tree?: Tree;
  readonly data?: Uint8Array;
  readonly tags?: Readonly<Record<string, number>>;
  readonly items?: readonly {
    readonly label: React.ReactNode;
    readonly onSelect?: (id: string) => void;
  }[];
  readonly icon?: React.ReactNode;
  readonly children?: React.ReactNode;
  readonly onPress?: () => void;
  readonly onMove?: (event: React.PointerEvent, point: Point) => void;
  readonly renderRow?: (index: number) => React.ReactNode;
  readonly engine?: Engine;
  readonly anchorRef?: React.RefObject<HTMLElement | null>;
  readonly ref?: React.Ref<CardHandle>;
}

/** A card. */
export function Card({ title, size = 'md', tint = 'blue', points = [] }: CardProps) {
  return (
    <section data-size={size} data-tint={typeof tint === 'string' ? tint : 'point'}>
      {title} {points.length}
    </section>
  );
}

export interface EngineViewProps {
  readonly engine: Engine;
}

export function EngineView({ engine }: EngineViewProps) {
  return <div>{String(engine)}</div>;
}

export { Card as KgxCard };
export const helper = 3;
export function Format(value: number): string {
  return value.toFixed(2);
}
