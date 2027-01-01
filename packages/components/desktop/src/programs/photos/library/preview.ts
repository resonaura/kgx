/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ImmichClient, UnifiedPhoto } from '../../sync/index.js';
import { bytesToDataUrl } from '../../media/types.js';

// Optional rendition. Keep the thumbnail until the full image arrives on a miss.
export async function preview(
  photo: UnifiedPhoto,
  signal: AbortSignal,
  immichClient: ImmichClient | null,
  fetchFn: typeof fetch | undefined,
): Promise<string | undefined> {
  const remote = photo.refs.find((ref) => ref.source === 'immich');
  try {
    if (remote && immichClient) {
      const result = await immichClient.fetchAssetBytes(remote.sourceId, 'preview');
      return signal.aborted ? undefined : bytesToDataUrl(result.bytes, result.mime);
    }
    const url = photo.refs.find((ref) => ref.source === 'icloud')?.previewUrl;
    if (!url?.startsWith('https://')) return;
    const response = await (fetchFn ?? fetch)(url, { signal });
    if (response.ok)
      return bytesToDataUrl(new Uint8Array(await response.arrayBuffer()), 'image/jpeg');
  } catch {
    return undefined;
  }
}
