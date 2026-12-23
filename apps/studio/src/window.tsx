/* SPDX-License-Identifier: Apache-2.0. */
import { px } from '@kgx/ir';
import {
  Box,
  KgxSelect,
  Row,
  Stack,
  Text,
  type TrafficLightStyle,
  type WindowButtonPlacement,
  type WindowButtonStyle,
  type WindowChromeSettings,
} from '@kgx/ui';

const buttonStyleOptions: readonly { readonly value: WindowButtonStyle; readonly label: string }[] =
  [
    { value: 'theme', label: 'Theme' },
    { value: 'traffic-lights', label: 'Traffic lights' },
    { value: 'classic', label: 'Standard' },
  ];

const trafficLightOptions: readonly {
  readonly value: TrafficLightStyle;
  readonly label: string;
}[] = [
  { value: 'glass', label: 'Glass' },
  { value: 'flat', label: 'Flat' },
  { value: 'aqua', label: 'Aqua' },
];

const placementOptions: readonly {
  readonly value: WindowButtonPlacement;
  readonly label: string;
}[] = [
  { value: 'theme', label: 'Theme' },
  { value: 'leading', label: 'Left' },
  { value: 'trailing', label: 'Right' },
];

export function WindowChromeControls({
  value,
  onChange,
}: {
  readonly value: WindowChromeSettings;
  readonly onChange: (next: WindowChromeSettings) => void;
}) {
  const buttons = value.buttons ?? 'theme';
  const trafficLights = value.trafficLights ?? 'glass';
  const placement = value.placement ?? 'theme';
  const update = (patch: Partial<WindowChromeSettings>) => onChange({ ...value, ...patch });

  return (
    <Stack gapPx={10} align="stretch">
      <Text size={12} weight={600} tone="muted">
        Window
      </Text>
      <Row align="center" justify="between" gapPx={6}>
        <Text size={11.5} weight={600} tone="muted">
          Controls
        </Text>
        <Box style={{ layout: { width: px(124) } }}>
          <KgxSelect<WindowButtonStyle>
            aria-label="Window controls style"
            value={buttons}
            options={buttonStyleOptions}
            onChange={(next) => update({ buttons: next })}
          />
        </Box>
      </Row>
      {buttons !== 'classic' ? (
        <Row align="center" justify="between" gapPx={6}>
          <Text size={11.5} weight={600} tone="muted">
            Lights
          </Text>
          <Box style={{ layout: { width: px(110) } }}>
            <KgxSelect<TrafficLightStyle>
              aria-label="Traffic light style"
              value={trafficLights}
              options={trafficLightOptions}
              onChange={(next) => update({ trafficLights: next })}
            />
          </Box>
        </Row>
      ) : null}
      <Row align="center" justify="between" gapPx={6}>
        <Text size={11.5} weight={600} tone="muted">
          Position
        </Text>
        <Box style={{ layout: { width: px(110) } }}>
          <KgxSelect<WindowButtonPlacement>
            aria-label="Window controls position"
            value={placement}
            options={placementOptions}
            onChange={(next) => update({ placement: next })}
          />
        </Box>
      </Row>
    </Stack>
  );
}
