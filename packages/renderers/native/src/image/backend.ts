/* SPDX-License-Identifier: Apache-2.0. */
import type { HostPixelSample } from '@kgx/host';

export type ImageSampler = (source: string) => Promise<HostPixelSample>;
let installed: ImageSampler | undefined;

/** Supply decoding from the host before rendering images with visual sampling. */
export function installImageSampler(sampler: ImageSampler): void {
  if (installed && installed !== sampler)
    throw new Error('An image sampler is already installed in this realm');
  installed = sampler;
}

export function sampleImage(source: string): Promise<HostPixelSample> {
  if (!installed)
    return Promise.reject(new Error('Install an image sampler before sampling images'));
  return installed(source);
}
