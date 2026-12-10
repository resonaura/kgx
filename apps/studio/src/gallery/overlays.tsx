/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import { useState } from 'react';
import { AlertDialog, Button, HausPopover, Modal, Sheet, Stack, Text } from '@kgx/ui';
import type { Category } from './types.js';

function ModalDemo() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="filled" onClick={() => setOpen(true)}>
        Open dialog
      </Button>
      <Modal
        open={open}
        onOpenChange={setOpen}
        title="Rename workspace"
        footer={
          <Button variant="filled" onClick={() => setOpen(false)}>
            Done
          </Button>
        }
      >
        Dialog surfaces and controls follow the theme.
      </Modal>
    </>
  );
}

function AlertDemo() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="plain" destructive onClick={() => setOpen(true)}>
        Delete…
      </Button>
      <AlertDialog
        open={open}
        onOpenChange={setOpen}
        title="Delete the scene?"
        description="This cannot be undone."
      />
    </>
  );
}

function SheetDemo() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="plain" onClick={() => setOpen(true)}>
        Open sheet
      </Button>
      <Sheet open={open} onOpenChange={setOpen} title="Details">
        <Text>Sheet content</Text>
      </Sheet>
    </>
  );
}

function PopoverDemo() {
  const [open, setOpen] = useState(false);
  return (
    <HausPopover
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button variant="plain" onClick={() => setOpen(!open)}>
          Popover
        </Button>
      }
    >
      <Stack gapPx={4}>
        <Text weight={600}>Popover</Text>
        <Text tone="secondary">Anchored to its trigger.</Text>
      </Stack>
    </HausPopover>
  );
}

export const overlays: Category = {
  id: 'overlays',
  title: 'Overlays',
  specimens: [
    { name: 'Modal', contract: 'dialog', render: () => <ModalDemo /> },
    { name: 'AlertDialog', contract: 'dialog', render: () => <AlertDemo /> },
    { name: 'Sheet', contract: 'sheet', render: () => <SheetDemo /> },
    { name: 'Popover', contract: 'popover', render: () => <PopoverDemo /> },
  ],
};
