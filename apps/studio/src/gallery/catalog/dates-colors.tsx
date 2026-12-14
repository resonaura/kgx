/* SPDX-License-Identifier: Apache-2.0. */
import { useState } from 'react';
import {
  Calendar,
  CalendarDate,
  ColorArea,
  ColorField,
  ColorPicker,
  ColorSlider,
  ColorSwatch,
  ColorSwatchPicker,
  DateField,
  DatePicker,
  DateRangePicker,
  MultiDatePicker,
  RangeCalendar,
  Row,
  Stack,
  Text,
  TimeField,
} from '@kgx/ui';
import type { Category } from '../types.js';

function ColorInteractiveDemo({
  renderControl,
}: {
  readonly renderControl: (hex: string, setHex: (v: string) => void) => React.ReactNode;
}) {
  const [hex, setHex] = useState('#3b82f6');
  return (
    <Stack gapPx={12}>
      {renderControl(hex, setHex)}
      <Row gapPx={8} align="center">
        <ColorSwatch color={hex} size="sm" />
        <Text mono size={12.5} tone="muted">
          {hex}
        </Text>
      </Row>
    </Stack>
  );
}

const DEFAULT_DATE = new CalendarDate(2026, 6, 15);

export const datesColorsCategory: Category = {
  id: 'dates-colors',
  title: 'Dates & Colors',
  specimens: [
    {
      name: 'Calendar',
      description: 'Month grid navigation with keyboard focus, bounds checks, and theme highlight.',
      wide: true,
      render: () => <Calendar defaultValue={DEFAULT_DATE} />,
    },
    {
      name: 'RangeCalendar',
      description: 'Selects contiguous start and end dates across month views.',
      wide: true,
      render: () => <RangeCalendar />,
    },
    {
      name: 'DateField',
      contract: 'input',
      description: 'Segment-based date editor supporting keyboard arrows and locale ordering.',
      render: () => <DateField defaultValue={DEFAULT_DATE} />,
    },
    {
      name: 'TimeField',
      contract: 'input',
      description: 'Segment-based hour, minute, and period editor with 12/24h support.',
      render: () => <TimeField />,
    },
    {
      name: 'DatePicker',
      contract: 'input',
      description: 'Combines segment input with a popover Calendar trigger.',
      render: () => <DatePicker defaultValue={DEFAULT_DATE} />,
    },
    {
      name: 'DateRangePicker',
      contract: 'input',
      description: 'Paired start/end date segments opening a RangeCalendar popover.',
      wide: true,
      render: () => <DateRangePicker />,
    },
    {
      name: 'ColorSwatch',
      description: 'Displays crisp rounded color samples across small, medium, and large sizes.',
      render: () => (
        <Row gapPx={12} align="center">
          <ColorSwatch color="#3b82f6" size="sm" />
          <ColorSwatch color="#10b981" size="md" />
          <ColorSwatch color="#8b5cf6" size="lg" />
          <ColorSwatch color="rgba(245, 158, 11, 0.55)" size="md" />
        </Row>
      ),
    },
    {
      name: 'ColorSwatchPicker',
      description: 'Interactive palette strip with active check indicator.',
      render: () => (
        <ColorInteractiveDemo
          renderControl={(hex, setHex) => (
            <ColorSwatchPicker value={hex} onChange={(c) => setHex(c.toString('hex'))}>
              {['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'].map((swatch) => (
                <ColorSwatchPicker.Item key={swatch} color={swatch}>
                  <ColorSwatchPicker.Swatch />
                </ColorSwatchPicker.Item>
              ))}
            </ColorSwatchPicker>
          )}
        />
      ),
    },
    {
      name: 'ColorSlider',
      description:
        'Draggable channel gradient slider supporting hue, saturation, lightness, and alpha.',
      render: () => (
        <ColorInteractiveDemo
          renderControl={(hex, setHex) => (
            <ColorSlider channel="hue" value={hex} onChange={(c) => setHex(c.toString('hex'))} />
          )}
        />
      ),
    },
    {
      name: 'ColorArea',
      description: 'Two-dimensional saturation and brightness plane with draggable thumb.',
      render: () => (
        <ColorInteractiveDemo
          renderControl={(hex, setHex) => (
            <ColorArea value={hex} onChange={(c) => setHex(c.toString('hex'))} />
          )}
        />
      ),
    },
    {
      name: 'ColorField',
      contract: 'input',
      description: 'Hex/RGB color string input with automatic validation and swatch commit.',
      render: () => (
        <ColorInteractiveDemo
          renderControl={(hex, setHex) => (
            <ColorField
              value={hex}
              onChange={(c) => {
                if (c) setHex(c.toString('hex'));
              }}
            />
          )}
        />
      ),
    },
    {
      name: 'ColorPicker',
      description: 'Popover color editor combining ColorArea, ColorSlider, and swatch preview.',
      render: () => (
        <ColorInteractiveDemo
          renderControl={(hex, setHex) => (
            <ColorPicker value={hex} onChange={(c) => setHex(c.toString('hex'))} />
          )}
        />
      ),
    },
    {
      name: 'MultiDatePicker',
      description:
        'Calendar picker selecting and toggling multiple independent dates simultaneously.',
      render: () => (
        <MultiDatePicker
          label="Release Windows"
          defaultValues={[new CalendarDate(2026, 6, 10), new CalendarDate(2026, 6, 18)]}
        />
      ),
    },
  ],
};
