/* SPDX-License-Identifier: Apache-2.0. */
import { useMemo, useState } from 'react';
import { corners, px, SolidMaterial } from '@kgx/ir';

import { Box, KgxSelect, Row, Text, KgxSwitch, type DesignSource } from '@kgx/ui';

import {
  systemSwatches as swatches,
  systemColor as colorFor,
  mizuAccentSelection as accentSelection,
  type SystemAccent as Accent,
} from '@kgx/theme-mizu';
type Mode = 'light' | 'dark';
type TintSource = 'Accent' | Accent;
function swatchOptions(mode: Mode) {
  return (Object.keys(swatches) as Accent[]).map((value) => ({
    value,
    label: value,
    icon: (
      <Box
        ariaHidden
        style={{
          layout: { width: px(13), height: px(13) },
          corners: corners(6.5, 'round'),
          material: new SolidMaterial(colorFor(value, mode)),
        }}
      />
    ),
  }));
}
export function useStudioAccent(theme: DesignSource, mode: Mode) {
  const [accent, setAccent] = useState<Accent>('Neutral');
  const [enabled, toggle] = useState(false);
  const [tint, setTint] = useState<TintSource>('Accent');
  const windowTint = useMemo(
    () => enabled && (tint === 'Accent' ? true : colorFor(tint, mode)),
    [enabled, tint, mode],
  );
  const selection = useMemo(
    () => accentSelection(theme, accent, theme.id === 'mizu'),
    [theme, accent],
  );
  const options = useMemo(() => swatchOptions(mode), [mode]);
  const control = (
    <>
      <Row align="center" justify="between" gapPx={6}>
        <Text size={11.5} weight={600} tone="muted">
          Accent
        </Text>
        <KgxSelect<Accent>
          aria-label="Accent"
          size="sm"
          value={accent}
          onChange={setAccent}
          options={options}
        />
      </Row>
      <Row align="center" justify="between" gapPx={6}>
        <Text size={11.5} weight={600} tone="muted">
          Tint window background
        </Text>
        <KgxSwitch
          size="sm"
          aria-label="Tint window background"
          checked={enabled}
          onChange={toggle}
        />
      </Row>
      {enabled && (
        <Row align="center" justify="between" gapPx={6}>
          <Text size={11.5} weight={600} tone="muted">
            Tint source
          </Text>
          <KgxSelect<TintSource>
            aria-label="Tint source"
            size="sm"
            value={tint}
            onChange={setTint}
            options={[{ value: 'Accent', label: 'Accent' }, ...options]}
          />
        </Row>
      )}
    </>
  );
  return { selection, control, windowTint };
}
