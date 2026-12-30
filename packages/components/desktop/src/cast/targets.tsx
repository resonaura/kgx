/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { DeviceIcon, PanelNote, PanelRow, PanelSlider, VolumeIcon } from '@kgx/shell';
import { Box, KgxIcon, Pressable, Row, Spinner, Stack, type SemanticIconName } from '@kgx/ui';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { useTranslation } from '../locale/i18n.js';
import { initialCast, type CastPort } from './session.js';
import type { CastDeviceCategory, Protocol, Purpose, UnifiedCastDevice } from './discovery.js';

const empty = () => initialCast;

export function useCast(port?: CastPort) {
  return React.useSyncExternalStore(
    port?.subscribe ?? (() => () => undefined),
    port?.state ?? empty,
    empty,
  );
}

export const icons: Record<CastDeviceCategory, SemanticIconName> = {
  tv: 'monitor',
  speaker: 'volume-2',
  speaker_group: 'layers',
  soundbar: 'sliders',
  smart_display: 'app-window',
  computer: 'laptop',
  apple_tv: 'hard-drive',
  set_top_box: 'hard-drive',
  generic: 'radio',
};

export function CategorySymbol({
  category,
  size = 15,
}: {
  readonly category: CastDeviceCategory;
  readonly size?: number;
}): React.ReactElement {
  if (category === 'speaker') return <DeviceIcon kind="speaker" size={size} />;
  if (category === 'computer') return <DeviceIcon kind="computer" size={size} />;
  return <KgxIcon name={icons[category]} size={size} />;
}

export function LocalOutputSymbol({ id, name }: { readonly id: string; readonly name: string }) {
  const hay = `${id} ${name}`.toLowerCase();
  if (/headphone|airpod|earbud|headset|наушник/.test(hay)) {
    return <DeviceIcon kind="headphones" size={15} />;
  }
  if (/built-?in|speaker|macbook|internal|динамик/.test(hay)) {
    return <DeviceIcon kind="computer" size={15} />;
  }
  return <VolumeIcon level={60} size={15} />;
}

export type CastPanelProps = { readonly cast: CastPort };

export function RemoteVolume({
  cast,
  device: d,
  purpose,
}: CastPanelProps & { readonly device: UnifiedCastDevice; readonly purpose: Purpose }) {
  const t = useTranslation();
  return (
    <PanelSlider
      label={t('castVolume', { name: d.name })}
      value={Math.round((d.volume ?? 0) * 100)}
      leading={<VolumeIcon level={0} plain size={14} />}
      trailing={<VolumeIcon level={100} size={14} />}
      onChange={(v) => cast.control(d.id, purpose, { action: 'volume', value: v / 100 })}
    />
  );
}

export function Hint({ cast }: CastPanelProps) {
  const t = useTranslation(),
    s = useCast(cast);
  return s.scanning ? (
    <Box style={{ layout: { padding: insets(6, 8) } }}>
      <Spinner size="sm" />
    </Box>
  ) : s.missing.length ? (
    <PanelNote>{t('castBackend', { tools: s.missing.join(', ') })}</PanelNote>
  ) : null;
}

export function TargetRow({
  cast,
  d,
  purpose,
  select,
  active,
}: {
  readonly d: UnifiedCastDevice;
  readonly purpose: Purpose;
  readonly select: (p?: Protocol) => void;
  readonly active: boolean;
} & CastPanelProps) {
  const t = useTranslation();
  const [info, toggle] = React.useState(false);
  const s = useCast(cast);
  const route = d.preferredProtocolFor[purpose];
  const routes = (['airplay', 'cast'] as const).filter(
    (p) => d.endpoints[p]?.[purpose === 'media' ? 'video' : purpose],
  );
  const busy = d.status === 'connecting';
  const label = (p: Protocol) => t(p === 'airplay' ? 'castAir' : 'castGoogle');
  const multi = purpose === 'audio' && d.endpoints.airplay?.buffered === true;
  const multiVisible = multi && s.audio.length > 0;
  const selected = purpose === 'audio' ? s.audio.find((a) => a.id === d.id) : s[purpose];

  const actions = !busy && (multiVisible || routes.length > 1) && (
    <Row gapPx={4} align="center" style={{ layout: { padding: insets(0, 4, 0, 0) } }}>
      {multiVisible && (
        <Pressable
          ariaLabel={t('castMulti', { name: d.name })}
          onActivate={() => cast.audio(d.id, 'airplay', true)}
          style={{
            layout: {
              width: px(18),
              height: px(18),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            },
            corners: corners(9, 'round'),
            material: new SolidMaterial(active ? colorToken('accent') : transparentColor),
            border: {
              width: 1.5,
              style: 'solid',
              color: active ? colorToken('accent') : colorToken('textSecondary', 0.55),
            },
            cursor: 'pointer',
          }}
        >
          {active && (
            <KgxIcon
              name="check"
              size={11}
              strokeWidth={2.6}
              color={colorToken('accentForeground')}
            />
          )}
        </Pressable>
      )}
      {routes.length > 1 && (
        <Pressable
          ariaLabel={t('castInfo', { name: d.name })}
          onActivate={() => toggle(!info)}
          style={{
            layout: {
              width: px(20),
              height: px(20),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            },
            corners: corners(10, 'round'),
            material: new SolidMaterial(transparentColor),
            opacity: info ? 1 : 0.5,
            cursor: 'pointer',
            states: {
              hover: { opacity: 1, material: new SolidMaterial(colorToken('surfaceHover')) },
            },
          }}
        >
          <KgxIcon name="info" size={13} color={colorToken('textSecondary')} />
        </Pressable>
      )}
    </Row>
  );

  return (
    <Stack gapPx={2}>
      <Box
        onSecondaryPress={routes.length > 1 ? () => toggle(!info) : undefined}
        style={{ layout: { width: pct(100) } }}
      >
        <Row gapPx={2} align="center" justify="between" style={{ layout: { width: pct(100) } }}>
          <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
            <PanelRow
              label={d.name}
              on={active}
              symbol={<CategorySymbol category={d.category} size={15} />}
              disabled={busy}
              trailing={busy ? <Spinner size="sm" /> : undefined}
              detail={
                busy
                  ? t('btConnecting')
                  : s.error === d.id
                    ? t('castError')
                    : active && selected && routes.length > 1
                      ? label(selected.protocol)
                      : undefined
              }
              onActivate={() => (active ? cast.stop(purpose, d.id) : select())}
            />
          </Box>
          {actions}
        </Row>
      </Box>
      {info && (
        <Stack gapPx={1} style={{ layout: { padding: insets(0, 0, 2, 16) } }}>
          {route && routes.length > 1 && (
            <PanelNote>
              {`${t('castDefault', { route: label(route) })} · ${t('castAvailable', {
                route: label(routes.find((p) => p !== route) ?? 'cast'),
              })}`}
            </PanelNote>
          )}
          {routes.map((p) => (
            <PanelRow
              key={p}
              label={
                p === route
                  ? t('castDefault', { route: label(p) })
                  : t('castVia', { route: label(p) })
              }
              checked={active && selected?.protocol === p}
              onActivate={() => {
                toggle(false);
                select(p);
              }}
            />
          ))}
        </Stack>
      )}
      {s.error === d.id && s.trouble && (
        <PanelNote>
          {t(s.trouble === 'refused' ? 'castRefused' : 'castGuarded', { name: d.name })}
        </PanelNote>
      )}
      {active && purpose === 'audio' && <RemoteVolume cast={cast} device={d} purpose={purpose} />}
    </Stack>
  );
}
