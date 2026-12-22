/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Parts of form controls that a gallery shows only put together by the control itself. */

import {
  Autocomplete,
  Checkbox,
  CheckboxInput,
  ColorField,
  ColorSlider,
  ColorSwatchPicker,
  ComboBox,
  DateField,
  Description,
  DropZone,
  Fieldset,
  InputGroup,
  KgxCombobox,
  KgxIcon,
  KgxInput,
  KitCheckbox,
  KitRadioGroup,
  KitStepper,
  Label,
  ListBox,
  NativeSelect,
  Radio,
  RadioGroup,
  Row,
  SearchField,
  Select,
  SelectInput,
  Slider,
  Stack,
  Switch,
  Text,
  TimeField,
} from '@kgx/ui';
import type { Specimen } from '../../../studio/src/gallery/types.js';

const ROOMS = [
  { value: 'hall', label: 'Hall' },
  { value: 'kitchen', label: 'Kitchen' },
  { value: 'attic', label: 'Attic' },
];

export const forms: readonly Specimen[] = [
  {
    name: 'Checkbox parts',
    render: () => (
      <Stack gapPx={12}>
        <Checkbox defaultSelected>
          <Checkbox.Control>
            <Checkbox.Indicator />
          </Checkbox.Control>
          <Checkbox.Content>
            <Label>Notify about water</Label>
            <Description>Also at night.</Description>
          </Checkbox.Content>
        </Checkbox>
        <Row gapPx={12} align="center">
          <KitCheckbox defaultChecked label="Of the kit" />
          <KitCheckbox indeterminate label="Mixed" />
        </Row>
      </Stack>
    ),
  },
  {
    name: 'CheckboxInput',
    render: () => <CheckboxInput checked ariaLabel="Bare box" />,
  },
  {
    name: 'Radio parts',
    render: () => (
      <Stack gapPx={12}>
        <RadioGroup defaultValue="away" aria-label="Mode">
          {['home', 'away'].map((mode) => (
            <Radio key={mode} value={mode}>
              <Radio.Control>
                <Radio.Indicator />
              </Radio.Control>
              <Radio.Content>
                <Label>{mode === 'home' ? 'At home' : 'Away'}</Label>
                <Description>What the house does.</Description>
              </Radio.Content>
            </Radio>
          ))}
        </RadioGroup>
        <KitRadioGroup items={ROOMS} defaultValue="hall" aria-label="Room" />
      </Stack>
    ),
  },
  {
    name: 'Switch parts',
    render: () => (
      <Switch defaultChecked>
        <Switch.Control>
          <Switch.Thumb>
            <Switch.Icon>
              <KgxIcon name="check" size={10} />
            </Switch.Icon>
          </Switch.Thumb>
        </Switch.Control>
        <Switch.Content>
          <Label>Night light</Label>
          <Description>From dusk till dawn.</Description>
        </Switch.Content>
      </Switch>
    ),
  },
  {
    name: 'SearchField parts',
    render: () => (
      <SearchField defaultValue="lamp">
        <SearchField.Group>
          <SearchField.SearchIcon />
          <SearchField.Input placeholder="Search" aria-label="Devices" />
          <SearchField.ClearButton />
        </SearchField.Group>
      </SearchField>
    ),
  },
  {
    name: 'Slider marks',
    render: () => (
      <Slider defaultValue={40} minValue={0} maxValue={100} step={20} aria-label="Level">
        <Slider.Output />
        <Slider.Track>
          <Slider.Fill />
          <Slider.Steps />
          <Slider.Thumb />
        </Slider.Track>
        <Slider.Marks>
          <Slider.Mark value={0}>Off</Slider.Mark>
          <Slider.Mark value={100}>Full</Slider.Mark>
        </Slider.Marks>
      </Slider>
    ),
  },
  {
    name: 'Select parts',
    render: () => (
      <Stack gapPx={12}>
        <Select defaultValue="kitchen" aria-label="Room">
          <Select.Trigger>
            <Select.Value />
            <Select.ClearButton />
            <Select.Indicator />
          </Select.Trigger>
          <Select.Popover>
            <ListBox aria-label="Rooms">
              <ListBox.Section title="Inside">
                <ListBox.Header>Ground floor</ListBox.Header>
                <ListBox.Item id="hall">Hall</ListBox.Item>
                <ListBox.Item id="kitchen">Kitchen</ListBox.Item>
              </ListBox.Section>
            </ListBox>
          </Select.Popover>
        </Select>
        <SelectInput value="hall" options={ROOMS} ariaLabel="Bare select" />
      </Stack>
    ),
  },
  {
    name: 'ListBox parts',
    render: () => (
      <ListBox aria-label="Rooms" selectionMode="single" defaultSelectedKeys={['hall']}>
        <ListBox.Section title="Inside">
          <ListBox.Header>Ground floor</ListBox.Header>
          <ListBox.Item id="hall">Hall</ListBox.Item>
          <ListBox.Item id="kitchen">Kitchen</ListBox.Item>
        </ListBox.Section>
        <ListBox.LoadMoreItem isLoading>Loading</ListBox.LoadMoreItem>
      </ListBox>
    ),
  },
  {
    name: 'Combobox kinds',
    render: () => (
      <Stack gapPx={12}>
        <ComboBox aria-label="Room" defaultSelectedKey="hall">
          <ComboBox.InputGroup>
            <ComboBox.Input placeholder="Room" />
            <ComboBox.Trigger />
          </ComboBox.InputGroup>
          <ComboBox.Popover>
            <ListBox aria-label="Rooms">
              <ListBox.Item id="hall">Hall</ListBox.Item>
            </ListBox>
          </ComboBox.Popover>
        </ComboBox>
        <Autocomplete aria-label="Device" defaultInputValue="La">
          <Autocomplete.Trigger>
            <Autocomplete.Value />
            <Autocomplete.ClearButton />
            <Autocomplete.Indicator />
          </Autocomplete.Trigger>
        </Autocomplete>
        <KgxCombobox items={ROOMS} defaultValue="attic" aria-label="Of the kit" />
      </Stack>
    ),
  },
  {
    name: 'Fields with things around',
    render: () => (
      <Stack gapPx={12}>
        <ColorField defaultValue="#4b7bec">
          <ColorField.Group>
            <ColorField.Prefix>
              <Text tone="muted">#</Text>
            </ColorField.Prefix>
            <ColorField.Input />
            <ColorField.Suffix>
              <Text tone="muted">hex</Text>
            </ColorField.Suffix>
          </ColorField.Group>
        </ColorField>
        <DateField>
          <DateField.Group>
            <DateField.Prefix>
              <KgxIcon name="calendar" size={14} />
            </DateField.Prefix>
            <DateField.InputContainer>
              <DateField.Input />
            </DateField.InputContainer>
            <DateField.Suffix>
              <Text tone="muted">UTC</Text>
            </DateField.Suffix>
          </DateField.Group>
        </DateField>
        <TimeField>
          <TimeField.Group>
            <TimeField.Prefix>
              <KgxIcon name="clock" size={14} />
            </TimeField.Prefix>
            <TimeField.Input />
            <TimeField.Suffix>
              <Text tone="muted">local</Text>
            </TimeField.Suffix>
          </TimeField.Group>
        </TimeField>
        <KgxInput defaultValue="Living room" clearable aria-label="Name" />
      </Stack>
    ),
  },
  {
    name: 'InputGroup with a text area',
    render: () => (
      <InputGroup>
        <InputGroup.TextArea placeholder="What happened?" rows={3} aria-label="Note" />
      </InputGroup>
    ),
  },
  {
    name: 'Fieldset with actions',
    render: () => (
      <Fieldset>
        <Fieldset.Legend>Network</Fieldset.Legend>
        <KgxInput defaultValue="192.0.2.10" aria-label="Address" />
        <Fieldset.Actions>
          <KitStepper defaultValue={2} min={0} max={5} aria-label="Retries" />
        </Fieldset.Actions>
      </Fieldset>
    ),
  },
  {
    name: 'NativeSelect parts',
    render: () => (
      <NativeSelect defaultValue="hall" aria-label="Room">
        <NativeSelect.Trigger>
          <NativeSelect.OptGroup label="Inside">
            <NativeSelect.Option value="hall">Hall</NativeSelect.Option>
            <NativeSelect.Option value="attic">Attic</NativeSelect.Option>
          </NativeSelect.OptGroup>
        </NativeSelect.Trigger>
        <NativeSelect.Indicator />
      </NativeSelect>
    ),
  },
  {
    name: 'ColorSlider and swatches',
    render: () => (
      <Stack gapPx={12}>
        <ColorSlider defaultValue="#4b7bec" channel="hue">
          <ColorSlider.Output />
          <ColorSlider.Track>
            <ColorSlider.Thumb />
          </ColorSlider.Track>
        </ColorSlider>
        <ColorSwatchPicker defaultValue="#4b7bec" aria-label="Colour">
          {['#4b7bec', '#eb3b5a'].map((color) => (
            <ColorSwatchPicker.Item key={color} color={color}>
              <ColorSwatchPicker.Swatch />
              <ColorSwatchPicker.Indicator />
            </ColorSwatchPicker.Item>
          ))}
        </ColorSwatchPicker>
      </Stack>
    ),
  },
  {
    name: 'DropZone with the picker of the platform',
    render: () => (
      <DropZone>
        <DropZone.Input accept=".zip" />
      </DropZone>
    ),
  },
  {
    name: 'DropZone parts',
    render: () => (
      <DropZone>
        <DropZone.Area>
          <DropZone.Icon />
          <DropZone.Label>Drop a backup here</DropZone.Label>
          <DropZone.Description>Up to 20 MB</DropZone.Description>
          <DropZone.Trigger>Choose</DropZone.Trigger>
        </DropZone.Area>
        <DropZone.FileList>
          <DropZone.FileItem status="uploading" progress={40}>
            <DropZone.FileFormatIcon format="zip" />
            <DropZone.FileInfo>
              <DropZone.FileName>home.zip</DropZone.FileName>
              <DropZone.FileMeta>8 of 20 MB</DropZone.FileMeta>
              <DropZone.FileProgress value={40}>
                <DropZone.FileProgressTrack>
                  <DropZone.FileProgressFill />
                </DropZone.FileProgressTrack>
              </DropZone.FileProgress>
            </DropZone.FileInfo>
            <DropZone.FileRetryTrigger>Retry</DropZone.FileRetryTrigger>
            <DropZone.FileRemoveTrigger />
          </DropZone.FileItem>
        </DropZone.FileList>
      </DropZone>
    ),
  },
];
