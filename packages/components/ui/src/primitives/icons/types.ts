/* SPDX-License-Identifier: Apache-2.0. */
import type { LucideIcon } from 'lucide-react';
import type { HostVectorCircle, HostVectorLine, HostVectorPath, HostVectorRect } from '@kgx/host';

export type SemanticIconName =
  | 'check'
  | 'minus'
  | 'plus'
  | 'close'
  | 'chevron-down'
  | 'chevron-up'
  | 'chevron-left'
  | 'chevron-right'
  | 'chevrons-up-down'
  | 'arrow-up'
  | 'arrow-down'
  | 'search'
  | 'info'
  | 'success'
  | 'warning'
  | 'danger'
  | 'star'
  | 'upload'
  | 'file'
  | 'folder'
  | 'menu'
  | 'external-link'
  | 'panel-left'
  | 'mic'
  | 'volume-2'
  | 'play'
  | 'pause'
  | 'stop'
  | 'copy'
  | 'trash'
  | 'sparkles'
  | 'bot'
  | 'user'
  | 'wrench'
  | 'calendar'
  | 'clock'
  | 'sun'
  | 'moon'
  | 'more-horizontal'
  | 'trending-up'
  | 'trending-down'
  | 'eye'
  | 'eye-off'
  | 'filter'
  | 'refresh'
  | 'send'
  | 'settings'
  | 'share'
  | 'link';

export type BuiltinIconPackId =
  | 'lucide'
  | 'material-symbols'
  | 'fluent'
  | 'heroicons'
  | 'heroicons-outline'
  | 'tabler'
  | 'phosphor'
  | 'untitledui'
  | 'atlas'
  | 'doodle'
  | 'feather'
  | 'radix'
  | 'remix'
  | 'ionicons'
  | 'iconoir'
  | 'mingcute'
  | 'solar'
  | 'mynaui'
  | 'majesticons'
  | 'unicons'
  | 'css-gg'
  | 'flowbite'
  | 'eva'
  | 'humbleicons';

export type IconPackId = BuiltinIconPackId | (string & {});

export interface IconifyIconData {
  readonly body: string;
  readonly width?: number;
  readonly height?: number;
  readonly left?: number;
  readonly top?: number;
}

export type ResolvedIcon = LucideIcon | IconifyIconData;

export type IconSource = SemanticIconName | (string & {}) | LucideIcon | IconifyIconData;

export interface IconProvider {
  readonly id: IconPackId;
  readonly label: string;
  readonly license?: string;
  readonly resolve: (name: string) => ResolvedIcon | undefined;
}

export interface IconPackMeta {
  readonly id: BuiltinIconPackId;
  readonly label: string;
  readonly license: string;
}

export interface ExtractedIconGeometry {
  readonly viewX: number;
  readonly viewY: number;
  readonly viewWidth: number;
  readonly viewHeight: number;
  readonly filled: boolean;
  readonly stroked: boolean;
  readonly defaultStrokeWidth?: number;
  readonly paths: readonly HostVectorPath[];
  readonly circles: readonly HostVectorCircle[];
  readonly lines: readonly HostVectorLine[];
  readonly rects: readonly HostVectorRect[];
}
