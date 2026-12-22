/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, TV_SAFE_PART } from '@kgx/ir';
import { useAdaptive } from '../../adaptive/context.js';
import { useKgxUi } from '../context.js';
import { Box } from '../elements.js';
import { GlassRim } from '../glass-rim.js';
import { useViewingUnit } from './item.js';
import { RemoteScope } from './scope.js';
import { RemoteText } from './text.js';

export interface RemotePanelProps {
  readonly id?: string;
  readonly title: string;
  readonly detail?: string;
  /** Back on the remote, or Escape. */
  readonly onClose: () => void;
  readonly children: React.ReactNode;
}

/**
 * Controls that open beside the page, which stays in sight. The remote stays inside until Back
 * closes it, and then the focus is where it was.
 */
export function RemotePanel({
  id,
  title,
  detail,
  onClose,
  children,
}: RemotePanelProps): React.ReactElement {
  const { host, viewport } = useKgxUi();
  const unit = useViewingUnit();
  const height = useAdaptive((environment) => environment.window.height);
  const close = React.useRef(onClose);
  close.current = onClose;
  React.useEffect(() => host.subscribeEscape?.(() => close.current()), [host]);
  const margin = Math.round(height * TV_SAFE_PART * 0.6);
  const radius = 22;
  return (
    <Box
      style={{
        layout: {
          position: 'absolute',
          inset: insets(0),
          zIndex: 20,
          display: 'flex',
          direction: 'row',
          justifyContent: 'end',
          padding: insets(margin),
        },
        material: new SolidMaterial(colorToken('backdrop')),
      }}
      motion={
        viewport.reducedMotion
          ? undefined
          : { initial: { opacity: 0 }, animate: { opacity: 1 }, durationMs: 160 }
      }
    >
      <RemoteScope
        id={id}
        modal
        ariaLabel={title}
        style={{
          layout: {
            position: 'relative',
            display: 'flex',
            direction: 'column',
            width: px(330 * unit),
            height: pct(100),
          },
          corners: corners(radius * unit),
          material: new SolidMaterial(colorToken('surface')),
        }}
      >
        <Box style={{ layout: { padding: insets(20 * unit, 22 * unit, 8 * unit, 22 * unit) } }}>
          <RemoteText size={20} weight={700} heading>
            {title}
          </RemoteText>
          {detail && (
            <RemoteText size={13} color={colorToken('textSecondary')}>
              {detail}
            </RemoteText>
          )}
        </Box>
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'column',
              gap: px(18 * unit),
              flexGrow: 1,
              minHeight: px(0),
              overflowY: 'auto',
              scrollbarVisibility: 'hidden',
              padding: insets(10 * unit, 22 * unit, 22 * unit, 22 * unit),
            },
          }}
        >
          {children}
        </Box>
        <GlassRim preset="panel" radiusPx={radius * unit} opacity={0.6} />
      </RemoteScope>
    </Box>
  );
}
