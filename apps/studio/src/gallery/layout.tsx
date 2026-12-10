/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import {
  Box,
  Divider,
  Grid,
  HausSplitPane,
  Row,
  ScrollArea,
  Stack,
  Text,
  Toolbar,
  ToolbarGroup,
  ToolbarTitle,
} from '@kgx/ui';
import { SolidMaterial, colorToken, insets, px, type UiStyleSpec } from '@kgx/ir';
import type { Category } from './types.js';

const tile: UiStyleSpec = {
  layout: { padding: insets(8, 12) },
  material: new SolidMaterial(colorToken('surfaceSecondary')),
  corners: { topLeft: 6, topRight: 6, bottomLeft: 6, bottomRight: 6, shape: 'round' },
};

function Tile({ label }: { readonly label: string }) {
  return (
    <Box style={tile}>
      <Text size={12}>{label}</Text>
    </Box>
  );
}

const noop = () => undefined;

export const layout: Category = {
  id: 'layout',
  title: 'Layout',
  specimens: [
    { name: 'Box', render: () => <Tile label="Box" /> },
    {
      name: 'Stack',
      render: () => (
        <Stack gapPx={6}>
          <Tile label="One" />
          <Tile label="Two" />
          <Tile label="Three" />
        </Stack>
      ),
    },
    {
      name: 'Row',
      render: () => (
        <Row gapPx={6} wrap>
          <Tile label="One" />
          <Tile label="Two" />
          <Tile label="Three" />
        </Row>
      ),
    },
    {
      name: 'Grid',
      render: () => (
        <Grid gapPx={6} style={{ layout: { gridColumns: 3 } }}>
          {['1', '2', '3', '4', '5', '6'].map((label) => (
            <Tile key={label} label={label} />
          ))}
        </Grid>
      ),
    },
    {
      name: 'Divider',
      render: () => (
        <Stack gapPx={8}>
          <Text size={12}>Above</Text>
          <Divider />
          <Text size={12}>Below</Text>
        </Stack>
      ),
    },
    {
      name: 'ScrollArea',
      render: () => (
        <ScrollArea style={{ layout: { height: px(96) } }}>
          <Stack gapPx={4}>
            {Array.from({ length: 12 }, (_, i) => (
              <Text key={i} size={12}>{`Row ${i + 1}`}</Text>
            ))}
          </Stack>
        </ScrollArea>
      ),
    },
    {
      name: 'SplitPane',
      wide: true,
      render: () => (
        <HausSplitPane>
          <Tile label="Primary" />
          <Tile label="Secondary" />
        </HausSplitPane>
      ),
    },
    {
      name: 'Toolbar',
      contract: 'toolbar',
      wide: true,
      render: () => (
        <Toolbar
          aria-label="Document"
          items={[
            [
              { label: 'New', onSelect: noop },
              { label: 'Open', onSelect: noop },
            ],
            'spacer',
            [{ label: 'Share', onSelect: noop }],
          ]}
        />
      ),
    },
    {
      name: 'ToolbarTitle · ToolbarGroup',
      contract: 'toolbar',
      render: () => (
        <Row gapPx={12}>
          <ToolbarTitle title="Inbox" subtitle="12 unread" />
          <ToolbarGroup>Group</ToolbarGroup>
        </Row>
      ),
    },
  ],
};
