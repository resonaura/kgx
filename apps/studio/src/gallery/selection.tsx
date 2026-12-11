/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { useState } from 'react';
import {
  Checkbox,
  Combobox,
  KgxRangeSlider,
  KgxSegmentedControl,
  KgxSelect,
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
    <KgxSegmentedControl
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

function KgxSelectDemo() {
  const [value, setValue] = useState('pear');
  return <KgxSelect aria-label="Fruit" value={value} options={fruit} onChange={setValue} />;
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
      render: () => <KgxRangeSlider aria-label="Price" defaultValue={[20, 70]} />,
    },
    {
      name: 'SegmentedControl',
      contract: 'segmented',
      render: () => <SegmentedControl aria-label="View" items={fruit} defaultValue="pear" />,
    },
    { name: 'KgxSegmentedControl', contract: 'segmented', render: () => <SegmentedDemo /> },
    {
      name: 'Select',
      contract: 'select',
      render: () => <Select aria-label="Fruit" items={fruit} defaultValue="apple" />,
    },
    { name: 'KgxSelect', contract: 'select', render: () => <KgxSelectDemo /> },
    {
      name: 'Combobox',
      contract: 'popover',
      render: () => <Combobox aria-label="Fruit" items={fruit} placeholder="Pick a fruit" />,
    },
  ],
};
