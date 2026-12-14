/* SPDX-License-Identifier: Apache-2.0. */
import { useState } from 'react';
import {
  Button,
  Chip,
  EditButton,
  EditModeProvider,
  FullScreenCover,
  HStack,
  Label,
  PasteButton,
  Picker,
  RenameActionProvider,
  RenameButton,
  SecureField,
  Text,
  TextEditor,
  Toggle,
  VStack,
} from '@kgx/ui';
import type { Specimen } from '../types.js';

function EditingActionsDemo() {
  const [pasted, setPasted] = useState('Nothing pasted yet');
  const [renamed, setRenamed] = useState(0);
  const [coverOpen, setCoverOpen] = useState(false);
  return (
    <EditModeProvider>
      <RenameActionProvider onRename={() => setRenamed((n) => n + 1)}>
        <VStack spacing={10}>
          <HStack spacing={8} wrap>
            <EditButton />
            <RenameButton />
            <PasteButton fallbackText="clipboard-sample" onPaste={setPasted} />
            <Button size="sm" variant="secondary" onPress={() => setCoverOpen(true)}>
              FullScreenCover
            </Button>
          </HStack>
          <HStack spacing={8} wrap>
            <Chip size="sm" variant="soft">{`Pasted: ${pasted}`}</Chip>
            <Chip size="sm" variant="soft">{`Renames: ${renamed}`}</Chip>
          </HStack>
          <FullScreenCover
            isPresented={coverOpen}
            onPresentedChange={setCoverOpen}
            title="Full Screen Cover"
          >
            <Text size={14}>Full-viewport modal presentation surface.</Text>
          </FullScreenCover>
        </VStack>
      </RenameActionProvider>
    </EditModeProvider>
  );
}

export const extraFormSpecimens: readonly Specimen[] = [
  {
    name: 'Toggle',
    description: 'Binary toggle supporting switch, checkbox, and button styles.',
    render: () => (
      <VStack spacing={10}>
        <Toggle label="Switch style" defaultOn toggleStyle="switch" />
        <Toggle label="Checkbox style" defaultOn toggleStyle="checkbox" />
        <Toggle label="Button style" icon="sparkles" defaultOn toggleStyle="button" />
      </VStack>
    ),
  },
  {
    name: 'Picker',
    description:
      'Multi-style selector supporting menu dropdown, segmented rail, radio group, and inline modes.',
    render: () => (
      <Picker
        label="Render Quality"
        pickerStyle="segmented"
        defaultSelection="balanced"
        options={[
          { value: 'fast', label: 'Draft' },
          { value: 'balanced', label: 'Balanced' },
          { value: 'ultra', label: 'Ultra' },
        ]}
      />
    ),
  },
  {
    name: 'SecureField',
    description:
      'Masked password input with inline reveal toggle driven by the active IconProvider.',
    render: () => <SecureField defaultValue="super-secret-token" aria-label="API Secret" />,
  },
  {
    name: 'TextEditor',
    description:
      'Multiline plain-text editor composing themed surface, radius, and focus contracts.',
    render: () => (
      <TextEditor
        defaultValue="Shader pipeline configured cleanly across Metal, WebGPU, and WebGL2 backends."
        rows={4}
      />
    ),
  },
  {
    name: 'Label (Title + Icon)',
    description:
      'Icon-and-text label resolving semantic keys cleanly through the active IconProvider.',
    render: () => (
      <VStack spacing={8}>
        <Label title="Notifications Enabled" systemImage="sparkles" />
        <Label title="Security Preferences" systemImage="settings" />
      </VStack>
    ),
  },
  {
    name: 'EditButton, PasteButton & RenameButton',
    description:
      'Standard edit-mode toggle, clipboard paste trigger, contextual rename action, and FullScreenCover.',
    wide: true,
    render: () => <EditingActionsDemo />,
  },
];
