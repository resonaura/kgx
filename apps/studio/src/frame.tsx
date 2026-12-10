/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 *
 * The preview frame for the WASM engine. The engine owns its own React root and canvas, so the
 * preview tree is handed over as an element and rendered there with the KGX content host.
 */

import { useEffect, useState, type ReactNode } from 'react';
import { Box, HausUiProvider, Text, type DesignSource } from '@kazumigx/ui';
import type { ViewportMetrics } from '@kazumigx/ir';
import { KGX_CONTENT_HOST } from '@kazumigx/renderer-native';
import { startWasm, type WasmPreview } from './wasm.js';
import * as chrome from './chrome.js';

const FRAME_ID = 'kgx-studio-wasm-frame';

export interface WasmFrameProps {
  readonly active: boolean;
  readonly design: DesignSource;
  readonly mode: 'light' | 'dark';
  readonly reducedTransparency: boolean;
  readonly viewport: Partial<ViewportMetrics>;
  readonly children: ReactNode;
}

export function WasmFrame({ active, children, ...provider }: WasmFrameProps) {
  const [engine, setEngine] = useState<WasmPreview>();
  const [failure, setFailure] = useState<string>();

  useEffect(() => {
    if (!active || engine) return;
    const frame = document.getElementById(FRAME_ID);
    if (!frame) return;
    let live = true;
    startWasm(frame).then(
      (started) => live && setEngine(started),
      (error: unknown) =>
        live && setFailure(error instanceof Error ? error.message : String(error)),
    );
    return () => {
      live = false;
    };
  }, [active, engine]);

  useEffect(() => {
    engine?.render(
      <HausUiProvider contentHost={KGX_CONTENT_HOST} {...provider}>
        {children}
      </HausUiProvider>,
    );
  });

  return (
    <Box id={FRAME_ID} hidden={!active} style={chrome.frame}>
      {active && !engine ? (
        <Box paddingPx={16}>
          <Text tone={failure ? 'critical' : 'secondary'}>
            {failure ?? 'Loading the KazumiGX engine…'}
          </Text>
        </Box>
      ) : null}
    </Box>
  );
}
