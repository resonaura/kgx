/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, px, SolidMaterial } from '@kgx/ir';
import { Box, Button, KgxIcon, Pressable, ProgressCircle, Row, Text } from '@kgx/ui';
import type { InstallProgressEvent, StoreApp } from './types.js';

export interface ActionPillProps {
  readonly app: Pick<StoreApp, 'id' | 'name' | 'installed' | 'updateAvailable'>;
  readonly progress?: InstallProgressEvent;
  readonly onGet: () => void;
  readonly onOpen: () => void;
  readonly onUpdate: () => void;
  readonly onCancel?: () => void;
  readonly size?: 'sm' | 'md';
}

/**
 * macOS App Store pill button (`Get` / `Open` / `Update`) using `@kgx/ui`'s `ProgressCircle`
 * with a centered stop-square cancel trigger during downloads and installations.
 */
export function ActionPill({
  app,
  progress,
  onGet,
  onOpen,
  onUpdate,
  onCancel,
  size = 'sm',
}: ActionPillProps): React.ReactElement {
  if (progress && !progress.done) {
    const pct = Math.max(4, Math.min(100, Math.round(progress.progress * 100)));
    return (
      <Row align="center" gapPx={6}>
        <Pressable
          ariaLabel={`Cancel ${app.name} (${pct}%)`}
          onActivate={() => onCancel?.()}
          style={{
            layout: {
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            },
          }}
        >
          <ProgressCircle value={pct} size={size} aria-label={`${app.name} ${pct}%`} />
          <Box
            style={{
              layout: {
                position: 'absolute',
                width: px(7),
                height: px(7),
              },
              corners: corners(2),
              material: new SolidMaterial(colorToken('accent')),
              pointerEvents: 'none',
            }}
          />
        </Pressable>
        <Text size={11} weight={600} tone="secondary">
          {pct}%
        </Text>
      </Row>
    );
  }

  if (app.installed && app.updateAvailable) {
    return (
      <Button size={size} variant="primary" onClick={onUpdate}>
        Update
      </Button>
    );
  }

  if (app.installed) {
    return (
      <Button size={size} variant="secondary" onClick={onOpen}>
        Open
      </Button>
    );
  }

  return (
    <Button
      size={size}
      variant="primary"
      icon={size === 'md' ? <KgxIcon name="download" size={14} /> : undefined}
      onClick={onGet}
    >
      Get
    </Button>
  );
}
