/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useMemo, useState, type ReactNode } from 'react';
import {
  colorToken,
  corners,
  GradientMaterial,
  insets,
  oklch,
  pct,
  px,
  type AdaptiveExtent,
} from '@kgx/ir';
import {
  AdaptiveContainer,
  AdaptiveRow,
  AdaptiveScope,
  Box,
  Grid,
  Heading,
  KgxIcon,
  KgxSegmentedControl,
  NavigationList,
  Stack,
  TabShell,
  Text,
  useColumns,
  type AdaptiveFacts,
} from '@kgx/ui';
import type { Specimen } from './types.js';

type Place = 'home' | 'rooms' | 'scenes' | 'more';
const places = [
  { value: 'home', label: 'Home', icon: <KgxIcon name="house" size={21} /> },
  { value: 'rooms', label: 'Rooms', icon: <KgxIcon name="layout-grid" size={21} /> },
  { value: 'scenes', label: 'Scenes', icon: <KgxIcon name="sparkles" size={21} /> },
  { value: 'more', label: 'More', icon: <KgxIcon name="menu" size={21} /> },
] as const;
const PHONE: AdaptiveExtent = { width: 390, height: 640 };
const hues = [28, 62, 145, 205, 262, 320, 12, 96, 230, 290];

/** A window of its own size, so what is inside adapts to it and not to Studio. */
function Device({ extent, children }: { extent: AdaptiveExtent; children: ReactNode }) {
  const facts = useMemo<AdaptiveFacts>(() => ({ window: extent, device: 'phone' }), [extent]);
  return (
    <Box
      style={{
        layout: {
          position: 'relative',
          width: px(extent.width),
          height: px(extent.height),
          overflow: 'hidden',
          flexShrink: 0,
        },
        corners: corners(42, 'superellipse', 1.4),
        border: { width: 1, style: 'solid', color: colorToken('border') },
      }}
    >
      <AdaptiveScope facts={facts}>
        <AdaptiveContainer extent={extent}>{children}</AdaptiveContainer>
      </AdaptiveScope>
    </Box>
  );
}

function Tiles() {
  const columns = useColumns({ min: 150, gap: 11 });
  return (
    <Grid columns={columns} gapPx={11}>
      {hues.map((hue) => (
        <Box
          key={hue}
          style={{
            layout: { height: px(132) },
            corners: corners(24, 'superellipse', 1.4),
            material: new GradientMaterial(
              [
                { offset: 0, color: oklch(0.72, 0.15, hue) },
                { offset: 1, color: oklch(0.42, 0.13, hue + 30) },
              ],
              155,
              'linear',
            ),
          }}
        />
      ))}
    </Grid>
  );
}

function PhoneApp() {
  const [place, setPlace] = useState<Place>('home');
  const title = places.find((item) => item.value === place)?.label ?? '';
  return (
    <Device extent={PHONE}>
      <TabShell<Place>
        aria-label="Example app"
        items={places}
        value={place}
        onValueChange={setPlace}
      >
        <TabShell.Page style={{ layout: { width: pct(100), height: pct(100) } }}>
          <Stack gapPx={16} style={{ layout: { padding: insets(28, 16, 0, 16) } }}>
            <Heading level={2} size={28}>
              {title}
            </Heading>
            {place === 'more' ? (
              <NavigationList<Place>
                sections={[{ title: 'PLACES', items: places }]}
                onSelect={setPlace}
              />
            ) : (
              <>
                <AdaptiveRow justify="between">
                  <Text size={13}>Show</Text>
                  <KgxSegmentedControl
                    aria-label="Show"
                    value="all"
                    options={['All', 'Lights', 'Climate', 'Security', 'Media'].map((label) => ({
                      value: label.toLowerCase(),
                      label,
                    }))}
                    onChange={() => undefined}
                  />
                </AdaptiveRow>
                <Tiles />
              </>
            )}
          </Stack>
        </TabShell.Page>
      </TabShell>
    </Device>
  );
}

export const mobileSpecimens: readonly Specimen[] = [
  { name: 'TabShell', contract: 'tabs', wide: true, render: () => <PhoneApp /> },
];
