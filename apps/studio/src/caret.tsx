/* SPDX-License-Identifier: Apache-2.0. */
import {
  DEFAULT_CARET_STYLE,
  px,
  type CaretAnimation,
  type CaretStyleSpec,
  type CaretVariant,
} from '@kgx/ir';
import { Box, KgxSelect, KgxSlider, Row, Stack, Text } from '@kgx/ui';

const caretStyleOptions: readonly { readonly value: CaretVariant; readonly label: string }[] = [
  { value: 'plain', label: 'Plain' },
  { value: 'glow', label: 'Glow' },
  { value: 'prismatic', label: 'Prismatic' },
];
const caretAnimationOptions: readonly { readonly value: CaretAnimation; readonly label: string }[] =
  [
    { value: 'pulse', label: 'Pulse' },
    { value: 'blink', label: 'Blink' },
    { value: 'steady', label: 'Steady' },
  ];

export function CaretControls({
  value,
  onChange,
}: {
  readonly value: CaretStyleSpec;
  readonly onChange: (next: CaretStyleSpec) => void;
}) {
  const caretVariant = value.variant ?? DEFAULT_CARET_STYLE.variant;
  const caretAnimation = value.animation ?? DEFAULT_CARET_STYLE.animation;
  const caretWidth = value.width ?? DEFAULT_CARET_STYLE.width;
  const caretRadius = Math.min(value.radius ?? caretWidth / 2, caretWidth / 2);
  const caretGlow = value.glowIntensity ?? DEFAULT_CARET_STYLE.glowIntensity;
  const caretCycle = value.cycleMs ?? DEFAULT_CARET_STYLE.cycleMs;
  const updateCaret = (patch: Partial<CaretStyleSpec>) => onChange({ ...value, ...patch });

  return (
    <Stack gapPx={10} align="stretch">
      <Text size={12} weight={600} tone="muted">
        Caret
      </Text>
      <Row align="center" justify="between" gapPx={6}>
        <Text size={11.5} weight={600} tone="muted">
          Caret
        </Text>
        <Box style={{ layout: { width: px(124) } }}>
          <KgxSelect<CaretVariant>
            aria-label="Caret style"
            value={caretVariant}
            options={caretStyleOptions}
            onChange={(next) => updateCaret({ variant: next })}
          />
        </Box>
      </Row>
      <Row align="center" justify="between" gapPx={6}>
        <Text size={11.5} weight={600} tone="muted">
          Caret motion
        </Text>
        <Box style={{ layout: { width: px(110) } }}>
          <KgxSelect<CaretAnimation>
            aria-label="Caret animation"
            value={caretAnimation}
            options={caretAnimationOptions}
            onChange={(next) => updateCaret({ animation: next })}
          />
        </Box>
      </Row>
      <Row align="center" justify="between" gapPx={6}>
        <Text size={11.5} weight={600} tone="muted">
          Width
        </Text>
        <Box style={{ layout: { width: px(110) } }}>
          <KgxSlider
            aria-label="Caret width"
            min={1}
            max={6}
            step={0.5}
            value={caretWidth}
            onChange={(next) => updateCaret({ width: next })}
          />
        </Box>
        <Text mono size={11.5} tone="muted">{`${caretWidth}px`}</Text>
      </Row>
      <Row align="center" justify="between" gapPx={6}>
        <Text size={11.5} weight={600} tone="muted">
          Radius
        </Text>
        <Box style={{ layout: { width: px(110) } }}>
          <KgxSlider
            aria-label="Caret radius"
            min={0}
            max={caretWidth / 2}
            step={0.25}
            value={caretRadius}
            onChange={(next) => updateCaret({ radius: next })}
          />
        </Box>
        <Text mono size={11.5} tone="muted">{`${caretRadius}px`}</Text>
      </Row>
      {caretVariant !== 'plain' ? (
        <Row align="center" justify="between" gapPx={6}>
          <Text size={11.5} weight={600} tone="muted">
            Glow
          </Text>
          <Box style={{ layout: { width: px(110) } }}>
            <KgxSlider
              aria-label="Caret glow"
              min={0}
              max={1.5}
              step={0.05}
              value={caretGlow}
              onChange={(next) => updateCaret({ glowIntensity: next })}
            />
          </Box>
          <Text mono size={11.5} tone="muted">
            {caretGlow.toFixed(2)}
          </Text>
        </Row>
      ) : null}
      {caretVariant === 'prismatic' ? (
        <Row align="center" justify="between" gapPx={6}>
          <Text size={11.5} weight={600} tone="muted">
            Cycle
          </Text>
          <Box style={{ layout: { width: px(110) } }}>
            <KgxSlider
              aria-label="Caret cycle"
              min={800}
              max={6000}
              step={100}
              value={caretCycle}
              onChange={(next) => updateCaret({ cycleMs: next })}
            />
          </Box>
          <Text mono size={11.5} tone="muted">{`${caretCycle}ms`}</Text>
        </Row>
      ) : null}
    </Stack>
  );
}
