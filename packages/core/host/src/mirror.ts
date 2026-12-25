/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type * as React from 'react';
import type { UiStyleSpec } from '@kgx/ir';
import type { RenderContext } from './contract.js';

/** A box that can be seen a second time. */
export interface HostMirrorSource {
  /** Mirrors find the box by this name, which one box of a window has at a time. */
  readonly mirrorName?: string;
}

/** Another box once more, stretched over this one, with every new frame that it shows. */
export interface HostMirrorProps {
  /** The `mirrorName` of the other box. Nothing is shown while there is none. */
  readonly source: string;
  readonly style?: UiStyleSpec;
}

export interface HostMirrors {
  /** Only pixels: nothing in a mirror takes the pointer, the keyboard or a screen reader. */
  renderMirror?(props: HostMirrorProps, context: RenderContext): React.ReactElement;
}
