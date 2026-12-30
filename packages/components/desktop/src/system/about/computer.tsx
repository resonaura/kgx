/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  GradientMaterial,
  insets,
  parseColorInput,
  px,
  SolidMaterial,
} from '@kgx/ir';
import { hue } from '@kgx/icons';
import { Box } from '@kgx/ui';
import type { ComputerKind } from '../../core/ports.js';

/** What a computer is made of has its colour in light and in dark windows. */
const painted = (color: string) => parseColorInput(color, colorToken('textMuted'));
const WIDE = 176;
const HIGH = 118;
const METAL = new GradientMaterial(
  [
    { color: painted(hue('graphite', 0.72)), offset: 0 },
    { color: painted(hue('graphite', 0.3)), offset: 1 },
  ],
  180,
);
const PICTURE = new GradientMaterial(
  [
    { color: colorToken('hueAmber'), offset: 0 },
    { color: colorToken('hueOrange'), offset: 0.38 },
    { color: colorToken('hueRose'), offset: 0.72 },
    { color: colorToken('hueViolet'), offset: 1 },
  ],
  140,
);
const BLACK = new SolidMaterial(painted(hue('graphite', -0.86)));

/** A part of the picture, from its middle and its top. */
function Part({
  width,
  height,
  top,
  aside = 0,
  round,
  material,
}: {
  readonly width: number;
  readonly height: number;
  readonly top: number;
  /** So far from the middle. */
  readonly aside?: number;
  readonly round: number | readonly [top: number, bottom: number];
  readonly material: SolidMaterial | GradientMaterial;
}): React.ReactElement {
  const [above, below] = typeof round === 'number' ? [round, round] : round;
  return (
    <Box
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px((WIDE - width) / 2 + aside), top: px(top) },
          width: px(width),
          height: px(height),
        },
        corners:
          above === below
            ? corners(above, 'superellipse', 1.4)
            : {
                topLeft: above,
                topRight: above,
                bottomLeft: below,
                bottomRight: below,
                shape: 'superellipse',
                exponent: 1.4,
              },
        material,
      }}
    />
  );
}

const Laptop = (
  <>
    <Part width={136} height={91} top={10} round={[9, 2]} material={METAL} />
    <Part width={133} height={89} top={11.5} round={[8, 1]} material={BLACK} />
    <Part width={125} height={80} top={15.5} round={[4, 1]} material={PICTURE} />
    <Part width={170} height={6} top={100.5} round={[1.5, 5]} material={METAL} />
    <Part width={26} height={2.5} top={100.5} round={[0, 2.5]} material={BLACK} />
  </>
);
const OneScreen = (
  <>
    <Part width={40} height={26} top={84} round={0} material={METAL} />
    <Part width={58} height={4} top={109} round={[2, 1]} material={METAL} />
    <Part width={150} height={94} top={4} round={8} material={METAL} />
    <Part width={147} height={91} top={5.5} round={7} material={BLACK} />
    <Part width={139} height={78} top={9.5} round={3} material={PICTURE} />
  </>
);
const Tower = (
  <>
    <Part width={20} height={18} top={90} aside={-26} round={0} material={METAL} />
    <Part width={44} height={4} top={107} aside={-26} round={[2, 1]} material={METAL} />
    <Part width={118} height={74} top={20} aside={-26} round={7} material={BLACK} />
    <Part width={111} height={67} top={23.5} aside={-26} round={4} material={PICTURE} />
    <Part width={42} height={103} top={8} aside={64} round={8} material={METAL} />
    <Part width={5} height={5} top={18} aside={64} round={2.5} material={BLACK} />
    <Part width={26} height={2} top={92} aside={64} round={1} material={BLACK} />
    <Part width={26} height={2} top={97} aside={64} round={1} material={BLACK} />
  </>
);
const Small = (
  <>
    <Part width={104} height={52} top={36} round={14} material={METAL} />
    <Part width={104} height={1} top={76} round={0} material={BLACK} />
    <Part width={4} height={4} top={80} aside={38} round={2} material={PICTURE} />
    <Part width={76} height={4} top={88} round={[0, 2]} material={BLACK} />
  </>
);
const DRAWN: Readonly<Record<ComputerKind, React.ReactElement>> = {
  laptop: Laptop,
  'all-in-one': OneScreen,
  tower: Tower,
  mini: Small,
};

/** Our own drawing of a computer of this kind. */
export const ComputerPicture = ({ kind }: { readonly kind: ComputerKind }): React.ReactElement => (
  <Box
    ariaHidden
    dataKind={`computer-${kind}`}
    style={{
      layout: {
        position: 'relative',
        width: px(WIDE),
        height: px(HIGH),
        flexShrink: 0,
        margin: insets(0),
      },
    }}
  >
    {DRAWN[kind]}
  </Box>
);
