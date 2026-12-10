/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import {
  Card,
  Glass,
  GlassRim,
  HausCard,
  HausGlassSurface,
  HausSurface,
  ProgressiveBlur,
  Row,
  Stack,
  Text,
  Box,
} from '@kgx/ui';
import { GradientMaterial, colorToken, px, pct } from '@kgx/ir';
import type { Category } from './types.js';

const backdrop = new GradientMaterial(
  [
    { offset: 0, color: colorToken('accent') },
    { offset: 1, color: colorToken('surfaceSecondary') },
  ],
  135,
);

function OverBackdrop({ children }: { readonly children: React.ReactNode }) {
  return (
    <Box
      paddingPx={16}
      style={{
        material: backdrop,
        layout: { position: 'relative', overflow: 'hidden' },
        corners: { topLeft: 10, topRight: 10, bottomLeft: 10, bottomRight: 10, shape: 'round' },
      }}
    >
      {children}
    </Box>
  );
}

export const surfaces: Category = {
  id: 'surfaces',
  title: 'Surfaces',
  specimens: [
    {
      name: 'Card',
      contract: 'card',
      render: () => (
        <Row gapPx={8} align="stretch" wrap>
          <Card>Plain card</Card>
          <Card variant="glass">Glass card</Card>
        </Row>
      ),
    },
    {
      name: 'HausCard',
      contract: 'card',
      render: () => (
        <HausCard title="Living room" subtitle="3 devices" badge={{ label: 'On', tone: 'success' }}>
          <Text tone="secondary">Card body</Text>
        </HausCard>
      ),
    },
    {
      name: 'Surface · GlassSurface',
      contract: 'card',
      render: () => (
        <Stack gapPx={8}>
          <HausSurface>Surface</HausSurface>
          <HausGlassSurface>Glass surface</HausGlassSurface>
        </Stack>
      ),
    },
  ],
};

/** Shader-backed materials: liquid glass, the glass rim and progressive blur. */
export const effects: Category = {
  id: 'effects',
  title: 'Effects',
  specimens: [
    {
      name: 'Glass (liquid-glass shader)',
      render: () => (
        <OverBackdrop>
          <Row gapPx={8} wrap>
            <Glass radiusPx={16}>
              <Box paddingPx={12}>
                <Text>Regular</Text>
              </Box>
            </Glass>
            <Glass variant="clear" radiusPx={16} refractionStrength={1}>
              <Box paddingPx={12}>
                <Text>Clear</Text>
              </Box>
            </Glass>
          </Row>
        </OverBackdrop>
      ),
    },
    {
      name: 'GlassRim (glass-rim shader)',
      render: () => (
        <OverBackdrop>
          <Box paddingPx={16} style={{ layout: { position: 'relative' } }}>
            <Text>Rim</Text>
            <GlassRim radiusPx={12} variant="card" />
          </Box>
        </OverBackdrop>
      ),
    },
    {
      name: 'ProgressiveBlur (progressive-blur shader)',
      render: () => (
        <OverBackdrop>
          <Box style={{ layout: { position: 'relative', height: px(96), width: pct(100) } }}>
            <Stack gapPx={2}>
              {Array.from({ length: 6 }, (_, i) => (
                <Text key={i}>{`Line ${i + 1}`}</Text>
              ))}
            </Stack>
            <ProgressiveBlur maxRadius={12} edge="bottom" style={{ layout: { height: px(48) } }} />
          </Box>
        </OverBackdrop>
      ),
    },
  ],
};
