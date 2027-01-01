/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import { volumeSvg, type VolumeDesign } from '@kgx/shell';
import { Image } from '@kgx/ui';
import { px } from '@kgx/ir';

const pictures = new Map<VolumeDesign, string>();
export function VolumeIcon({
  design,
  size,
}: {
  readonly design: VolumeDesign;
  readonly size: number;
}) {
  let url = pictures.get(design);
  if (!url) {
    url = 'data:image/svg+xml,' + encodeURIComponent(volumeSvg(design));
    pictures.set(design, url);
  }
  return (
    <Image
      src={url}
      alt=""
      ariaHidden
      objectFit="contain"
      style={{
        layout: { width: px(size), height: px(size), flexShrink: 0 },
        pointerEvents: 'none',
      }}
    />
  );
}
