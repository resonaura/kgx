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
  | 'arrow-left'
  | 'arrow-right'
  | 'search'
  | 'info'
  | 'success'
  | 'warning'
  | 'danger'
  | 'star'
  | 'upload'
  | 'download'
  | 'file'
  | 'folder'
  | 'menu'
  | 'external-link'
  | 'panel-left'
  | 'mic'
  | 'mic-off'
  | 'volume-2'
  | 'volume-x'
  | 'play'
  | 'pause'
  | 'stop'
  | 'copy'
  | 'trash'
  | 'sparkles'
  | 'bot'
  | 'user'
  | 'users'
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
  | 'list-filter'
  | 'refresh'
  | 'send'
  | 'settings'
  | 'share'
  | 'link'
  | 'layout-grid'
  | 'list'
  | 'columns'
  | 'gallery'
  | 'tags'
  | 'image'
  | 'pencil'
  | 'globe'
  | 'paperclip'
  | 'circle'
  | 'loader'
  | 'shield-alert'
  | 'shield-check'
  | 'thumbs-up'
  | 'thumbs-down'
  | 'grip-vertical'
  | 'command'
  | 'app-window'
  | 'film'
  | 'music'
  | 'monitor'
  | 'cloud'
  | 'home'
  | 'laptop'
  | 'hard-drive'
  | 'network'
  | 'book-open'
  | 'calculator'
  | 'chart-column'
  | 'keyboard'
  | 'paintbrush'
  | 'radio'
  | 'terminal'
  | 'archive'
  | 'package'
  | 'compass'
  | 'layers'
  | 'clipboard'
  | 'bell'
  | 'flame'
  | 'mail'
  | 'lock'
  | 'palette'
  | 'wifi'
  | 'wifi-medium'
  | 'wifi-low'
  | 'wifi-off'
  | 'bluetooth'
  | 'volume-1'
  | 'sliders'
  | 'compose'
  | 'checklist'
  | 'table'
  | 'pin'
  | 'unlock'
  | 'folder-plus'
  | 'highlighter';

/** Heroicons has no mark of Bluetooth; it comes from Lucide, as any icon a pack lacks. */
export type HeroiconName = Exclude<SemanticIconName, 'bluetooth'>;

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

export type IconOptionValue = string | number | boolean;

/** Pack-specific customization values (e.g. Material Symbols `style`/`filled`, Phosphor `weight`, stroke width). */
export type IconPackOptions = Readonly<Record<string, IconOptionValue | undefined>>;

export interface IconOptionChoice {
  readonly value: string;
  readonly label: string;
}

export interface IconOptionWhen {
  readonly key: string;
  readonly equals: IconOptionValue;
}

export type IconOptionDescriptor =
  | {
      readonly kind: 'select';
      readonly key: string;
      readonly label: string;
      readonly defaultValue: string;
      readonly options: readonly IconOptionChoice[];
      readonly when?: IconOptionWhen;
    }
  | {
      readonly kind: 'boolean';
      readonly key: string;
      readonly label: string;
      readonly defaultValue: boolean;
      readonly when?: IconOptionWhen;
    }
  | {
      readonly kind: 'number';
      readonly key: string;
      readonly label: string;
      readonly defaultValue: number;
      readonly min: number;
      readonly max: number;
      readonly step: number;
      readonly unit?: string;
      readonly when?: IconOptionWhen;
    };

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
  /** Pack-specific customization controls exposed to settings panels and Studio. */
  readonly options?: readonly IconOptionDescriptor[];
  /** Native stroke width of this pack's 24px stroked icons, used as baseline for strokeWidth scaling. */
  readonly defaultStrokeWidth?: number;
  readonly resolve: (name: string, options?: IconPackOptions) => ResolvedIcon | undefined;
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
