/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, pct, px, SolidMaterial } from '@kgx/ir';
import { Box } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { useViewingUnit } from './item.js';
import { RemoteText } from './text.js';
import { RemoteButton } from './tile.js';

export interface RemoteStepperProps {
  readonly id?: string;
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step?: number;
  readonly format?: (value: number) => string;
  readonly disabled?: boolean;
  readonly lessLabel: string;
  readonly moreLabel: string;
  /** Each step, as fast as the person presses. Whoever sends it on may join a few into one. */
  readonly onChange: (value: number) => void;
}

/** A value that is changed step by step with two buttons, which can be held. */
export function RemoteStepper({
  id,
  label,
  value,
  min,
  max,
  step = 1,
  format = String,
  disabled = false,
  lessLabel,
  moreLabel,
  onChange,
}: RemoteStepperProps): React.ReactElement {
  const unit = useViewingUnit();
  // A held button is faster than the answer to its last step.
  const [own, setOwn] = React.useState<number>();
  const shown = own ?? value;
  const latest = React.useRef(shown);
  latest.current = shown;
  React.useEffect(() => setOwn(undefined), [value]);
  const by = (direction: 1 | -1) => () => {
    const steps = Math.round((latest.current - min) / step) + direction;
    const next = Math.min(max, Math.max(min, Number((min + steps * step).toFixed(6))));
    if (next === latest.current) return;
    latest.current = next;
    setOwn(next);
    onChange(next);
  };
  const part = max > min ? (shown - min) / (max - min) : 0;
  return (
    <Box
      id={id}
      role="spinbutton"
      ariaLabel={label}
      ariaValueMin={min}
      ariaValueMax={max}
      ariaValueNow={shown}
      style={{ layout: { display: 'flex', direction: 'column', gap: px(8 * unit) } }}
    >
      <Box style={{ layout: { display: 'flex', direction: 'row', justifyContent: 'between' } }}>
        <RemoteText size={13} color={colorToken('textSecondary')}>
          {label}
        </RemoteText>
        <RemoteText size={13} weight={600}>
          {format(shown)}
        </RemoteText>
      </Box>
      <Box
        style={{
          layout: { display: 'flex', direction: 'row', alignItems: 'center', gap: px(12 * unit) },
        }}
      >
        <RemoteButton
          id={id && `${id}-less`}
          label={lessLabel}
          iconOnly
          repeats
          // One at its end keeps the focus, or a held button would throw it to the other side.
          disabled={disabled}
          icon={(size) => <KgxIcon name="minus" size={size} />}
          onPress={by(-1)}
        />
        <Box
          style={{
            layout: { flexGrow: 1, height: px(6 * unit), overflow: 'hidden' },
            corners: corners(3 * unit, 'round'),
            material: new SolidMaterial(colorToken('controlFillActive')),
          }}
        >
          <Box
            style={{
              layout: { width: pct(Math.round(part * 1000) / 10), height: pct(100) },
              corners: corners(3 * unit, 'round'),
              material: new SolidMaterial(colorToken('controlAccent')),
            }}
          />
        </Box>
        <RemoteButton
          id={id && `${id}-more`}
          label={moreLabel}
          iconOnly
          repeats
          disabled={disabled}
          icon={(size) => <KgxIcon name="plus" size={size} />}
          onPress={by(1)}
        />
      </Box>
    </Box>
  );
}
