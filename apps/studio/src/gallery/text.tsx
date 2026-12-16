/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import {
  KgxBadge,
  KgxCode,
  KgxDescription,
  KgxLabel,
  KgxLink,
  Heading,
  Row,
  Stack,
  Text,
} from '@kgx/ui';
import type { Category } from './types.js';

export const text: Category = {
  id: 'text',
  title: 'Typography',
  specimens: [
    {
      name: 'Heading',
      render: () => (
        <Stack gapPx={4}>
          <Heading level={1}>Heading 1</Heading>
          <Heading level={2}>Heading 2</Heading>
          <Heading level={3}>Heading 3</Heading>
        </Stack>
      ),
    },
    {
      name: 'Text',
      render: () => (
        <Stack gapPx={4}>
          <Text>Primary text</Text>
          <Text tone="secondary">Secondary text</Text>
          <Text tone="muted">Muted text</Text>
          <Text tone="accent">Accent text</Text>
          <Text tone="critical">Critical text</Text>
          <Text mono>Monospaced 0123</Text>
        </Stack>
      ),
    },
    {
      name: 'Label · Description',
      render: () => (
        <Stack gapPx={4}>
          <KgxLabel>Workspace name</KgxLabel>
          <KgxDescription>Shown to everyone in the workspace.</KgxDescription>
        </Stack>
      ),
    },
    { name: 'Link', render: () => <KgxLink href="#">Read the guide</KgxLink> },
    {
      name: 'Code',
      render: () => (
        <KgxCode block language="ts">
          {'const theme = extendTheme(base);'}
        </KgxCode>
      ),
    },
    {
      name: 'Badge',
      render: () => (
        <Row gapPx={6} wrap>
          <KgxBadge label="Default" />
          <KgxBadge label="Accent" tone="accent" />
          <KgxBadge label="Success" tone="success" />
          <KgxBadge label="Warning" tone="warning" />
          <KgxBadge label="Danger" tone="danger" />
        </Row>
      ),
    },
  ],
};
