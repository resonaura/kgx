/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { HostBoxProps, HostPressableProps } from '@kgx/host';

type Told = Pick<
  HostPressableProps & HostBoxProps,
  | 'ariaBusy'
  | 'ariaChecked'
  | 'ariaCurrent'
  | 'ariaExpanded'
  | 'ariaHasPopup'
  | 'ariaHidden'
  | 'ariaInvalid'
  | 'ariaLive'
  | 'ariaModal'
  | 'ariaPressed'
  | 'ariaRequired'
  | 'ariaSelected'
  | 'ariaValueMax'
  | 'ariaValueMin'
  | 'ariaValueNow'
>;

const NAMES: readonly (readonly [keyof Told, `aria-${string}`])[] = [
  ['ariaBusy', 'aria-busy'],
  ['ariaChecked', 'aria-checked'],
  ['ariaCurrent', 'aria-current'],
  ['ariaExpanded', 'aria-expanded'],
  ['ariaHasPopup', 'aria-haspopup'],
  ['ariaHidden', 'aria-hidden'],
  ['ariaInvalid', 'aria-invalid'],
  ['ariaLive', 'aria-live'],
  ['ariaModal', 'aria-modal'],
  ['ariaPressed', 'aria-pressed'],
  ['ariaRequired', 'aria-required'],
  ['ariaSelected', 'aria-selected'],
  ['ariaValueMax', 'aria-valuemax'],
  ['ariaValueMin', 'aria-valuemin'],
  ['ariaValueNow', 'aria-valuenow'],
];

export type AriaProps = Readonly<Record<`aria-${string}`, string | number | boolean>>;
const NONE: AriaProps = {};

/** Only what is told: most elements say nothing, and each prop is one more to compare. */
export function ariaOf(props: Partial<Told>): AriaProps {
  let told: Record<`aria-${string}`, string | number | boolean> | undefined;
  for (const [name, attribute] of NAMES) {
    const value = props[name];
    if (value === undefined) continue;
    told ??= {};
    told[attribute] = value;
  }
  return told ?? NONE;
}
