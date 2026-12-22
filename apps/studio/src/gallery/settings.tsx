/* SPDX-License-Identifier: Apache-2.0. */
import { useState } from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import {
  Box,
  Form,
  KgxIcon,
  LabeledContent,
  Picker,
  Pressable,
  Row,
  Section,
  Slider,
  SliderTick,
  Spotlight,
  Stack,
  Text,
  Toggle,
  type SemanticIconName,
} from '@kgx/ui';

const column = { layout: { flexGrow: 1, width: px(170), minWidth: px(148) } };
export const browsers: readonly {
  readonly value: string;
  readonly label: string;
  readonly icon: SemanticIconName;
}[] = [
  { value: 'compass', label: 'Compass.app', icon: 'compass' },
  { value: 'globe', label: 'Globe.app', icon: 'globe' },
  { value: 'panels', label: 'Panels.app', icon: 'panel-left' },
];

export function SettingsDemo() {
  const [stage, setStage] = useState(false);
  return (
    <Form
      formStyle="grouped"
      style={{ layout: { width: pct(100), maxWidth: px(468), gap: px(10) } }}
    >
      <Section header="Dock">
        <Row gapPx={28} wrap style={{ layout: { padding: insets(4, 0) } }}>
          <Box style={column}>
            <Slider
              label="Size"
              in={[0, 1]}
              defaultValue={0.32}
              ticks={[SliderTick(0, 'Small'), SliderTick(1, 'Large')]}
            />
          </Box>
          <Box style={column}>
            <Slider
              label="Magnification"
              in={[0, 1]}
              defaultValue={0.5}
              ticks={[SliderTick(0, 'Off'), SliderTick(0.125, 'Small'), SliderTick(1, 'Large')]}
            />
          </Box>
        </Row>
      </Section>
      <Section>
        <Picker
          label="Dock position on screen"
          defaultSelection="bottom"
          options={[
            { value: 'left', label: 'Left' },
            { value: 'bottom', label: 'Bottom' },
            { value: 'right', label: 'Right' },
          ]}
        />
        <Picker
          label="Minimized window animation"
          defaultSelection="scale"
          options={[
            { value: 'scale', label: 'Scale Effect' },
            { value: 'genie', label: 'Genie Effect' },
          ]}
        />
        <Toggle id="minimize-windows" label="Minimize windows into application icon" />
      </Section>
      <Section>
        <Toggle label="Automatically hide and show the Dock" />
        <Toggle label="Animate opening applications" defaultOn />
        <Toggle label="Show indicators for open applications" defaultOn />
      </Section>
      <Section header="Desktop & Stage Manager">
        <LabeledContent label="Show items">
          <Row align="center" gapPx={14} wrap>
            <Toggle toggleStyle="checkbox" defaultOn label="On Desktop" />
            <Toggle toggleStyle="checkbox" label="In Stage Manager" />
          </Row>
        </LabeledContent>
        <Toggle
          label="Stage Manager"
          isOn={stage}
          onIsOnChange={setStage}
          description="Organize recent windows into a single strip for quick access."
        />
        <Toggle label="Show recent apps in Stage Manager" defaultOn isDisabled={!stage} />
      </Section>
      <Section>
        <Picker label="Default web browser" options={browsers} />
      </Section>
    </Form>
  );
}

const destinations: readonly { readonly name: string; readonly icon: SemanticIconName }[] = [
  { name: 'Applications', icon: 'app-window' },
  { name: 'Files', icon: 'file' },
  { name: 'Actions', icon: 'layers' },
  { name: 'Clipboard', icon: 'clipboard' },
];

export function SpotlightDemo() {
  const [value, setValue] = useState('');
  const [active, setActive] = useState<number | null>(null);
  const [expanded, setExpanded] = useState(true);
  const matches = destinations.filter((d) =>
    d.name.toLowerCase().includes(value.toLowerCase().trim()),
  );
  const choose = (name?: string) => {
    if (name) {
      setValue(name);
      setExpanded(false);
      setActive(null);
    }
  };
  return (
    <Stack align="center" gapPx={10} style={{ layout: { width: pct(100) } }}>
      <Text size={21} weight={500}>
        Where should we begin?
      </Text>
      <Spotlight
        value={value}
        onChange={(v) => {
          setValue(v);
          setActive(null);
          setExpanded(true);
        }}
        onFocus={() => setExpanded(true)}
        onSubmit={() => choose(matches[active ?? 0]?.name)}
        onDismiss={() => {
          setExpanded(false);
          setValue('');
          setActive(null);
        }}
        onKeyDown={(event) => {
          if (event.metaKey && ['1', '2', '3', '4'].includes(event.key)) {
            event.preventDefault();
            choose(destinations[Number(event.key) - 1]?.name);
          }
          if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && matches.length) {
            event.preventDefault();
            setExpanded(true);
            const delta = event.key === 'ArrowDown' ? 1 : -1;
            setActive(
              ((active ?? (delta === 1 ? -1 : 0)) + delta + matches.length) % matches.length,
            );
          }
        }}
        trailing={
          value ? (
            <Pressable
              ariaLabel="Clear search"
              onActivate={() => {
                setValue('');
                setExpanded(true);
                setActive(null);
              }}
            >
              <KgxIcon name="close" size={16} />
            </Pressable>
          ) : (
            <Box ariaHidden style={{ typography: { color: colorToken('textMuted') } }}>
              <KgxIcon name="mic" size={18} />
            </Box>
          )
        }
      >
        {expanded && (
          <Stack gapPx={0}>
            {matches.length === 0 && (
              <Box paddingPx={14}>
                <Text tone="muted">No results</Text>
              </Box>
            )}
            {matches.map((d, i) => (
              <Pressable
                key={d.name}
                ariaLabel={d.name}
                onActivate={() => choose(d.name)}
                onPointerEnter={() => setActive(i)}
                onPointerLeave={() => setActive(null)}
                style={{
                  layout: {
                    display: 'flex',
                    direction: 'row',
                    gap: px(18),
                    alignItems: 'center',
                    height: px(37),
                    padding: insets(0, 18, 0, 14),
                  },
                  corners: corners(16),
                  material: new SolidMaterial(
                    i === active ? colorToken('selectionHighlight') : transparentColor,
                  ),
                  typography: { color: colorToken('textPrimary') },
                  cursor: 'pointer',
                }}
              >
                <KgxIcon name={d.icon} size={18} />
                <Text
                  size={13}
                  weight={500}
                  style={{ layout: { flexGrow: 1 }, typography: { align: 'left' } }}
                >
                  {d.name}
                </Text>
                <Row align="center" gapPx={3}>
                  <KgxIcon name="command" size={12} color={colorToken('textMuted')} />
                  <Text size={13} tone="muted">
                    {destinations.indexOf(d) + 1}
                  </Text>
                </Row>
              </Pressable>
            ))}
          </Stack>
        )}
      </Spotlight>
    </Stack>
  );
}
