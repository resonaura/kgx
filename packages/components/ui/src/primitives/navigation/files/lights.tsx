/* SPDX-License-Identifier: Apache-2.0. */
import { windowContract } from '@kgx/contracts';
import {
  colorToken,
  corners,
  GradientMaterial,
  insets,
  px,
  rgba,
  SolidMaterial,
  transparentColor,
} from '@kgx/ir';
import * as React from 'react';
import { useSkin } from '../../../design/skin.js';
import {
  resolveWindowChrome,
  WINDOW_LIGHTS_CLEARANCE,
  type TrafficLightStyle,
  type WindowButtonStyle,
} from '../../../tokens/chrome.js';
import { paintLight } from '../../../tokens/lights.js';
import { useRetroLook } from '../../../tokens/retro.js';
import { useKgxUi } from '../../context.js';
import { Box, Pressable, Row, VectorGraphic } from '../../elements.js';
import { KgxPopover } from '../../feedback.js';
import { GlassRim } from '../../glass-rim.js';
import { useIconOptions } from '../../icons/context.js';
import { KgxIcon } from '../../icons/lucide.js';
import type { IconPackOptions } from '../../icons/types.js';
import { useSay } from '../../provider/language.js';

export interface WindowControlsProps {
  readonly active?: boolean;
  readonly closeOnly?: boolean;
  readonly onClose?: () => void;
  readonly onMinimize?: () => void;
  readonly onZoom?: () => void;
  readonly zoomed?: boolean;
  /**
   * A menu of the zoom button: it opens when the pointer rests on the button, and with the down
   * arrow. It is given what closes it.
   */
  readonly zoomMenu?: (close: () => void) => React.ReactNode;
  /** Optional per-control override for the button style. Defaults to provider `windowChrome`. */
  readonly variant?: WindowButtonStyle;
  /** Optional per-control override for the traffic light look. Defaults to provider `windowChrome`. */
  readonly trafficLightStyle?: TrafficLightStyle;
}

/** The colours are those of the theme, so that a change of its palette reaches them. */
const lights = [
  {
    label: 'Close',
    color: colorToken('hueRed'),
    d: 'M4.6 3.4 7 5.8 9.4 3.4 10.6 4.6 8.2 7 10.6 9.4 9.4 10.6 7 8.2 4.6 10.6 3.4 9.4 5.8 7 3.4 4.6Z',
  },
  { label: 'Minimize', color: colorToken('hueAmber'), d: 'M3.2 6.1H10.8V7.9H3.2Z' },
  { label: 'Zoom', color: colorToken('hueGreen'), d: 'M4 4H9L4 9ZM10 10H5L10 5Z' },
] as const;

const REST_MS = 450;
const LEAVE_MS = 260;

/** Opens the menu of the zoom button after a rest, and closes it when the pointer has left both. */
function ZoomMenu({
  menu,
  children,
}: {
  readonly menu: (close: () => void) => React.ReactNode;
  readonly children: React.ReactElement;
}) {
  const [open, setOpen] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const after = (ms: number, next: boolean): void => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(next), ms);
  };
  React.useEffect(() => () => clearTimeout(timer.current), []);
  const close = (): void => {
    clearTimeout(timer.current);
    setOpen(false);
  };
  return (
    <KgxPopover
      viewportLayer
      bare
      open={open}
      placement="bottom"
      align="start"
      onOpenChange={(next) => !next && close()}
      trigger={
        <Box
          onPointerEnter={() => after(REST_MS, true)}
          onPointerLeave={() => after(LEAVE_MS, false)}
          onPointerDown={close}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowDown') return;
            event.preventDefault();
            setOpen(true);
          }}
          style={{ layout: { flexShrink: 0 } }}
        >
          {children}
        </Box>
      }
    >
      <Box
        onPointerEnter={() => clearTimeout(timer.current)}
        onPointerLeave={() => after(LEAVE_MS, false)}
      >
        {menu(close)}
      </Box>
    </KgxPopover>
  );
}

const aquaInactive = [
  rgba(142, 146, 154, 0.92),
  rgba(176, 180, 188, 0.92),
  rgba(212, 216, 222, 0.92),
  rgba(232, 235, 240, 0.94),
] as const;

export function WindowControls({
  active = true,
  closeOnly = false,
  onClose,
  onMinimize,
  onZoom,
  zoomed = false,
  zoomMenu,
  variant,
  trafficLightStyle,
}: WindowControlsProps) {
  const t = useSay();
  const { viewport, theme, windowChrome } = useKgxUi();
  const retro = useRetroLook();
  const iconOptions = useIconOptions();
  const skin = useSkin(windowContract.name);
  const outlineIconOptions = React.useMemo<IconPackOptions | undefined>(() => {
    const next: Record<string, string | number | boolean> = {};
    if (iconOptions.filled === true) next.filled = false;
    if (iconOptions.variant && iconOptions.variant !== 'outline') next.variant = 'outline';
    if (iconOptions.weight === 'fill' || iconOptions.weight === 'duotone') next.weight = 'regular';
    return Object.keys(next).length > 0 ? next : undefined;
  }, [iconOptions]);
  const chrome = resolveWindowChrome(
    {
      ...windowChrome,
      ...(variant ? { buttons: variant } : {}),
      ...(trafficLightStyle ? { trafficLights: trafficLightStyle } : {}),
    },
    skin.kind('controls') === 'skin',
  );
  const painted = React.useMemo(
    () => lights.map(({ color, ...light }) => ({ ...light, ...paintLight(color, theme) })),
    [theme],
  );
  const [hover, setHover] = React.useState(false);
  const [focused, setFocus] = React.useState(false);
  const [down, press] = React.useState<number>();
  const reveal = hover || focused;
  const actions = [onClose, onMinimize, onZoom];

  if (chrome.buttons === 'classic') {
    const flush = retro?.kind === 'fluent' || retro?.kind === 'acryl' || retro?.kind === 'metro';
    const iconSize =
      retro?.kind === 'classic' ? 10 : retro?.kind === 'luna' || retro?.kind === 'aero' ? 12 : 13;
    const iconStroke =
      retro?.kind === 'classic'
        ? 2
        : retro?.kind === 'luna'
          ? 2.2
          : retro?.kind === 'aero'
            ? 1.8
            : flush
              ? 1.4
              : 1.6;
    const buttons = [
      { action: 'minimize', label: 'Minimize', click: onMinimize, icon: 'minus' as const },
      zoomed
        ? { action: 'restore', label: 'Restore', click: onZoom, icon: 'copy' as const }
        : { action: 'maximize', label: 'Maximize', click: onZoom, icon: 'stop' as const },
      { action: 'close', label: 'Close', click: onClose, icon: 'close' as const },
    ];
    return (
      <Row
        role="group"
        ariaLabel={t('Window controls')}
        dataKind="window-controls-classic"
        gapPx={flush ? 0 : chrome.useSkinControls ? 2 : 4}
        style={{ layout: { flexShrink: 0 } }}
      >
        {buttons.map(({ action, label, click, icon }) => {
          if (closeOnly && action !== 'close') return null;
          const isClose = action === 'close';
          const style = chrome.useSkinControls
            ? skin.with({ action }).style('controls', {
                layout: {
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  padding: insets(0),
                  width: px(26),
                  height: px(22),
                },
                opacity: !click ? 0.5 : active ? 1 : 0.75,
                states: { focus: { border: { width: 1, color: colorToken('focusRing') } } },
              })
            : {
                layout: {
                  display: 'flex' as const,
                  alignItems: 'center' as const,
                  justifyContent: 'center' as const,
                  flexShrink: 0,
                  padding: insets(0),
                  width: px(28),
                  height: px(24),
                },
                corners: corners(6, 'round'),
                material: new SolidMaterial(transparentColor),
                typography: { color: colorToken('textPrimary') },
                border: { width: 0, style: 'none' as const, color: transparentColor },
                opacity: !click ? 0.45 : active ? 1 : 0.7,
                states: {
                  hover: {
                    material: new SolidMaterial(
                      isClose ? rgba(232, 17, 35, 0.9) : colorToken('surfaceHover'),
                    ),
                    textColor: isClose ? rgba(255, 255, 255) : colorToken('textPrimary'),
                  },
                  pressed: {
                    material: new SolidMaterial(
                      isClose ? rgba(200, 14, 30, 0.95) : colorToken('surfaceActive'),
                    ),
                    textColor: isClose ? rgba(255, 255, 255) : colorToken('textPrimary'),
                  },
                  focus: { border: { width: 1, color: colorToken('focusRing') } },
                },
              };
          const button = (
            <Pressable
              key={action}
              ariaLabel={t(label)}
              title={t(label)}
              disabled={!click}
              onActivate={click}
              style={style}
            >
              <KgxIcon
                name={icon}
                size={iconSize}
                strokeWidth={iconStroke}
                iconOptions={
                  action === 'maximize' || action === 'restore' ? outlineIconOptions : undefined
                }
              />
            </Pressable>
          );
          if (zoomMenu === undefined || click !== onZoom || !click) return button;
          return (
            <ZoomMenu key={action} menu={zoomMenu}>
              {button}
            </ZoomMenu>
          );
        })}
      </Row>
    );
  }

  const lightMode = chrome.trafficLights;
  const diameter = lightMode === 'glass' ? 14 : 12;
  const gap = lightMode === 'glass' ? 9 : 8;
  const radius = diameter / 2;

  return (
    <Row
      role="group"
      ariaLabel={t('Window controls')}
      dataKind={`window-controls-${lightMode}`}
      gapPx={gap}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => {
        setHover(false);
        press(undefined);
      }}
      // Smaller lights have the centres of the larger ones, and stay as far from both edges.
      style={{
        layout: {
          flexShrink: 0,
          padding: insets(5, chrome.leading ? WINDOW_LIGHTS_CLEARANCE : 0, 5, (14 - diameter) / 2),
        },
      }}
    >
      {painted.map(
        (
          { label, d, glass, flat, flatBorder, aqua, aquaBorder, aquaGlow, ink, aquaInk },
          index,
        ) => {
          if (closeOnly && index !== 0) return null;
          const enabled = !!actions[index];
          const lit = enabled && (active || reveal);
          const dark = theme.mode === 'dark';

          const material =
            lightMode === 'glass'
              ? new GradientMaterial(
                  (lit
                    ? glass
                    : [
                        rgba(160, 160, 165, 0.55),
                        rgba(142, 142, 148, 0.48),
                        rgba(160, 160, 165, 0.55),
                      ]
                  ).map((color, i) => ({ offset: i * 0.5, color })),
                  180,
                )
              : lightMode === 'flat'
                ? new SolidMaterial(lit ? flat : dark ? rgba(76, 76, 80) : rgba(209, 209, 214))
                : new GradientMaterial(
                    (lit ? aqua : aquaInactive).map((color, i) => ({
                      offset: i === 0 ? 0 : i === 1 ? 0.35 : i === 2 ? 0.72 : 1,
                      color,
                    })),
                    180,
                  );

          const border =
            lightMode === 'glass'
              ? { width: 0, style: 'none' as const, color: transparentColor }
              : lightMode === 'flat'
                ? {
                    width: 0.5,
                    style: 'solid' as const,
                    color: lit
                      ? flatBorder
                      : dark
                        ? rgba(108, 108, 114, 0.55)
                        : rgba(0, 0, 0, 0.16),
                  }
                : {
                    width: 0.75,
                    style: 'solid' as const,
                    color: lit ? aquaBorder : rgba(100, 104, 112, 0.7),
                  };

          const shadows =
            lightMode === 'aqua'
              ? lit
                ? [
                    { offsetX: 0, offsetY: 1, blurRadius: 1.5, color: rgba(0, 0, 0, 0.28) },
                    {
                      offsetX: 0,
                      offsetY: -1.5,
                      blurRadius: 2,
                      color: aquaGlow,
                      inset: true,
                    },
                  ]
                : [{ offsetX: 0, offsetY: 0.5, blurRadius: 1, color: rgba(0, 0, 0, 0.18) }]
              : undefined;

          const button = (
            <Pressable
              key={label}
              ariaLabel={zoomed && index === 2 ? t('Restore') : t(label)}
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
                  width: px(diameter),
                  height: px(diameter),
                  padding: insets(0),
                  flexShrink: 0,
                  overflow: 'hidden',
                },
                material,
                ...(shadows ? { shadows } : {}),
                opacity: down === index ? 0.68 : 1,
                corners: corners(radius, 'round'),
                border,
              }}
            >
              {lightMode === 'aqua' && (
                <Box
                  ariaHidden
                  style={{
                    layout: {
                      position: 'absolute',
                      inset: { top: px(1), left: px(2), right: px(2) },
                      height: px(4.5),
                    },
                    corners: corners(3, 'round'),
                    material: new GradientMaterial(
                      [
                        { offset: 0, color: rgba(255, 255, 255, lit ? 0.92 : 0.72) },
                        { offset: 0.65, color: rgba(255, 255, 255, lit ? 0.28 : 0.18) },
                        { offset: 1, color: rgba(255, 255, 255, 0) },
                      ],
                      180,
                    ),
                    pointerEvents: 'none',
                  }}
                />
              )}
              {reveal && enabled && (
                <VectorGraphic
                  ariaHidden
                  viewWidth={14}
                  viewHeight={14}
                  width={diameter}
                  height={diameter}
                  fill={lightMode === 'aqua' ? aquaInk : ink}
                  paths={[{ d: zoomed && index === 2 ? 'M4 8H8V4ZM10 6H6V10Z' : d }]}
                />
              )}
              {lightMode === 'glass' && !viewport.reducedTransparency && (
                <GlassRim preset="pill" radiusPx={7} continuous={false} opacity={0.76} />
              )}
            </Pressable>
          );
          if (zoomMenu === undefined || index !== 2 || !enabled) return button;
          return (
            <ZoomMenu key={label} menu={zoomMenu}>
              {button}
            </ZoomMenu>
          );
        },
      )}
    </Row>
  );
}
