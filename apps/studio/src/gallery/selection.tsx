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
  SliderTick,
  Stack,
  Switch,
} from '@kgx/ui';
import { SettingsDemo, browsers } from './settings.js';
import type { Category } from './types.js';

const fruit = [
  { value: 'apple', label: 'Apple' },
  { value: 'pear', label: 'Pear' },
  { value: 'plum', label: 'Plum' },
];

const sizes = ['sm', 'md', 'lg'] as const;

function RangeDemo() {
  const [values, setValues] = useState([20, 70]);
  return (
    <Stack gapPx={20}>
      <KgxRangeSlider
        label="Price"
        in={[0, 100]}
        step={10}
        segmented
        value={values}
        onChange={setValues}
        currentValueLabel={'$' + values.join(' – $')}
        minimumValueLabel="$0"
        maximumValueLabel="$100"
      />
      <Slider label="Playback window" defaultValue={[10, 84]} size="lg" />
    </Stack>
  );
}
function SliderDemo() {
  const [value, setValue] = useState(40);
  return (
    <Stack gapPx={18}>
      {sizes.map((size) => (
        <Slider
          key={size}
          size={size}
          label={'Volume · ' + size}
          currentValueLabel={value + '%'}
          value={value}
          onChange={setValue}
        />
      ))}
      <Slider
        label="Magnification"
        in={[0, 1]}
        defaultValue={0.5}
        ticks={[SliderTick(0, 'Off'), SliderTick(0.13, 'Small'), SliderTick(1, 'Large')]}
      />
      <Slider
        label="Balance"
        in={[-4, 4]}
        step={1}
        neutralValue={0}
        defaultValue={-2}
        segmented
        tick={(n) =>
          SliderTick(n, n === -4 ? 'Left' : n === 0 ? 'Center' : n === 4 ? 'Right' : undefined)
        }
      />
      <Slider
        label="Brightness"
        in={[0, 100]}
        enabledBounds={[15, 85]}
        defaultValue={40}
        minimumValueLabel="15%"
        maximumValueLabel="85%"
      />
    </Stack>
  );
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
          <Switch label="Auto" defaultChecked />
          {sizes.map((size) => (
            <Switch key={size} size={size} label={size} defaultChecked={size !== 'md'} />
          ))}
          <Switch label="Disabled" disabled />
        </Row>
      ),
    },
    { name: 'Slider', contract: 'slider', render: () => <SliderDemo /> },
    {
      name: 'RangeSlider',
      contract: 'slider',
      render: () => <RangeDemo />,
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
      render: () => (
        <Stack gapPx={14} align="start">
          {sizes.map((size) => (
            <Select
              key={size}
              size={size}
              aria-label={'Fruit ' + size}
              items={fruit}
              defaultValue="apple"
            />
          ))}
          <Select aria-label="Browser" items={browsers} defaultValue="compass" />
        </Stack>
      ),
    },
    {
      name: 'Settings',
      wide: true,
      description: 'Grouped controls with labeled ticks, icons, and dependent settings.',
      render: () => <SettingsDemo />,
    },
    { name: 'KgxSelect', contract: 'select', render: () => <KgxSelectDemo /> },
    {
      name: 'Combobox',
      contract: 'popover',
      render: () => <Combobox aria-label="Fruit" items={fruit} placeholder="Pick a fruit" />,
    },
  ],
};
