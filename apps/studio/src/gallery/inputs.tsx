/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { useState } from 'react';
import {
  FileInput,
  KgxCalendar,
  KgxColorPicker,
  KgxForm,
  KgxTextArea,
  KgxTextField,
  Input,
  SearchField,
  Stack,
  Stepper,
} from '@kgx/ui';
import { parseKgxColor } from '@kgx/ir';
import { SpotlightDemo } from './settings.js';
import type { Category } from './types.js';

function TextFieldDemo() {
  const [value, setValue] = useState('Studio');
  return (
    <KgxTextField
      label="Name"
      description="Shown in the title bar."
      value={value}
      onChange={setValue}
    />
  );
}

function TextAreaDemo() {
  const [value, setValue] = useState('Multi-line\ntext');
  return <KgxTextArea label="Notes" value={value} rows={3} onChange={setValue} />;
}

function CalendarDemo() {
  const [day, setDay] = useState('2026-12-10');
  return <KgxCalendar value={day} onChange={setDay} />;
}

function ColorDemo() {
  const [color, setColor] = useState(() => parseKgxColor('#3d7bad'));
  return <KgxColorPicker value={color} onChange={setColor} />;
}

export const inputs: Category = {
  id: 'inputs',
  title: 'Inputs',
  specimens: [
    {
      name: 'Input',
      contract: 'input',
      render: () => (
        <Stack gapPx={8}>
          <Input aria-label="Workspace" placeholder="Workspace name" />
          <Input aria-label="Disabled" placeholder="Disabled" disabled />
        </Stack>
      ),
    },
    {
      name: 'Spotlight',
      wide: true,
      description:
        'Type to filter, use the arrow keys to move, then press Return to choose or Escape to dismiss.',
      render: () => <SpotlightDemo />,
    },
    { name: 'SearchField', contract: 'input', render: () => <SearchField placeholder="Search" /> },
    { name: 'TextField', contract: 'input', render: () => <TextFieldDemo /> },
    { name: 'TextArea', contract: 'input', render: () => <TextAreaDemo /> },
    {
      name: 'Stepper',
      contract: 'stepper',
      render: () => <Stepper defaultValue={3} aria-label="Count" />,
    },
    {
      name: 'FileInput',
      render: () => <FileInput ariaLabel="Attach a file" onFileChange={() => undefined} />,
    },
    { name: 'Calendar', wide: true, render: () => <CalendarDemo /> },
    { name: 'ColorPicker', render: () => <ColorDemo /> },
    {
      name: 'Form',
      wide: true,
      render: () => (
        <KgxForm onSubmit={() => undefined}>
          <Stack gapPx={8}>
            <Input aria-label="Email" placeholder="Email" />
            <Input aria-label="Password" placeholder="Password" />
          </Stack>
        </KgxForm>
      ),
    },
  ],
};
