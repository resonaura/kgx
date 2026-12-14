/* SPDX-License-Identifier: Apache-2.0. */
import { useState } from 'react';
import { Flame, Globe, Lock, Mail, Search, ShieldCheck, Sparkles, Upload } from 'lucide-react';
import {
  Button,
  ButtonGroup,
  CellColorPicker,
  CellSelect,
  CellSlider,
  CellSwitch,
  Checkbox,
  CheckboxButtonGroup,
  CheckboxGroup,
  CloseButton,
  DropZone,
  EmojiReactionButton,
  ErrorMessage,
  FieldError,
  Fieldset,
  Form,
  InlineSelect,
  InputGroup,
  InputOTP,
  KgxIcon,
  Label,
  ListBox,
  NativeSelect,
  NumberField,
  NumberStepper,
  Radio,
  RadioButtonGroup,
  RadioGroup,
  RichTextEditor,
  Row,
  Stack,
  Switch,
  SwitchGroup,
  Text,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
} from '@kgx/ui';
import type { Category } from '../types.js';
import { extraFormSpecimens } from './forms-extra.js';

function ToggleGroupSpecimen() {
  const [selected, setSelected] = useState<Set<string>>(() => new Set(['bold']));
  return (
    <Stack gapPx={12}>
      <ToggleButtonGroup
        selectionMode="multiple"
        selectedKeys={selected}
        onSelectionChange={setSelected}
      >
        <ToggleButton id="bold">Bold</ToggleButton>
        <ToggleButton id="italic">Italic</ToggleButton>
        <ToggleButton id="underline">Underline</ToggleButton>
      </ToggleButtonGroup>
      <Text size={12.5} tone="muted">{`Active styles: ${[...selected].join(', ') || 'none'}`}</Text>
    </Stack>
  );
}

function ReactionSpecimen() {
  const [liked, setLiked] = useState(true);
  const [count, setCount] = useState(18);
  return (
    <Row gapPx={10} align="center" wrap>
      <EmojiReactionButton
        aria-label="Trending"
        isSelected={liked}
        onChange={(next) => {
          setLiked(next);
          setCount((n) => (next ? n + 1 : n - 1));
        }}
      >
        <KgxIcon icon={Flame} size={14} />
        <EmojiReactionButton.Count>{count}</EmojiReactionButton.Count>
      </EmojiReactionButton>
      <EmojiReactionButton aria-label="Sparkles" defaultSelected={false}>
        <KgxIcon icon={Sparkles} size={14} />
        <EmojiReactionButton.Count>7</EmojiReactionButton.Count>
      </EmojiReactionButton>
    </Row>
  );
}

export const formsCategory: Category = {
  id: 'forms-controls',
  title: 'Forms & Inputs',
  specimens: [
    {
      name: 'ButtonGroup',
      contract: 'button',
      description:
        'Groups related actions cleanly with optional dividers and shared disabled state.',
      render: () => (
        <Stack gapPx={14}>
          <ButtonGroup variant="outline">
            <Button>Copy</Button>
            <Button>Duplicate</Button>
            <ButtonGroup.Separator />
            <Button variant="danger-soft">Archive</Button>
          </ButtonGroup>
          <ButtonGroup variant="secondary" size="sm">
            <Button>Day</Button>
            <Button>Week</Button>
            <Button>Month</Button>
          </ButtonGroup>
        </Stack>
      ),
    },
    {
      name: 'ToggleButtonGroup',
      contract: 'button',
      description: 'Single or multiple selection toolbar buttons with empty-selection guards.',
      render: () => <ToggleGroupSpecimen />,
    },
    {
      name: 'CloseButton',
      contract: 'button',
      description: 'Compact dismiss trigger honoring button size tokens and accessibility labels.',
      render: () => (
        <Row gapPx={12} align="center">
          <CloseButton size="sm" aria-label="Dismiss small" />
          <CloseButton size="md" aria-label="Dismiss medium" />
          <CloseButton size="lg" aria-label="Dismiss large" />
        </Row>
      ),
    },
    {
      name: 'Form',
      contract: 'input',
      description:
        'Coordinates field validation errors, submission checks, and structured fieldsets.',
      render: () => (
        <Form onSubmit={() => undefined}>
          <TextField name="email" defaultValue="team@kazumigx.org" isRequired>
            <Label>Workspace Email</Label>
            <InputGroup>
              <InputGroup.Prefix>
                <KgxIcon icon={Mail} size={14} />
              </InputGroup.Prefix>
              <InputGroup.Input placeholder="you@company.com" />
            </InputGroup>
          </TextField>
          <Row justify="end">
            <Button type="submit" variant="primary" size="sm">
              Save settings
            </Button>
          </Row>
        </Form>
      ),
    },
    {
      name: 'TextField',
      contract: 'input',
      description:
        'Controlled or uncontrolled input field with integrated label, helper text, and validation.',
      render: () => (
        <Stack gapPx={12}>
          <TextField defaultValue="kazumigx-studio">
            <Label>Project Slug</Label>
            <InputGroup>
              <InputGroup.Input placeholder="Enter project slug" />
            </InputGroup>
          </TextField>
          <TextField isInvalid>
            <Label>API Key</Label>
            <InputGroup>
              <InputGroup.Input placeholder="kgx_live_..." />
            </InputGroup>
            <ErrorMessage>Key prefix must match your environment.</ErrorMessage>
          </TextField>
        </Stack>
      ),
    },
    {
      name: 'InputGroup',
      contract: 'input',
      description: 'Attaches leading and trailing adornments directly inside an input shell.',
      render: () => (
        <Stack gapPx={12}>
          <InputGroup>
            <InputGroup.Prefix>
              <KgxIcon icon={Globe} size={14} />
            </InputGroup.Prefix>
            <InputGroup.Input placeholder="studio.kazumigx" />
            <InputGroup.Suffix>.org</InputGroup.Suffix>
          </InputGroup>
          <InputGroup>
            <InputGroup.Prefix>
              <KgxIcon icon={Search} size={14} />
            </InputGroup.Prefix>
            <InputGroup.Input placeholder="Search workspace tokens..." />
          </InputGroup>
        </Stack>
      ),
    },
    {
      name: 'Fieldset',
      contract: 'input',
      description: 'Groups related form inputs under a legend with field-level error messaging.',
      render: () => (
        <Fieldset>
          <Fieldset.Legend>Domain Security</Fieldset.Legend>
          <Fieldset.Group>
            <InputGroup>
              <InputGroup.Prefix>
                <KgxIcon icon={Lock} size={14} />
              </InputGroup.Prefix>
              <InputGroup.Input defaultValue="app.kazumigx.org" />
            </InputGroup>
            <FieldError>TLS certificates renew automatically every 60 days.</FieldError>
          </Fieldset.Group>
        </Fieldset>
      ),
    },
    {
      name: 'NumberField',
      contract: 'input',
      description:
        'Numeric spinbutton with locale formatting, step clamping, and increment/decrement controls.',
      render: () => (
        <Row gapPx={16} wrap>
          <NumberField defaultValue={24} minValue={1} maxValue={120} />
          <NumberField defaultValue={2500} formatOptions={{ style: 'currency', currency: 'USD' }} />
        </Row>
      ),
    },
    {
      name: 'InputOTP',
      contract: 'input',
      description: 'Segmented verification code input with paste handling and keyboard navigation.',
      render: () => <InputOTP maxLength={6} defaultValue="482" />,
    },
    {
      name: 'CheckboxGroup',
      contract: 'checkbox',
      description: 'Accessible multi-select group coordinating array values and field validation.',
      render: () => (
        <CheckboxGroup aria-label="Notifications" defaultValue={['releases', 'security']}>
          <Label>Notification Channels</Label>
          <Checkbox value="releases">Release notes</Checkbox>
          <Checkbox value="security">Security advisories</Checkbox>
          <Checkbox value="digest">Weekly summary</Checkbox>
        </CheckboxGroup>
      ),
    },
    {
      name: 'RadioGroup',
      contract: 'radio',
      description: 'Mutually exclusive radio options with keyboard arrow traversal.',
      render: () => (
        <RadioGroup aria-label="Deployment region" defaultValue="eu">
          <Label>Deployment Region</Label>
          <Radio value="us">North America</Radio>
          <Radio value="eu">Europe Central</Radio>
          <Radio value="ap">Asia Pacific</Radio>
        </RadioGroup>
      ),
    },
    {
      name: 'SwitchGroup',
      contract: 'switch',
      description: 'Stacked or horizontal toggle switches sharing group label and disabled state.',
      render: () => (
        <SwitchGroup aria-label="Privacy settings">
          <Switch value="tls" defaultSelected>
            Enforce strict TLS
          </Switch>
          <Switch value="audit" defaultSelected>
            Record audit events
          </Switch>
          <Switch value="telemetry">Share anonymous diagnostics</Switch>
        </SwitchGroup>
      ),
    },
    {
      name: 'CheckboxButtonGroup',
      description:
        'Card-styled multi-selection buttons with integrated check indicator and icon slot.',
      render: () => (
        <CheckboxButtonGroup defaultValue={['mon', 'thu']} layout="grid" columns={3}>
          <CheckboxButtonGroup.Item value="mon">
            <CheckboxButtonGroup.Indicator />
            <CheckboxButtonGroup.ItemContent>
              <Text size={13} weight={600}>
                Monday
              </Text>
            </CheckboxButtonGroup.ItemContent>
          </CheckboxButtonGroup.Item>
          <CheckboxButtonGroup.Item value="wed">
            <CheckboxButtonGroup.Indicator />
            <CheckboxButtonGroup.ItemContent>
              <Text size={13} weight={600}>
                Wednesday
              </Text>
            </CheckboxButtonGroup.ItemContent>
          </CheckboxButtonGroup.Item>
          <CheckboxButtonGroup.Item value="thu">
            <CheckboxButtonGroup.Indicator />
            <CheckboxButtonGroup.ItemContent>
              <Text size={13} weight={600}>
                Thursday
              </Text>
            </CheckboxButtonGroup.ItemContent>
          </CheckboxButtonGroup.Item>
        </CheckboxButtonGroup>
      ),
    },
    {
      name: 'RadioButtonGroup',
      description:
        'Card-styled single-selection buttons with radio indicator and rich descriptions.',
      render: () => (
        <RadioButtonGroup defaultValue="pro" layout="grid" columns={2}>
          <RadioButtonGroup.Item value="starter">
            <RadioButtonGroup.Indicator />
            <RadioButtonGroup.ItemIcon>
              <KgxIcon icon={ShieldCheck} size={16} />
            </RadioButtonGroup.ItemIcon>
            <RadioButtonGroup.ItemContent>
              <Text size={13.5} weight={600}>
                Standard
              </Text>
              <Text size={12} tone="muted">
                3 team seats included
              </Text>
            </RadioButtonGroup.ItemContent>
          </RadioButtonGroup.Item>
          <RadioButtonGroup.Item value="pro">
            <RadioButtonGroup.Indicator />
            <RadioButtonGroup.ItemIcon>
              <KgxIcon icon={Sparkles} size={16} />
            </RadioButtonGroup.ItemIcon>
            <RadioButtonGroup.ItemContent>
              <Text size={13.5} weight={600}>
                Pro Studio
              </Text>
              <Text size={12} tone="muted">
                Unlimited themes and nodes
              </Text>
            </RadioButtonGroup.ItemContent>
          </RadioButtonGroup.Item>
        </RadioButtonGroup>
      ),
    },
    {
      name: 'InlineSelect',
      contract: 'select',
      description: 'Compact inline trigger with popover listbox for settings bars and metadata.',
      render: () => (
        <InlineSelect defaultValue="en">
          <InlineSelect.Trigger>
            <InlineSelect.Value placeholder="Language" />
            <InlineSelect.Indicator />
          </InlineSelect.Trigger>
          <InlineSelect.Popover>
            <ListBox
              items={[
                { id: 'en', label: 'English (US)' },
                { id: 'uk', label: 'Ukrainian' },
                { id: 'de', label: 'German' },
              ]}
            />
          </InlineSelect.Popover>
        </InlineSelect>
      ),
    },
    {
      name: 'NativeSelect',
      contract: 'select',
      description: 'Native-backed select field supporting Option and OptGroup children.',
      render: () => (
        <NativeSelect defaultValue="utc">
          <NativeSelect.Option value="utc">UTC (+00:00)</NativeSelect.Option>
          <NativeSelect.Option value="cet">Europe/Berlin (+01:00)</NativeSelect.Option>
          <NativeSelect.Option value="est">America/New_York (-05:00)</NativeSelect.Option>
        </NativeSelect>
      ),
    },
    {
      name: 'EmojiReactionButton',
      description: 'Pill reaction chip combining an icon/symbol trigger and live tabular counter.',
      render: () => <ReactionSpecimen />,
    },
    {
      name: 'NumberStepper',
      description: 'Pill quantity stepper with theme-adaptive minus and plus Lucide controls.',
      render: () => <NumberStepper defaultValue={4} minValue={0} maxValue={25} />,
    },
    {
      name: 'CellSwitch',
      description: 'Settings list row embedding label, status, and Switch control.',
      render: () => (
        <CellSwitch defaultSelected>
          <CellSwitch.Trigger>
            <CellSwitch.Label>Synchronize workspace themes across renderers</CellSwitch.Label>
            <CellSwitch.Control />
          </CellSwitch.Trigger>
        </CellSwitch>
      ),
    },
    {
      name: 'CellSlider',
      description: 'Settings cell pairing Slider track, live output readout, and thumb control.',
      render: () => <CellSlider defaultValue={72} />,
    },
    {
      name: 'CellSelect',
      description: 'Settings row opening a contextual ListBox popover for option selection.',
      render: () => (
        <CellSelect defaultValue="auto">
          <CellSelect.Trigger>
            <CellSelect.Label>Renderer Mode</CellSelect.Label>
            <Row gapPx={6} align="center">
              <CellSelect.Value placeholder="Choose" />
              <CellSelect.Indicator />
            </Row>
          </CellSelect.Trigger>
          <CellSelect.Popover>
            <ListBox
              items={[
                { id: 'auto', label: 'Automatic' },
                { id: 'dom', label: 'DOM' },
                { id: 'wasm', label: 'WebGPU WASM' },
              ]}
            />
          </CellSelect.Popover>
        </CellSelect>
      ),
    },
    {
      name: 'CellColorPicker',
      description: 'Settings row displaying color swatch, hex readout, and popover editor.',
      render: () => (
        <CellColorPicker defaultValue="#2563eb">
          <CellColorPicker.Trigger>
            <CellColorPicker.Label>Primary Accent</CellColorPicker.Label>
            <Row gapPx={8} align="center">
              <CellColorPicker.ValueDisplay />
              <CellColorPicker.Swatch />
            </Row>
          </CellColorPicker.Trigger>
        </CellColorPicker>
      ),
    },
    {
      name: 'DropZone',
      description:
        'Drag-and-drop upload surface with icon, title, constraints, and file selection.',
      render: () => (
        <DropZone>
          <KgxIcon icon={Upload} size={22} />
          <DropZone.Label>Drop design tokens or assets here</DropZone.Label>
          <DropZone.Description>Supports JSON, SVG, and PNG up to 10 MB</DropZone.Description>
        </DropZone>
      ),
    },
    {
      name: 'RichTextEditor',
      description:
        'Formatting toolbar with bold, italic, list, and link controls plus editable content.',
      wide: true,
      render: () => (
        <RichTextEditor defaultValue="Craft interfaces with unified theme contracts across renderers." />
      ),
    },
    ...extraFormSpecimens,
  ],
};
