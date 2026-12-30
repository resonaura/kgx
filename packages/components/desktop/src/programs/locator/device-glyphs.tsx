/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, type ColorValue } from '@kgx/ir';
import { resolveColorToCss } from '@kgx/host';
import { useKgxUi, VectorGraphic } from '@kgx/ui';
import type { DeviceForm, ItemForm } from './types.js';

/** Crisp original vector silhouettes for devices (laptop, phone, L/R earbuds, watch, tablet, desktop). */
export function DeviceSilhouette({
  form,
  size = 18,
  color = colorToken('textPrimary'),
}: {
  readonly form: DeviceForm;
  readonly size?: number;
  readonly color?: ColorValue;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const ink = resolveColorToCss(color, theme, false);

  switch (form) {
    case 'laptop':
      return (
        <VectorGraphic
          viewWidth={24}
          viewHeight={24}
          width={size}
          height={size}
          fill="none"
          rects={[
            {
              x: 4,
              y: 5,
              width: 16,
              height: 11,
              rx: 1.8,
              fill: 'none',
              stroke: ink,
              strokeWidth: 1.7,
            },
          ]}
          paths={[
            { d: 'M2 18.5H22', fill: 'none', stroke: ink, strokeWidth: 2, strokeLinecap: 'round' },
          ]}
        />
      );
    case 'desktop':
      return (
        <VectorGraphic
          viewWidth={24}
          viewHeight={24}
          width={size}
          height={size}
          fill="none"
          rects={[
            {
              x: 3,
              y: 4,
              width: 18,
              height: 12.5,
              rx: 2,
              fill: 'none',
              stroke: ink,
              strokeWidth: 1.7,
            },
          ]}
          paths={[
            {
              d: 'M12 16.5V20M8.5 20H15.5',
              fill: 'none',
              stroke: ink,
              strokeWidth: 1.8,
              strokeLinecap: 'round',
            },
          ]}
        />
      );
    case 'phone':
      return (
        <VectorGraphic
          viewWidth={24}
          viewHeight={24}
          width={size}
          height={size}
          fill="none"
          rects={[
            {
              x: 6.5,
              y: 2.5,
              width: 11,
              height: 19,
              rx: 2.4,
              fill: 'none',
              stroke: ink,
              strokeWidth: 1.7,
            },
          ]}
          paths={[
            {
              d: 'M10 18.2H14',
              fill: 'none',
              stroke: ink,
              strokeWidth: 1.6,
              strokeLinecap: 'round',
            },
          ]}
        />
      );
    case 'tablet':
      return (
        <VectorGraphic
          viewWidth={24}
          viewHeight={24}
          width={size}
          height={size}
          fill="none"
          rects={[
            {
              x: 4.5,
              y: 3,
              width: 15,
              height: 18,
              rx: 2.2,
              fill: 'none',
              stroke: ink,
              strokeWidth: 1.7,
            },
          ]}
          circles={[{ cx: 12, cy: 18.2, r: 0.9, fill: ink }]}
        />
      );
    case 'watch':
      return (
        <VectorGraphic
          viewWidth={24}
          viewHeight={24}
          width={size}
          height={size}
          fill="none"
          rects={[
            {
              x: 6.5,
              y: 6,
              width: 11,
              height: 12,
              rx: 3,
              fill: 'none',
              stroke: ink,
              strokeWidth: 1.7,
            },
          ]}
          paths={[
            {
              d: 'M9 6V3.2C9 2.6 9.5 2.2 10.1 2.2H13.9C14.5 2.2 15 2.6 15 3.2V6M9 18V20.8C9 21.4 9.5 21.8 10.1 21.8H13.9C14.5 21.8 15 21.4 15 20.8V18M18.2 9.5V12.5',
              fill: 'none',
              stroke: ink,
              strokeWidth: 1.6,
              strokeLinecap: 'round',
            },
          ]}
        />
      );
    case 'headphones':
      return (
        <VectorGraphic
          viewWidth={24}
          viewHeight={24}
          width={size}
          height={size}
          fill="none"
          paths={[
            {
              d: 'M4.4 15.5V12A7.6 7.6 0 0 1 19.6 12V15.5',
              fill: 'none',
              stroke: ink,
              strokeWidth: 1.8,
              strokeLinecap: 'round',
            },
          ]}
          rects={[
            { x: 3.4, y: 13.2, width: 4.2, height: 7, rx: 1.9, fill: ink },
            { x: 16.4, y: 13.2, width: 4.2, height: 7, rx: 1.9, fill: ink },
          ]}
        />
      );
    case 'accessory':
      return (
        <VectorGraphic
          viewWidth={24}
          viewHeight={24}
          width={size}
          height={size}
          fill="none"
          rects={[
            {
              x: 6.8,
              y: 3.4,
              width: 10.4,
              height: 17.2,
              rx: 5.2,
              fill: 'none',
              stroke: ink,
              strokeWidth: 1.7,
            },
          ]}
          paths={[
            { d: 'M12 7V10', fill: 'none', stroke: ink, strokeWidth: 1.7, strokeLinecap: 'round' },
          ]}
        />
      );
    case 'earbud-left':
    case 'earbud-right': {
      const left = form === 'earbud-left';
      const headCx = left ? 10.2 : 13.8;
      const stemX = left ? 12.6 : 11.4;
      const label = left ? 'L' : 'R';
      return (
        <VectorGraphic
          viewWidth={24}
          viewHeight={24}
          width={size}
          height={size}
          fill="none"
          circles={[{ cx: headCx, cy: 8.5, r: 4, fill: 'none', stroke: ink, strokeWidth: 1.7 }]}
          paths={[
            {
              d: `M${stemX} 11.8V19.6`,
              fill: 'none',
              stroke: ink,
              strokeWidth: 2,
              strokeLinecap: 'round',
            },
          ]}
          texts={[
            {
              x: left ? 6.5 : 17.5,
              y: 19.5,
              content: label,
              fill: ink,
              size: 7.5,
              weight: 700,
              anchor: 'middle',
            },
          ]}
        />
      );
    }
  }
}

/** Clean original vector silhouettes for tracked items (luggage, backpack, wallet, keys, tag). */
export function ItemSilhouette({
  form,
  size = 18,
  color = colorToken('textPrimary'),
}: {
  readonly form: ItemForm;
  readonly size?: number;
  readonly color?: ColorValue;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const ink = resolveColorToCss(color, theme, false);

  switch (form) {
    case 'luggage':
      return (
        <VectorGraphic
          viewWidth={24}
          viewHeight={24}
          width={size}
          height={size}
          fill="none"
          rects={[
            {
              x: 6,
              y: 7,
              width: 12,
              height: 13,
              rx: 2.5,
              fill: 'none',
              stroke: ink,
              strokeWidth: 1.7,
            },
          ]}
          paths={[
            {
              d: 'M9.5 7V4.2C9.5 3.6 10 3.2 10.6 3.2H13.4C14 3.2 14.5 3.6 14.5 4.2V7M10 10.5V16.5M14 10.5V16.5M8.5 20V21.2M15.5 20V21.2',
              fill: 'none',
              stroke: ink,
              strokeWidth: 1.6,
              strokeLinecap: 'round',
            },
          ]}
        />
      );
    case 'backpack':
      return (
        <VectorGraphic
          viewWidth={24}
          viewHeight={24}
          width={size}
          height={size}
          fill="none"
          paths={[
            {
              d: 'M6 10C6 6.7 8.7 4.5 12 4.5C15.3 4.5 18 6.7 18 10V18.5C18 19.6 17.1 20.5 16 20.5H8C6.9 20.5 6 19.6 6 18.5V10ZM9.5 4.7V3.5C9.5 2.7 10.2 2.2 11 2.2H13C13.8 2.2 14.5 2.7 14.5 3.5V4.7M8.5 13.5H15.5V17.5H8.5Z',
              fill: 'none',
              stroke: ink,
              strokeWidth: 1.6,
              strokeLinecap: 'round',
              strokeLinejoin: 'round',
            },
          ]}
        />
      );
    case 'wallet':
      return (
        <VectorGraphic
          viewWidth={24}
          viewHeight={24}
          width={size}
          height={size}
          fill="none"
          rects={[
            {
              x: 3.5,
              y: 6,
              width: 17,
              height: 12.5,
              rx: 2.5,
              fill: 'none',
              stroke: ink,
              strokeWidth: 1.7,
            },
          ]}
          paths={[
            {
              d: 'M15 10.2H20.5V14.3H15C13.9 14.3 13 13.4 13 12.25C13 11.1 13.9 10.2 15 10.2Z',
              fill: 'none',
              stroke: ink,
              strokeWidth: 1.5,
            },
          ]}
          circles={[{ cx: 15.6, cy: 12.25, r: 0.9, fill: ink }]}
        />
      );
    case 'keys':
      return (
        <VectorGraphic
          viewWidth={24}
          viewHeight={24}
          width={size}
          height={size}
          fill="none"
          circles={[{ cx: 8.2, cy: 12, r: 3.8, fill: 'none', stroke: ink, strokeWidth: 1.7 }]}
          paths={[
            {
              d: 'M12 12H20.5M17.2 12V15.2M20 12V14.5',
              fill: 'none',
              stroke: ink,
              strokeWidth: 1.8,
              strokeLinecap: 'round',
            },
          ]}
        />
      );
    case 'tag':
      return (
        <VectorGraphic
          viewWidth={24}
          viewHeight={24}
          width={size}
          height={size}
          fill="none"
          circles={[
            { cx: 12, cy: 12, r: 8.2, fill: 'none', stroke: ink, strokeWidth: 1.7 },
            { cx: 12, cy: 12, r: 3.2, fill: 'none', stroke: ink, strokeWidth: 1.5 },
          ]}
        />
      );
  }
}
