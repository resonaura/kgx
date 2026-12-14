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

export interface Support {
  readonly supported: boolean;
  readonly reason?: string;
}

export interface FileService {
  open(): Promise<Uint8Array | null>;
}

export interface StoreService {
  readonly support: Support;
  /** Reads a value. */
  get(key: string): Promise<string | null>;
  size(): number;
  /** A call, though its name starts with "on". */
  onBattery(): Promise<boolean>;
  onChange(listener: (key: string) => void): () => void;
  onBeforeClose(listener: () => void | Promise<void>): () => void;
  transform(fn: (value: string) => string): Promise<void>;
  readonly files?: FileService;
}

export interface PlatformInfo {
  readonly os: 'linux' | 'macos';
  readonly version?: string;
}

export interface FixtureHost {
  readonly platform: PlatformInfo;
  readonly store: StoreService;
}

export { Card as KgxCard };
export const helper = 3;
export function Format(value: number): string {
  return value.toFixed(2);
}

export type VariantProps =
  | { readonly kind: 'engine'; readonly title: string; readonly engine: Engine }
  | {
      readonly kind: 'line';
      readonly title: string;
      readonly series: readonly Point[];
      readonly onSelect?: (point: Point) => void;
    }
  | {
      readonly kind: 'donut';
      readonly title: string;
      readonly circular: { readonly items: readonly { readonly value: number }[] };
    };

export function VariantView(_props: VariantProps): React.ReactElement {
  return <section>{_props.title}</section>;
}

export function CallbackView(
  props:
    | { readonly kind: 'text'; readonly onChange: (value: string) => void }
    | { readonly kind: 'number'; readonly onChange: (value: number) => void },
): React.ReactElement {
  return <span>{props.kind}</span>;
}
