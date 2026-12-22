/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Layers with every part that they can have. The runner opens them with their first button. */

import { useState } from 'react';
import {
  AlertDialog,
  Button,
  Command,
  CommandInputGroup,
  ContextMenu,
  Description,
  Drawer,
  Dropdown,
  EmojiPicker,
  HoverCard,
  KgxActionMenu,
  KgxDialog,
  KgxIcon,
  KgxInput,
  KgxModal,
  KgxModalOverlay,
  KitContextMenu,
  Label,
  Modal,
  Popover,
  Sheet,
  Stack,
  Text,
  Toast,
  ToastQueue,
  Tooltip,
} from '@kgx/ui';
import type { Specimen } from '../../../studio/src/gallery/types.js';

const nothing = () => undefined;

function Notices() {
  const [queue] = useState(() => new ToastQueue());
  return (
    <>
      <Button onPress={() => void queue.add('Saved', { timeout: 0 })}>Save</Button>
      <Toast.Provider queue={queue} placement="bottom" />
    </>
  );
}

export const overlays: readonly Specimen[] = [
  {
    name: 'Modal parts',
    render: () => (
      <Modal>
        <Modal.Trigger>
          <Button>Rename</Button>
        </Modal.Trigger>
        <Modal.Backdrop>
          <Modal.Container>
            <Modal.Dialog aria-label="Rename the room">
              <Modal.CloseTrigger aria-label="Close" />
              <Modal.Header>
                <Modal.Heading>Rename the room</Modal.Heading>
              </Modal.Header>
              <Modal.Body>
                <KgxInput defaultValue="Hall" aria-label="Name" />
              </Modal.Body>
              <Modal.Footer>
                <Modal.Action>Save</Modal.Action>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    ),
  },
  {
    name: 'AlertDialog parts',
    render: () => (
      <AlertDialog>
        <AlertDialog.Trigger>
          <Button destructive>Forget the hub</Button>
        </AlertDialog.Trigger>
        <AlertDialog.Backdrop>
          <AlertDialog.Container>
            <AlertDialog.Dialog aria-label="Forget the hub?">
              <AlertDialog.Header>
                <AlertDialog.Heading>Forget the hub?</AlertDialog.Heading>
              </AlertDialog.Header>
              <AlertDialog.Body>
                <Text>Its devices stay as they are.</Text>
              </AlertDialog.Body>
            </AlertDialog.Dialog>
          </AlertDialog.Container>
        </AlertDialog.Backdrop>
      </AlertDialog>
    ),
  },
  {
    name: 'Drawer parts',
    render: () => (
      <Drawer>
        <Drawer.Trigger>
          <Button>Filters</Button>
        </Drawer.Trigger>
        <Drawer.Backdrop>
          <Drawer.Content>
            <Drawer.Dialog aria-label="Filters">
              <Drawer.Handle />
              <Drawer.CloseTrigger aria-label="Close" />
              <Drawer.Header>
                <Drawer.Heading>Filters</Drawer.Heading>
              </Drawer.Header>
              <Drawer.Body>
                <Text>Only lights</Text>
              </Drawer.Body>
              <Drawer.Footer>
                <Button>Apply</Button>
              </Drawer.Footer>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>
    ),
  },
  {
    name: 'Sheet parts',
    render: () => (
      <Sheet>
        <Sheet.Trigger>
          <Button>Scene</Button>
        </Sheet.Trigger>
        <Sheet.Backdrop>
          <Sheet.Content>
            <Sheet.Dialog aria-label="Scene">
              <Sheet.Handle />
              <Sheet.CloseTrigger aria-label="Close" />
              <Sheet.Header>
                <Sheet.Heading>Evening</Sheet.Heading>
              </Sheet.Header>
              <Sheet.Body>
                <Text>Four lights and the blinds.</Text>
              </Sheet.Body>
              <Sheet.Footer>
                <Sheet.Close>
                  <Button>Done</Button>
                </Sheet.Close>
              </Sheet.Footer>
            </Sheet.Dialog>
          </Sheet.Content>
        </Sheet.Backdrop>
      </Sheet>
    ),
  },
  {
    name: 'Dropdown parts',
    render: () => (
      <Dropdown>
        <Dropdown.Trigger>
          <Button>View</Button>
        </Dropdown.Trigger>
        <Dropdown.Popover>
          <Dropdown.Menu selectionMode="single" defaultSelectedKeys={['room']} aria-label="View">
            <Dropdown.Section title="Group">
              <Dropdown.Header>How the devices are put together</Dropdown.Header>
              <Dropdown.Item id="room">
                <Dropdown.ItemIndicator />
                <Label>By room</Label>
              </Dropdown.Item>
              <Dropdown.Item id="kind">
                <Dropdown.ItemIndicator />
                <Label>By kind</Label>
                <Description>Lights, sensors, plugs</Description>
              </Dropdown.Item>
            </Dropdown.Section>
            <Dropdown.Separator />
            <Dropdown.SubmenuTrigger>
              <Dropdown.Item id="more">
                <Label>More</Label>
                <Dropdown.SubmenuIndicator />
              </Dropdown.Item>
              <Dropdown.Popover>
                <Dropdown.Menu aria-label="More">
                  <Dropdown.Item id="export">Export</Dropdown.Item>
                </Dropdown.Menu>
              </Dropdown.Popover>
            </Dropdown.SubmenuTrigger>
          </Dropdown.Menu>
        </Dropdown.Popover>
      </Dropdown>
    ),
  },
  {
    name: 'Popover parts',
    render: () => (
      <Popover>
        <Popover.Trigger>
          <Button>About the reading</Button>
        </Popover.Trigger>
        <Popover.Content>
          <Popover.Arrow />
          <Popover.Dialog aria-label="Reading">
            <Popover.Heading>21.4 °C</Popover.Heading>
            <Text tone="secondary">Two minutes ago</Text>
          </Popover.Dialog>
        </Popover.Content>
      </Popover>
    ),
  },
  {
    name: 'Tooltip and HoverCard',
    render: () => (
      <Stack gapPx={90} align="start">
        <Tooltip defaultOpen>
          <Tooltip.Trigger>
            <Button>Hint</Button>
          </Tooltip.Trigger>
          <Tooltip.Content placement="bottom">
            <Tooltip.Arrow />
            Shown at once
          </Tooltip.Content>
        </Tooltip>
        <HoverCard defaultOpen>
          <HoverCard.Trigger>
            <Button>Who</Button>
          </HoverCard.Trigger>
          <HoverCard.Content>
            <HoverCard.Arrow />
            <Text>Member of the home</Text>
          </HoverCard.Content>
        </HoverCard>
      </Stack>
    ),
  },
  {
    name: 'ContextMenu parts',
    render: () => (
      <Stack gapPx={12}>
        <ContextMenu>
          <ContextMenu.Trigger>
            <Text>Hold for more</Text>
          </ContextMenu.Trigger>
          <ContextMenu.Popover>
            <ContextMenu.Menu aria-label="Device">
              <ContextMenu.Item id="rename">Rename</ContextMenu.Item>
            </ContextMenu.Menu>
          </ContextMenu.Popover>
        </ContextMenu>
        <KitContextMenu aria-label="Room" items={[{ label: 'Edit', onSelect: nothing }]}>
          <Text>Of the kit</Text>
        </KitContextMenu>
      </Stack>
    ),
  },
  {
    name: 'KgxDialog Menu',
    render: () => (
      <Stack gapPx={12} align="start">
        <KgxActionMenu
          aria-label="Device"
          items={[{ label: 'Edit', onSelect: nothing }]}
          trigger={<Text>Actions</Text>}
        />
        <KgxModal title="Bare panel" subtitle="Without a layer" footer={<Button>Done</Button>}>
          <Text>What is in it</Text>
        </KgxModal>
      </Stack>
    ),
  },
  {
    name: 'Opened KgxDialog',
    render: () => (
      <KgxDialog open title="Update" subtitle="Version 3" eyebrow="Hub" onClose={nothing}>
        <Text>It takes a minute.</Text>
      </KgxDialog>
    ),
  },
  {
    name: 'Opened overlay of the kit',
    render: () => (
      <KgxModalOverlay isOpen>
        <KgxModalOverlay.Backdrop>
          <KgxModalOverlay.Container>
            <KgxModalOverlay.Dialog aria-label="Update">
              <KgxModalOverlay.CloseTrigger />
              <KgxModalOverlay.Header>
                <KgxModalOverlay.Heading>Update</KgxModalOverlay.Heading>
              </KgxModalOverlay.Header>
              <KgxModalOverlay.Body>
                <Text>It takes a minute.</Text>
              </KgxModalOverlay.Body>
              <KgxModalOverlay.Footer>
                <Button>Later</Button>
              </KgxModalOverlay.Footer>
            </KgxModalOverlay.Dialog>
          </KgxModalOverlay.Container>
        </KgxModalOverlay.Backdrop>
      </KgxModalOverlay>
    ),
  },
  {
    name: 'Command palette',
    render: () => (
      <Command isOpen>
        <Command.Backdrop>
          <Command.Container>
            <Command.Dialog aria-label="Commands">
              <Command.Header>
                <Text tone="muted">Commands</Text>
              </Command.Header>
              <Command.InputGroup>
                <CommandInputGroup.Prefix>
                  <KgxIcon name="search" size={14} />
                </CommandInputGroup.Prefix>
                <CommandInputGroup.Input placeholder="Type a command" />
                <CommandInputGroup.ClearButton />
                <CommandInputGroup.Suffix>
                  <Text tone="muted">Esc</Text>
                </CommandInputGroup.Suffix>
              </Command.InputGroup>
              <Command.List>
                <Command.Group heading="Home">
                  <Command.Item id="lights">Turn off the lights</Command.Item>
                </Command.Group>
                <Command.Separator />
              </Command.List>
              <Command.Footer>
                <Text tone="muted">Enter to run</Text>
              </Command.Footer>
            </Command.Dialog>
          </Command.Container>
        </Command.Backdrop>
      </Command>
    ),
  },
  {
    name: 'Notice parts',
    render: () => (
      <Toast variant="success">
        <Toast.Indicator />
        <Toast.Content>
          <Toast.Title>Backup is ready</Toast.Title>
          <Toast.Description>18 MB, kept for a month</Toast.Description>
        </Toast.Content>
        <Toast.ActionButton onPress={nothing}>Show</Toast.ActionButton>
        <Toast.CloseButton aria-label="Close" />
      </Toast>
    ),
  },
  {
    name: 'Toast of a queue',
    render: () => <Notices />,
  },
  {
    name: 'Emoji picker with skin tones Popover',
    render: () => (
      <EmojiPicker>
        <EmojiPicker.Trigger>
          <EmojiPicker.Value />
        </EmojiPicker.Trigger>
        <EmojiPicker.Popover>
          <EmojiPicker.Content>
            <EmojiPicker.Grid />
            <EmojiPicker.Footer>
              <EmojiPicker.SkinTonePicker>
                <EmojiPicker.SkinToneOption index={0} emoji="✋" />
                <EmojiPicker.SkinToneOption index={3} emoji="✋🏽" />
              </EmojiPicker.SkinTonePicker>
            </EmojiPicker.Footer>
          </EmojiPicker.Content>
        </EmojiPicker.Popover>
      </EmojiPicker>
    ),
  },
];
