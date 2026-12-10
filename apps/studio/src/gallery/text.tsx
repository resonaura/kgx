/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import {
  HausBadge,
  HausCode,
  HausDescription,
  HausLabel,
  HausLink,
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
          <HausLabel>Workspace name</HausLabel>
          <HausDescription>Shown to everyone in the workspace.</HausDescription>
        </Stack>
      ),
    },
    { name: 'Link', render: () => <HausLink href="#">Read the guide</HausLink> },
    { name: 'Code', render: () => <HausCode block>{'const theme = extendTheme(base);'}</HausCode> },
    {
      name: 'Badge',
      render: () => (
        <Row gapPx={6} wrap>
          <HausBadge label="Default" />
          <HausBadge label="Accent" tone="accent" />
          <HausBadge label="Success" tone="success" />
          <HausBadge label="Warning" tone="warning" />
          <HausBadge label="Danger" tone="danger" />
        </Row>
      ),
    },
  ],
};
