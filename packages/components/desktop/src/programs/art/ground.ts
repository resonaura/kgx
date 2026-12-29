/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { hue, type IconPaint, type LayeredIcon } from '@kgx/icons';

/** The plates that icons of the system stand on. */

type Ground = LayeredIcon['ground'];

const NIGHT: IconPaint = [hue('graphite', -0.66), hue('graphite', -0.89)];

export const PAPER: Ground = { light: [hue('paper'), hue('graphite', 0.8)], dark: NIGHT };
export const GRAPHITE: Ground = { light: NIGHT, dark: NIGHT };
export const STEEL: Ground = { light: [hue('graphite', 0.66), hue('graphite', 0.3)], dark: NIGHT };
/** A plate of one colour in the day, and the plate of the night. */
export const plate = (light: IconPaint): Ground => ({ light, dark: NIGHT });
