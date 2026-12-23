/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * The preview frame for the WASM engine. The engine owns its own React root and canvas, so the
 * preview tree is handed over as an element and rendered there with the KGX content host.
 */

import { useEffect, useState, type ReactNode } from 'react';
import {
  Box,
  KgxUiProvider,
  Text,
  type ControlSize,
  type WindowChromeSettings,
  type WindowTint,
  type DesignSource,
  type DesignSelection,
  type IconPackId,
  type IconPackOptions,
  type KgxRouter,
} from '@kgx/ui';
import type { CaretStyleSpec, ViewportMetrics } from '@kgx/ir';
import { startWasm, type WasmPreview } from './wasm.js';
import * as chrome from './chrome.js';

const FRAME_ID = 'kgx-studio-wasm-frame';

export interface WasmFrameProps {
  readonly active: boolean;
  readonly designSelection?: DesignSelection;
  readonly design: DesignSource;
  readonly mode: 'light' | 'dark';
  readonly reducedTransparency: boolean;
  readonly viewport: Partial<ViewportMetrics>;
  readonly iconPack?: IconPackId;
  readonly iconOptions?: IconPackOptions;
  readonly controlSize?: ControlSize;
  readonly windowTint?: WindowTint;
  readonly windowChrome?: WindowChromeSettings;
  readonly caret?: CaretStyleSpec;
  readonly router?: KgxRouter;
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
    if (!engine || !active) return;
    engine.render(
      <KgxUiProvider
        contentHost={engine.host}
        design={provider.design}
        designSelection={provider.designSelection}
        mode={provider.mode}
        reducedTransparency={provider.reducedTransparency}
        viewport={provider.viewport}
        iconPack={provider.iconPack}
        iconOptions={provider.iconOptions}
        controlSize={provider.controlSize}
        windowTint={provider.windowTint}
        windowChrome={provider.windowChrome}
        caret={provider.caret}
        router={provider.router}
      >
        {children}
      </KgxUiProvider>,
    );
  }, [
    engine,
    active,
    children,
    provider.design,
    provider.designSelection,
    provider.mode,
    provider.reducedTransparency,
    provider.viewport,
    provider.iconPack,
    provider.iconOptions,
    provider.controlSize,
    provider.windowTint,
    provider.windowChrome,
    provider.caret,
    provider.router,
  ]);

  const frameStyle = active
    ? chrome.frame
    : { ...chrome.frame, layout: { ...chrome.frame.layout, display: 'none' as const } };

  return (
    <Box id={FRAME_ID} hidden={!active} style={frameStyle}>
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
