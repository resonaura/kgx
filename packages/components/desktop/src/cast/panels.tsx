/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  Panel,
  PanelHeader,
  PanelLine,
  PanelNote,
  PanelRow,
  PanelSection,
  PanelSlider,
  VolumeIcon,
} from '@kgx/shell';
import {
  Box,
  Button,
  Input,
  KgxIcon,
  Picker,
  Row,
  Section,
  Slider,
  Stack,
  Text,
  Toggle,
} from '@kgx/ui';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import { useLocalize, useTranslation } from '../locale/i18n.js';
import { usePort } from '../view/context.js';
import type { SoundPort } from '../core/ports.js';
import type { AudioFxPort } from '../privacy/ports.js';
import type { SoundInput } from '@kgx/shell';
import { validMedia } from './transport.js';
import {
  CategorySymbol,
  Hint,
  LocalOutputSymbol,
  RemoteVolume,
  TargetRow,
  useCast,
  type CastPanelProps,
} from './targets.js';

export { icons, useCast } from './targets.js';

function ScreenTargets({ cast }: CastPanelProps) {
  const t = useTranslation(),
    s = useCast(cast);
  const screen = s.screen,
    active = s.devices.find((d) => d.id === screen?.id);
  const targets = s.devices.filter((d) => d.capabilities.screenMirror && d !== active);
  return (
    <>
      {active && screen && (
        <Stack gapPx={2}>
          <PanelRow
            label={active.name}
            symbol={<CategorySymbol category={active.category} size={15} />}
            on
            detail={t(screen.protocol === 'airplay' ? 'castAir' : 'castGoogle')}
          />
          <PanelLine />
          {(['mirror', 'extend'] as const).map((mode) => (
            <PanelRow
              key={mode}
              label={t(mode === 'mirror' ? 'castMirror' : 'castExtend')}
              checked={mode === screen.mode}
              onActivate={() => {
                if (mode !== screen.mode)
                  cast.screen(active.id, mode, screen.protocol, screen.optimize);
              }}
            />
          ))}
          <PanelLine />
          {(['builtin', 'receiver'] as const).map((opt) => (
            <PanelRow
              key={opt}
              label={t('castOptimize', {
                name: opt === 'builtin' ? t('castBuiltin') : active.name,
              })}
              checked={opt === screen.optimize}
              onActivate={() => {
                if (opt !== screen.optimize)
                  cast.screen(active.id, screen.mode, screen.protocol, opt);
              }}
            />
          ))}
          <PanelLine />
          <PanelRow
            label={t(screen.mode === 'extend' ? 'castStopExtend' : 'castStop')}
            onActivate={() => cast.stop('screen')}
          />
        </Stack>
      )}
      {targets.length > 0 && <PanelSection>{t('castTargets')}</PanelSection>}
      {targets.map((d) => (
        <TargetRow
          key={d.id}
          d={d}
          purpose="screen"
          cast={cast}
          active={false}
          select={(p) => cast.screen(d.id, 'mirror', p)}
        />
      ))}
      {!targets.length && !screen && !s.scanning && <PanelNote>{t('castEmpty')}</PanelNote>}
      <Hint cast={cast} />
    </>
  );
}

/** macOS-parity Screen Mirroring popover using `@kgx/shell` `Panel` primitives. */
export function MirrorPanel({
  cast,
  settings,
}: CastPanelProps & { readonly settings?: () => void }) {
  const t = useTranslation();
  return (
    <Panel label={t('mirroring')}>
      <PanelHeader title={t('mirroring')} />
      <PanelLine />
      <ScreenTargets cast={cast} />
      {settings && (
        <>
          <PanelLine />
          <PanelRow label={t('castDisplays')} onActivate={settings} />
        </>
      )}
    </Panel>
  );
}

export function AddDisplay({ cast }: CastPanelProps) {
  const t = useTranslation(),
    s = useCast(cast);
  const [show, set] = React.useState(false);
  return (
    <Section>
      <Row justify="between" align="center">
        <Text>{t('castAdd')}</Text>
        <Button size="sm" aria-label={t('castAdd')} onClick={() => set(!show)}>
          <KgxIcon name={show ? 'minus' : 'plus'} size={15} />
        </Button>
      </Row>
      {(show || s.screen) && (
        <Stack gapPx={2}>
          <ScreenTargets cast={cast} />
        </Stack>
      )}
    </Section>
  );
}

export function DemoNetwork({ cast }: CastPanelProps) {
  const t = useTranslation(),
    s = useCast(cast);
  return s.source === 'demo' ? (
    <Section>
      <Toggle
        label={t('castDebug')}
        isOn={!!s.devices.length}
        onIsOnChange={(v) => cast.demoNetwork?.(v)}
      />
      <Toggle
        label={t('castExtra')}
        isOn={s.extraDemo === true}
        onIsOnChange={(v) => cast.toggleExtraDemo?.(v)}
      />
    </Section>
  ) : null;
}

/**
 * macOS-parity unified `Output` list combining Built-in/Wired, Composite Audio Center Groups,
 * and deduplicated AirPlay 2 / Google Cast wireless endpoints with aligned circular `<Disc>` badges.
 */
export function AudioTargets({ cast, sound }: CastPanelProps & { readonly sound: SoundPort }) {
  const t = useTranslation(),
    s = useCast(cast),
    local = usePort(sound),
    translate = useLocalize();
  const localOutputs = local.outputs.filter(
    (o) =>
      !s.devices.some(
        (d) => o.id.startsWith('raop') && (o.id.includes(d.ipAddress) || o.name.includes(d.name)),
      ),
  );
  const wireless = s.devices.filter((d) => d.capabilities.audioOutput);

  return (
    <Stack gapPx={1}>
      <PanelSection>{t('Output')}</PanelSection>
      {localOutputs.map((o) => (
        <PanelRow
          key={o.id}
          label={translate(o.name)}
          on={!!o.selected && !s.audio.length && !s.output}
          symbol={<LocalOutputSymbol id={o.id} name={o.name} />}
          onActivate={() => cast.local(o.id)}
        />
      ))}
      {s.groups.map((g) => (
        <PanelRow
          key={g.id}
          label={g.name}
          on={s.output === g.id}
          symbol={<VolumeIcon level={60} size={15} />}
          onActivate={() => cast.group(g.id)}
        />
      ))}
      {wireless.map((d) => (
        <TargetRow
          key={d.id}
          cast={cast}
          d={d}
          purpose="audio"
          select={(p) => cast.audio(d.id, p)}
          active={s.audio.some((a) => a.id === d.id)}
        />
      ))}
      <Hint cast={cast} />
    </Stack>
  );
}

export function MediaControls({ cast }: CastPanelProps) {
  const t = useTranslation(),
    s = useCast(cast),
    m = s.media,
    d = s.devices.find((d) => d.id === m?.id);
  if (!m || !d) return null;
  return (
    <Stack gapPx={6} style={{ layout: { padding: insets(4, 8) } }}>
      <Text weight={600} size={12.5}>
        {m.media?.title}
      </Text>
      <Row gapPx={6}>
        <Button
          size="sm"
          onClick={() => cast.control(m.id, 'media', { action: m.playing ? 'pause' : 'play' })}
        >
          {t(m.playing ? 'castPause' : 'castPlay')}
        </Button>
        <Button size="sm" onClick={() => cast.stop('media')}>
          {t('castEnd')}
        </Button>
      </Row>
      <Slider
        label={t('castSeek')}
        min={0}
        max={m.media?.duration ?? Math.max(m.position, 300)}
        value={m.position}
        onChange={(value) => cast.control(m.id, 'media', { action: 'seek', value })}
      />
      <RemoteVolume cast={cast} device={d} purpose="media" />
    </Stack>
  );
}

const NO_INPUTS: readonly SoundInput[] = [];
const NO_SUBSCRIBE = (): (() => void) => () => undefined;

function AudioInputs({
  sound,
  audioFx,
  inputs,
}: {
  readonly sound: SoundPort;
  readonly audioFx?: AudioFxPort;
  readonly inputs: readonly SoundInput[];
}) {
  const t = useTranslation();
  const translate = useLocalize();
  const getDevices = React.useCallback(() => audioFx?.state().devices ?? NO_INPUTS, [audioFx]);
  const fxDevices = React.useSyncExternalStore(
    audioFx ? audioFx.subscribe : NO_SUBSCRIBE,
    getDevices,
    getDevices,
  );
  const list: readonly SoundInput[] = inputs.length > 0 ? inputs : fxDevices;
  return (
    <Stack gapPx={1}>
      <PanelSection>{t('Input')}</PanelSection>
      {list.length === 0 && <PanelNote>{t('No input devices')}</PanelNote>}
      {list.map((input) => (
        <PanelRow
          key={input.id}
          label={translate(input.name)}
          on={input.selected === true}
          symbol={<KgxIcon name={input.kind === 'builtin' ? 'laptop' : 'mic'} size={15} />}
          onActivate={() => {
            sound.selectInput?.(input.id);
            audioFx?.selectDevice(input.id);
          }}
        />
      ))}
    </Stack>
  );
}

/**
 * 1:1 macOS Menu Bar `Sound` popover reusing `@kgx/shell` `Panel`, `PanelHeader`, `PanelSlider`
 * with leading/trailing `VolumeIcon` speakers, `PanelLine`, and unified `Output` list.
 */
export function SoundRoutes({
  cast,
  sound,
  audioFx,
  diagnostic = false,
  settings,
}: CastPanelProps & {
  readonly sound: SoundPort;
  readonly audioFx?: AudioFxPort;
  readonly diagnostic?: boolean;
  readonly settings?: () => void;
}) {
  const t = useTranslation(),
    local = usePort(sound);
  const s = useCast(cast);
  return (
    <Panel label={t('Sound')}>
      <PanelHeader title={t('Sound')} />
      <PanelSlider
        label={t('volume')}
        value={local.muted ? 0 : local.volume}
        disabled={!local.available && s.devices.length === 0}
        leading={<VolumeIcon level={0} plain size={16} />}
        trailing={<VolumeIcon level={100} size={16} />}
        onChange={(v) => {
          if (v && local.muted) sound.mute(false);
          sound.setVolume(v);
        }}
      />
      <PanelLine />
      {s.media && (
        <>
          <MediaControls cast={cast} />
          <PanelLine />
        </>
      )}
      <Box style={{ layout: { maxHeight: px(diagnostic ? 520 : 380), overflow: 'auto' } }}>
        <AudioTargets cast={cast} sound={sound} />
        {diagnostic && (
          <>
            <PanelLine />
            <AudioInputs sound={sound} audioFx={audioFx} inputs={local.inputs ?? []} />
          </>
        )}
      </Box>
      {settings && (
        <>
          <PanelLine />
          <PanelRow label={t('Sound Settings…')} onActivate={settings} />
        </>
      )}
    </Panel>
  );
}

export function SendMedia({ cast }: CastPanelProps) {
  const t = useTranslation(),
    s = useCast(cast);
  const [url, set] = React.useState(''),
    [id, choose] = React.useState('');
  const item = { title: validMedia({ url, title: '' }) ? new URL(url).hostname : '', url };
  const options = s.devices
    .filter((d) => d.capabilities.mediaUrlCast)
    .map((d) => ({ label: d.name, value: d.id }));
  const selected = options.find((x) => x.value === id) ?? options[0];
  return (
    <Section header={t('castSend')}>
      <Input aria-label={t('castUrl')} placeholder={t('castUrl')} value={url} onChange={set} />
      {selected && (
        <Picker
          label={t('Output')}
          options={options}
          selection={selected.value}
          onSelectionChange={choose}
        />
      )}
      <Button
        disabled={!selected || !item.title}
        onClick={() => cast.castMedia(selected.value, item)}
      >
        {t('castSend')}
      </Button>
      <MediaControls cast={cast} />
    </Section>
  );
}

export function MirrorSymbol({ active }: { readonly active: boolean }) {
  return (
    <Box
      dataKind={active ? 'cast-active' : 'cast-idle'}
      style={{
        layout: {
          width: px(29),
          height: px(22),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        },
        corners: corners(7, 'round'),
        material: active ? new SolidMaterial(colorToken('accent')) : undefined,
      }}
    >
      <KgxIcon name="copy" size={16} color={active ? colorToken('accentForeground') : undefined} />
    </Box>
  );
}
