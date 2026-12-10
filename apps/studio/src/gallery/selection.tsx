/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import { useState } from 'react';
import {
  Checkbox,
  Combobox,
  HausRangeSlider,
  HausSegmentedControl,
  HausSelect,
  RadioGroup,
  Row,
  SegmentedControl,
  Select,
  Slider,
  Stack,
  Switch,
} from '@kgx/ui';
import type { Category } from './types.js';

const fruit = [
  { value: 'apple', label: 'Apple' },
  { value: 'pear', label: 'Pear' },
  { value: 'plum', label: 'Plum' },
];

function SliderDemo() {
  const [value, setValue] = useState(40);
  return <Slider value={value} onChange={setValue} aria-label="Volume" />;
}

function SegmentedDemo() {
  const [value, setValue] = useState('day');
  return (
    <HausSegmentedControl
      aria-label="Range"
      value={value}
      onChange={setValue}
      options={[
        { value: 'day', label: 'Day' },
        { value: 'week', label: 'Week' },
        { value: 'month', label: 'Month' },
      ]}
    />
  );
}

function HausSelectDemo() {
  const [value, setValue] = useState('pear');
  return <HausSelect aria-label="Fruit" value={value} options={fruit} onChange={setValue} />;
}

export const selection: Category = {
  id: 'selection',
  title: 'Selection',
  specimens: [
    {
      name: 'Checkbox',
      contract: 'checkbox',
      render: () => (
        <Stack gapPx={6}>
          <Checkbox label="Unchecked" />
          <Checkbox label="Checked" defaultChecked />
          <Checkbox label="Indeterminate" indeterminate />
          <Checkbox label="Disabled" disabled />
        </Stack>
      ),
    },
    {
      name: 'RadioGroup',
      contract: 'checkbox',
      render: () => <RadioGroup aria-label="Fruit" items={fruit} defaultValue="apple" />,
    },
    {
      name: 'Switch',
      contract: 'switch',
      render: () => (
        <Row gapPx={16} wrap>
          <Switch label="Off" />
          <Switch label="On" defaultChecked />
          <Switch label="Disabled" disabled />
        </Row>
      ),
    },
    { name: 'Slider', contract: 'slider', render: () => <SliderDemo /> },
    {
      name: 'RangeSlider',
      contract: 'slider',
      render: () => <HausRangeSlider aria-label="Price" defaultValue={[20, 70]} />,
    },
    {
      name: 'SegmentedControl',
      contract: 'segmented',
      render: () => <SegmentedControl aria-label="View" items={fruit} defaultValue="pear" />,
    },
    { name: 'HausSegmentedControl', contract: 'segmented', render: () => <SegmentedDemo /> },
    {
      name: 'Select',
      contract: 'select',
      render: () => <Select aria-label="Fruit" items={fruit} defaultValue="apple" />,
    },
    { name: 'HausSelect', contract: 'select', render: () => <HausSelectDemo /> },
    {
      name: 'Combobox',
      contract: 'popover',
      render: () => <Combobox aria-label="Fruit" items={fruit} placeholder="Pick a fruit" />,
    },
  ],
};
