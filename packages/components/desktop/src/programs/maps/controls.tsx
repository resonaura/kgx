/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import type { MapDepth, MapStage } from '@kgx/maps';
import { ActionMenu, Box, KgxIcon, Pressable, Row, Stack, Text, useKgxUi } from '@kgx/ui';
import { createGlassSurfaceMaterial } from '@kgx/theme-mizu';
import { useTranslation } from '../../locale/i18n.js';
import { useSystemTimeLocale } from '../../locale/system.js';
import { scaleOf } from './format.js';
import type { MapsSession, MapsState } from './session.js';
import { SIGNS } from './signs.js';

const SIDE = 36;

/** Glass that is clear enough for the map and frosted enough for what is written on it. */
function useGlass() {
  const { theme, viewport } = useKgxUi();
  return React.useMemo(
    () =>
      viewport.reducedTransparency
        ? new SolidMaterial(colorToken('surfaceElevated'))
        : createGlassSurfaceMaterial(theme, { variant: 'field', refractionStrength: 8 }),
    [theme, viewport.reducedTransparency],
  );
}

function Pill({ children }: { readonly children: React.ReactNode }): React.ReactElement {
  const material = useGlass();
  return (
    <Stack
      style={{
        layout: { alignItems: 'center', width: px(SIDE), overflow: 'hidden' },
        corners: corners(SIDE / 2, 'round'),
        shadows: [{ offsetX: 0, offsetY: 3, blurRadius: 12, color: colorToken('shadow') }],
        material,
      }}
    >
      {children}
    </Stack>
  );
}

function Knob({
  label,
  keys,
  on,
  action,
  children,
}: {
  readonly label: string;
  readonly keys?: string;
  readonly on?: boolean;
  readonly action: () => void;
  readonly children: React.ReactNode;
}): React.ReactElement {
  return (
    <Pressable
      ariaLabel={label}
      title={label}
      ariaKeyShortcuts={keys}
      ariaPressed={on}
      onActivate={action}
      style={{
        layout: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: px(SIDE),
          height: px(SIDE),
          padding: insets(0),
        },
        corners: corners(SIDE / 2, 'round'),
        states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
      }}
    >
      {children}
    </Pressable>
  );
}

/** Follows the camera without drawing the rest of the program anew. */
function useCamera<T>(stage: MapStage | undefined, read: (stage: MapStage) => T, first: T): T {
  const [value, setValue] = React.useState(first);
  const now = React.useRef(read);
  now.current = read;
  React.useEffect(() => {
    if (!stage) return;
    const look = (): void => setValue(now.current(stage));
    look();
    return stage.subscribe(look);
  }, [stage]);
  return value;
}

const DEPTHS: readonly (readonly [MapDepth, '2D' | '3D' | 'Terrain'])[] = [
  ['2d', '2D'],
  ['3d', '3D'],
  ['terrain', 'Terrain'],
];

export function MapKnobs({
  session,
  state,
  stage,
}: {
  readonly session: MapsSession;
  readonly state: MapsState;
  readonly stage: MapStage | undefined;
}): React.ReactElement {
  const t = useTranslation();
  const [open, setOpen] = React.useState(false);
  const bearing = useCamera(stage, (one) => Math.round(one.camera().bearing), 0);
  const leans = useCamera(stage, (one) => one.camera().pitch > 1, false);
  const ink = colorToken('textPrimary');
  return (
    <Stack
      gapPx={8}
      style={{
        layout: { position: 'absolute', inset: { top: px(10), right: px(12) } },
        pointerEvents: 'auto',
      }}
    >
      <Pill>
        <ActionMenu
          open={open}
          onOpenChange={setOpen}
          aria-label={t('mapLook')}
          items={[
            {
              label: t('Explore'),
              checked: state.ground === 'standard',
              onSelect: () => session.setGround('standard'),
            },
            {
              label: t('Satellite'),
              checked: state.ground === 'satellite',
              onSelect: () => session.setGround('satellite'),
            },
            'separator',
            ...DEPTHS.map(([depth, label]) => ({
              label: t(label),
              checked: state.depth === depth,
              onSelect: () => session.setDepth(depth),
            })),
          ]}
          trigger={
            <Knob label={t('mapLook')} on={open} action={() => setOpen(!open)}>
              <KgxIcon icon={SIGNS.layers} size={18} color={ink} />
            </Knob>
          }
        />
        {session.canLocate && (
          <Knob
            label={t('mapLocate')}
            keys="Meta+L"
            on={state.here !== null}
            action={() => void session.locate()}
          >
            <KgxIcon
              icon={SIGNS.here}
              size={18}
              color={state.here || state.locating ? colorToken('info') : ink}
            />
          </Knob>
        )}
      </Pill>
      <Pill>
        <Knob label={t('mapZoomIn')} keys="Meta+=" action={() => stage?.zoomBy(1, undefined, 280)}>
          <KgxIcon name="plus" size={16} color={ink} />
        </Knob>
        <Knob
          label={t('mapZoomOut')}
          keys="Meta+-"
          action={() => stage?.zoomBy(-1, undefined, 280)}
        >
          <KgxIcon name="minus" size={16} color={ink} />
        </Knob>
      </Pill>
      <Pill>
        <Knob
          label={t('3D')}
          keys="Meta+D"
          on={state.depth !== '2d'}
          action={() => session.setDepth(state.depth === '2d' ? '3d' : '2d')}
        >
          <Text size={12.5} weight={600}>
            {state.depth === '2d' ? '3D' : '2D'}
          </Text>
        </Knob>
      </Pill>
      <Pill>
        <Knob label={t('mapNorth')} keys="Meta+Up" action={() => stage?.straighten()}>
          <Box style={{ transform: { rotateDeg: -bearing } }}>
            <Compass strong={bearing !== 0 || leans} />
          </Box>
        </Knob>
      </Pill>
    </Stack>
  );
}

function Compass({ strong }: { readonly strong: boolean }): React.ReactElement {
  return (
    <Box style={{ layout: { position: 'relative', width: px(24), height: px(24) } }}>
      <Box style={{ layout: { position: 'absolute', inset: insets(0) } }}>
        <KgxIcon
          icon={{
            body: '<path fill="currentColor" d="M12 12H8.4L12 2.6L15.6 12Z"/>',
            width: 24,
            height: 24,
          }}
          size={24}
          color={colorToken('critical')}
        />
      </Box>
      <Box style={{ layout: { position: 'absolute', inset: insets(0) } }}>
        <KgxIcon
          icon={{
            body: '<path fill="currentColor" d="M12 12H15.6L12 21.4L8.4 12Z"/>',
            width: 24,
            height: 24,
          }}
          size={24}
          color={colorToken('textPrimary', strong ? 0.8 : 0.45)}
        />
      </Box>
    </Box>
  );
}

/** How long things are on the map, and who made it. They stand together in the corner. */
export function MapFoot({
  stage,
  state,
  left,
}: {
  readonly stage: MapStage | undefined;
  readonly state: MapsState;
  readonly left: number;
}): React.ReactElement {
  const locale = useSystemTimeLocale();
  // Quantize to displayed label + whole pixel width so panning never triggers 60fps React re-renders.
  const scaleKey = useCamera(
    stage,
    (one) => {
      const m = one.scale();
      if (m <= 0) return '';
      const bar = scaleOf(locale, m, 96);
      return `${Math.round(bar.width)}|${bar.label}`;
    },
    '',
  );
  const scale = React.useMemo(() => {
    if (!scaleKey) return null;
    const sep = scaleKey.indexOf('|');
    if (sep <= 0) return null;
    return { width: Number(scaleKey.slice(0, sep)), label: scaleKey.slice(sep + 1) };
  }, [scaleKey]);
  const material = useGlass();
  const ink = colorToken('textPrimary', 0.78);
  const credit = [
    'OpenFreeMap',
    '© OpenMapTiles',
    '© OpenStreetMap',
    ...(state.ground === 'satellite' ? ['Esri, Maxar'] : []),
    ...(state.ground !== 'satellite' || state.depth === 'terrain' ? ['Mapterhorn'] : []),
    ...(state.ground !== 'satellite' ? ['© Open Waters'] : []),
  ].join(' · ');
  return (
    <Row
      gapPx={10}
      align="center"
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(left + 10), bottom: px(8) },
          height: px(20),
          padding: insets(0, 9),
        },
        corners: corners(10, 'round'),
        material,
        pointerEvents: 'none',
      }}
    >
      {scale && (
        <Row gapPx={5} align="center">
          <Box
            style={{
              layout: { width: px(Math.round(scale.width)), height: px(3) },
              corners: corners(1.5, 'round'),
              material: new SolidMaterial(ink),
            }}
          />
          <Text size={10} weight={600} style={{ typography: { color: ink } }}>
            {scale.label}
          </Text>
        </Row>
      )}
      <Text size={9.5} style={{ typography: { color: ink } }}>
        {credit}
      </Text>
    </Row>
  );
}
