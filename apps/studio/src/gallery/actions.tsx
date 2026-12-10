/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import { useState } from 'react';
import {
  ActionMenu,
  Button,
  ContextMenu,
  HausButton,
  HausMenu,
  Pressable,
  Row,
  Stack,
  Text,
} from '@kgx/ui';
import type { Variant } from '../preview.js';
import type { Category } from './types.js';

const noop = () => undefined;

function MenuDemo() {
  const [open, setOpen] = useState(false);
  return (
    <HausMenu
      open={open}
      onOpenChange={setOpen}
      trigger={<Button variant="plain">Menu</Button>}
      items={[
        { id: 'rename', label: 'Rename', onAction: noop },
        { id: 'move', label: 'Move', onAction: noop },
        { id: 'delete', label: 'Delete', danger: true, separatorBefore: true, onAction: noop },
      ]}
    />
  );
}

export function actions(variant: Variant): Category {
  return {
    id: 'actions',
    title: 'Actions',
    specimens: [
      {
        name: 'Button',
        contract: 'button',
        render: () => (
          <Stack gapPx={8}>
            <Row gapPx={8} wrap>
              <Button variant="filled">Filled</Button>
              <Button variant="plain">Plain</Button>
              <Button variant="glass">Glass</Button>
            </Row>
            <Row gapPx={8} wrap>
              <Button variant={variant} destructive>
                Critical
              </Button>
              <Button variant={variant} disabled>
                Disabled
              </Button>
            </Row>
            <Row gapPx={8} wrap>
              <Button variant={variant} size="sm">
                Small
              </Button>
              <Button variant={variant} size="md">
                Medium
              </Button>
              <Button variant={variant} size="lg">
                Large
              </Button>
            </Row>
          </Stack>
        ),
      },
      {
        name: 'HausButton',
        contract: 'button',
        render: () => <HausButton onPress={noop}>Blueprint button</HausButton>,
      },
      {
        name: 'Pressable',
        render: () => (
          <Pressable onPress={noop} ariaLabel="Pressable area">
            <Text>Press me</Text>
          </Pressable>
        ),
      },
      {
        name: 'ActionMenu',
        contract: 'menu',
        render: () => (
          <ActionMenu
            aria-label="Actions"
            items={[
              { label: 'Duplicate' },
              { label: 'Archive' },
              'separator',
              { label: 'Delete', destructive: true },
            ]}
          />
        ),
      },
      { name: 'Menu', contract: 'menu', render: () => <MenuDemo /> },
      {
        name: 'ContextMenu',
        contract: 'menu',
        render: () => (
          <ContextMenu aria-label="Item" items={[{ label: 'Copy' }, { label: 'Paste' }]}>
            <Text tone="secondary">Right-click here</Text>
          </ContextMenu>
        ),
      },
    ],
  };
}
