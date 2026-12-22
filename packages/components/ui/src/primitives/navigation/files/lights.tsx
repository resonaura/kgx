/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { GradientMaterial, corners, insets, px, rgba, transparentColor } from '@kgx/ir';
import { Pressable, Row, VectorGraphic } from '../../elements.js';
import { GlassRim } from '../../glass-rim.js';
import { useKgxUi } from '../../context.js';

export interface WindowControlsProps {
  readonly active?: boolean;
  readonly onClose?: () => void;
  readonly onMinimize?: () => void;
  readonly onZoom?: () => void;
  readonly zoomed?: boolean;
}

const lights = [
  {
    label: 'Close',
    paint: [rgba(255, 118, 104), rgba(241, 65, 55), rgba(255, 112, 96)],
    ink: '#770c04',
    d: 'M4.6 3.4 7 5.8 9.4 3.4 10.6 4.6 8.2 7 10.6 9.4 9.4 10.6 7 8.2 4.6 10.6 3.4 9.4 5.8 7 3.4 4.6Z',
  },
  {
    label: 'Minimize',
    paint: [rgba(255, 207, 59), rgba(253, 177, 0), rgba(255, 216, 36)],
    ink: '#8e4600',
    d: 'M3.2 6.1H10.8V7.9H3.2Z',
  },
  {
    label: 'Zoom',
    paint: [rgba(63, 214, 48), rgba(2, 175, 4), rgba(61, 226, 31)],
    ink: '#045c00',
    d: 'M4 4H9L4 9ZM10 10H5L10 5Z',
  },
] as const;

export function WindowControls({
  active = true,
  onClose,
  onMinimize,
  onZoom,
  zoomed = false,
}: WindowControlsProps) {
  const { viewport } = useKgxUi();
  const [hover, setHover] = React.useState(false);
  const [focused, setFocus] = React.useState(false);
  const [down, press] = React.useState<number>();
  const reveal = hover || focused;
  const actions = [onClose, onMinimize, onZoom];
  return (
    <Row
      role="group"
      ariaLabel="Window controls"
      gapPx={9}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => {
        setHover(false);
        press(undefined);
      }}
      style={{ layout: { flexShrink: 0, padding: insets(5, 0) } }}
    >
      {lights.map(({ label, paint, ink, d }, index) => {
        const enabled = !!actions[index];
        const shades =
          enabled && (active || reveal)
            ? paint
            : [rgba(160, 160, 165, 0.55), rgba(142, 142, 148, 0.48), rgba(160, 160, 165, 0.55)];
        return (
          <Pressable
            key={label}
            ariaLabel={zoomed && index === 2 ? 'Restore' : label}
            disabled={!enabled}
            onActivate={actions[index]}
            onFocus={() => setFocus(true)}
            onBlur={() => {
              setFocus(false);
              press(undefined);
            }}
            onPointerDown={() => press(index)}
            onPointerUp={() => press(undefined)}
            onPointerLeave={() => press(undefined)}
            style={{
              layout: {
                display: 'flex',
                position: 'relative',
                alignItems: 'center',
                justifyContent: 'center',
                width: px(14),
                height: px(14),
                padding: insets(0),
                flexShrink: 0,
              },
              material: new GradientMaterial(
                shades.map((color, i) => ({ offset: i * 0.5, color })),
                180,
              ),
              opacity: down === index ? 0.68 : 1,
              corners: corners(7, 'round'),
              border: { width: 0, style: 'none', color: transparentColor },
            }}
          >
            {reveal && enabled && (
              <VectorGraphic
                ariaHidden
                viewWidth={14}
                viewHeight={14}
                width={14}
                height={14}
                fill={ink}
                paths={[{ d: zoomed && index === 2 ? 'M4 8H8V4ZM10 6H6V10Z' : d }]}
              />
            )}
            {!viewport.reducedTransparency && (
              <GlassRim preset="pill" radiusPx={7} continuous={false} opacity={0.76} />
            )}
          </Pressable>
        );
      })}
    </Row>
  );
}
