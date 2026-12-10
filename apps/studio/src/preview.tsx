/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 *
 * The previewed scene. Built only from @kazumigx/ui primitives, so the DOM renderer and the
 * KazumiGX engine (WASM) draw the same tree.
 */

import { useState } from 'react';
import {
  Box,
  Button,
  Card,
  Checkbox,
  Heading,
  Input,
  Modal,
  Row,
  Stack,
  Switch,
  Text,
} from '@kazumigx/ui';
import { SolidMaterial, colorToken, insets, pct, type UiStyleSpec } from '@kazumigx/ir';

export type Variant = 'plain' | 'glass' | 'filled';

const backdrop: UiStyleSpec = {
  layout: { width: pct(100), height: pct(100), padding: insets(24), overflowY: 'auto' },
  material: new SolidMaterial(colorToken('canvas')),
  typography: { fontFamily: 'sans', color: colorToken('textPrimary') },
};

function Section({
  title,
  children,
}: {
  readonly title: string;
  readonly children: React.ReactNode;
}) {
  return (
    <Stack gapPx={10}>
      <Text size={12} weight={600} tone="secondary">
        {title}
      </Text>
      {children}
    </Stack>
  );
}

export function Preview({ name, variant }: { readonly name: string; readonly variant: Variant }) {
  const [open, setOpen] = useState(false);
  return (
    <Box style={backdrop}>
      <Stack gapPx={20}>
        <Heading level={2} size={20}>
          {name}
        </Heading>
        <Section title="Buttons">
          <Row gapPx={8} wrap>
            <Button variant={variant} onClick={() => setOpen(true)}>
              Open dialog
            </Button>
            <Button variant="plain">Plain</Button>
            <Button variant="plain" disabled>
              Disabled
            </Button>
          </Row>
        </Section>
        <Section title="Input">
          <Input aria-label="Workspace name" placeholder="Workspace name" />
        </Section>
        <Section title="Toggles">
          <Row gapPx={16} wrap>
            <Checkbox defaultChecked label="Show previews" />
            <Switch defaultChecked label="Live updates" />
          </Row>
        </Section>
        <Section title="Surfaces">
          <Row gapPx={12} wrap align="stretch">
            <Card>Plain card</Card>
            <Card variant="glass">Glass card</Card>
          </Row>
        </Section>
      </Stack>
      <Modal
        open={open}
        onOpenChange={setOpen}
        title="Preview dialog"
        footer={
          <Button variant="filled" onClick={() => setOpen(false)}>
            Close dialog
          </Button>
        }
      >
        Dialog surfaces and controls use the current theme.
      </Modal>
    </Box>
  );
}
