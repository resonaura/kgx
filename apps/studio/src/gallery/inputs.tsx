/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import { useState } from 'react';
import {
  FileInput,
  HausCalendar,
  HausColorPicker,
  HausForm,
  HausTextArea,
  HausTextField,
  Input,
  SearchField,
  Stack,
  Stepper,
} from '@kgx/ui';
import { parseHausColor } from '@kgx/ir';
import type { Category } from './types.js';

function TextFieldDemo() {
  const [value, setValue] = useState('Studio');
  return (
    <HausTextField
      label="Name"
      description="Shown in the title bar."
      value={value}
      onChange={setValue}
    />
  );
}

function TextAreaDemo() {
  const [value, setValue] = useState('Multi-line\ntext');
  return <HausTextArea label="Notes" value={value} rows={3} onChange={setValue} />;
}

function CalendarDemo() {
  const [day, setDay] = useState('2026-12-10');
  return <HausCalendar value={day} onChange={setDay} />;
}

function ColorDemo() {
  const [color, setColor] = useState(() => parseHausColor('#3d7bad'));
  return <HausColorPicker value={color} onChange={setColor} />;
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
        <HausForm onSubmit={() => undefined}>
          <Stack gapPx={8}>
            <Input aria-label="Email" placeholder="Email" />
            <Input aria-label="Password" placeholder="Password" />
          </Stack>
        </HausForm>
      ),
    },
  ],
};
