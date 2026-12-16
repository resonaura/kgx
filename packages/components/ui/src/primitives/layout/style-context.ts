/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import type { IconSource, SemanticIconName } from '../icons/types.js';

export type FormStyle = 'automatic' | 'grouped' | 'columns';

export const FormStyleContext = React.createContext<FormStyle>('automatic');

export function useFormStyle(): FormStyle {
  return React.useContext(FormStyleContext);
}

const SYSTEM_ICON_ALIASES: Readonly<Record<string, SemanticIconName>> = {
  checkmark: 'check',
  'checkmark.circle': 'success',
  'checkmark.circle.fill': 'success',
  minus: 'minus',
  plus: 'plus',
  xmark: 'close',
  'xmark.circle': 'danger',
  'chevron.down': 'chevron-down',
  'chevron.up': 'chevron-up',
  'chevron.left': 'chevron-left',
  'chevron.right': 'chevron-right',
  'chevron.up.chevron.down': 'chevrons-up-down',
  'arrow.up': 'arrow-up',
  'arrow.down': 'arrow-down',
  magnifyingglass: 'search',
  'info.circle': 'info',
  'exclamationmark.triangle': 'warning',
  'exclamationmark.circle': 'danger',
  star: 'star',
  'star.fill': 'star',
  'square.and.arrow.up': 'share',
  'arrow.up.doc': 'upload',
  doc: 'file',
  'doc.text': 'file',
  folder: 'folder',
  'line.3.horizontal': 'menu',
  'arrow.up.right.square': 'external-link',
  'sidebar.left': 'panel-left',
  mic: 'mic',
  'speaker.wave.2': 'volume-2',
  play: 'play',
  'play.fill': 'play',
  pause: 'pause',
  'pause.fill': 'pause',
  stop: 'stop',
  'stop.fill': 'stop',
  'doc.on.doc': 'copy',
  trash: 'trash',
  sparkles: 'sparkles',
  cpu: 'bot',
  person: 'user',
  wrench: 'wrench',
  calendar: 'calendar',
  clock: 'clock',
  'sun.max': 'sun',
  moon: 'moon',
  ellipsis: 'more-horizontal',
  'chart.line.uptrend.xyaxis': 'trending-up',
  eye: 'eye',
  'eye.slash': 'eye-off',
  'line.3.horizontal.decrease.circle': 'filter',
  'arrow.clockwise': 'refresh',
  paperplane: 'send',
  'paperplane.fill': 'send',
  gear: 'settings',
  gearshape: 'settings',
  'gearshape.fill': 'settings',
  'gearshape.2.fill': 'settings',
  'wand.and.stars': 'sparkles',
  'slider.horizontal.3': 'filter',
  'person.crop.circle': 'user',
  'doc.badge.plus': 'file',
  'trash.fill': 'trash',
  'exclamationmark.triangle.fill': 'warning',
  'clock.fill': 'clock',
  tray: 'folder',
  'tray.fill': 'folder',
  link: 'link',
};

/** Maps common platform symbol identifiers cleanly onto active semantic `IconProvider` keys. */
export function normalizeSystemIcon(source: IconSource): IconSource {
  if (typeof source !== 'string') return source;
  return SYSTEM_ICON_ALIASES[source] ?? source;
}
