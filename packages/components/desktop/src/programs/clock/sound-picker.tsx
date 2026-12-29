/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import {
  Box,
  Button,
  KgxIcon,
  Pressable,
  Row,
  ScrollView,
  SegmentedControl,
  Stack,
  Text,
} from '@kgx/ui';
import { Ask } from '../ask.js';
import {
  CHIME_SOUNDS,
  CLASSIC_SOUNDS,
  MELODY_SOUNDS,
  soundOptionOf,
  type ClockSoundPlayer,
} from './sounds.js';
import type { ClockSoundId, ClockSoundOption } from './types.js';
import { useLocalize, useTranslation } from '../../locale/i18n.js';

type SoundPickerTab = 'melody' | 'chime' | 'classic';

function iconForSound(option: ClockSoundOption, playing: boolean) {
  if (option.category === 'action') return 'volume-x' as const;
  if (playing) return 'volume-2' as const;
  if (option.category === 'melody') return 'music' as const;
  if (option.category === 'classic') return 'bell' as const;
  return 'sparkles' as const;
}

function SoundOptionRow({
  option,
  selected,
  playing,
  onSelect,
  onStop,
}: {
  readonly option: ClockSoundOption;
  readonly selected: boolean;
  readonly playing: boolean;
  readonly onSelect: () => void;
  readonly onStop: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const iconName = iconForSound(option, playing);

  return (
    <Row
      align="center"
      justify="between"
      gapPx={8}
      style={{
        layout: { width: pct(100), padding: insets(1, 3) },
        corners: corners(10, 'round'),
        material: selected ? new SolidMaterial(colorToken('selectionHighlight')) : undefined,
      }}
    >
      <Pressable
        ariaLabel={t('Select {name}', { name: option.label })}
        onActivate={onSelect}
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(10),
            flexGrow: 1,
            minWidth: px(0),
            padding: insets(5, 8),
          },
          corners: corners(8, 'round'),
          states: {
            hover: selected
              ? undefined
              : { material: new SolidMaterial(colorToken('selectionHighlight')) },
          },
        }}
      >
        <Box
          style={{
            layout: {
              width: px(26),
              height: px(26),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            },
            corners: corners(8, 'round'),
            material: new SolidMaterial(
              playing || selected ? colorToken('accent', 0.16) : colorToken('surfaceSecondary'),
            ),
          }}
        >
          <KgxIcon
            name={iconName}
            size={14}
            color={playing || selected ? colorToken('accent') : colorToken('textSecondary')}
          />
        </Box>

        <Stack gapPx={1} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
          <Text
            size={13.5}
            weight={selected ? 600 : 500}
            tone={playing ? 'accent' : 'primary'}
            style={{ typography: { truncate: true } }}
          >
            {localize(option.label)}
          </Text>
          <Text size={11.5} tone="secondary" style={{ typography: { truncate: true } }}>
            {playing ? t('Playing…') : localize(option.subtitle)}
          </Text>
        </Stack>

        {selected && !playing && (
          <Box style={{ layout: { flexShrink: 0, padding: insets(0, 4) } }}>
            <KgxIcon name="check" size={15} color={colorToken('accent')} />
          </Box>
        )}
      </Pressable>

      {playing && (
        <Button
          size="sm"
          variant="secondary"
          aria-label={t('Stop {name} preview', { name: option.label })}
          icon={<KgxIcon name="square" size={11} />}
          onClick={onStop}
        />
      )}
    </Row>
  );
}

/**
 * Reusable two-tab sound browser (YuzuOS M4A Melodies + Spring-Reverb Studio Chimes) built
 * strictly from existing KGX UI primitives and theme tokens.
 */
export function SoundPickerPanel({
  value,
  sounds,
  allowStopPlaying = false,
  maxListHeight = 290,
  onSelect,
}: {
  readonly value: ClockSoundId;
  readonly sounds: ClockSoundPlayer;
  readonly allowStopPlaying?: boolean;
  readonly maxListHeight?: number;
  readonly onSelect: (sound: ClockSoundId) => void;
}): React.ReactElement {
  const t = useTranslation();
  const cat = soundOptionOf(value).category;
  const initialTab: SoundPickerTab = cat === 'chime' || cat === 'classic' ? cat : 'melody';
  const [tab, setTab] = React.useState<SoundPickerTab>(initialTab);
  const playing = React.useSyncExternalStore(
    sounds.subscribe,
    sounds.playingSound,
    sounds.playingSound,
  );

  const items: readonly ClockSoundOption[] =
    tab === 'melody' ? MELODY_SOUNDS : tab === 'classic' ? CLASSIC_SOUNDS : CHIME_SOUNDS;

  const choose = (id: ClockSoundId): void => {
    onSelect(id);
    if (id === 'stop-playing' || playing === id) sounds.stop();
    else sounds.preview(id, { full: true });
  };

  return (
    <Stack gapPx={10} style={{ layout: { width: pct(100) } }}>
      <Row justify="center" style={{ layout: { width: pct(100) } }}>
        <SegmentedControl<SoundPickerTab>
          aria-label={t('Sound category')}
          size="sm"
          value={tab}
          items={[
            { value: 'melody', label: t('Melodies ({count})', { count: MELODY_SOUNDS.length }) },
            { value: 'chime', label: t('Studio ({count})', { count: CHIME_SOUNDS.length }) },
            { value: 'classic', label: t('Classic ({count})', { count: CLASSIC_SOUNDS.length }) },
          ]}
          onChange={setTab}
        />
      </Row>

      <ScrollView
        orientation="vertical"
        style={{ layout: { maxHeight: px(maxListHeight), width: pct(100) } }}
      >
        <Stack gapPx={2} style={{ layout: { width: pct(100) } }}>
          {items.map((opt) => (
            <SoundOptionRow
              key={opt.id}
              option={opt}
              selected={value === opt.id}
              playing={playing === opt.id}
              onSelect={() => choose(opt.id)}
              onStop={() => sounds.stop()}
            />
          ))}
        </Stack>
      </ScrollView>

      {allowStopPlaying && (
        <Stack gapPx={6} style={{ layout: { width: pct(100) } }}>
          <Box
            style={{
              layout: { width: pct(100), height: px(1) },
              material: new SolidMaterial(colorToken('separator')),
            }}
          />
          <SoundOptionRow
            option={soundOptionOf('stop-playing')}
            selected={value === 'stop-playing'}
            playing={false}
            onSelect={() => choose('stop-playing')}
            onStop={() => sounds.stop()}
          />
        </Stack>
      )}
    </Stack>
  );
}

/** Modal sound picker sheet for Timers (auto-stops preview on close or Done). */
export function SoundPickerSheet({
  title = 'When Timer Ends',
  value,
  sounds,
  windowHeight,
  allowStopPlaying = true,
  onSelect,
  onClose,
}: {
  readonly title?: string;
  readonly value: ClockSoundId;
  readonly sounds: ClockSoundPlayer;
  readonly windowHeight: number;
  readonly allowStopPlaying?: boolean;
  readonly onSelect: (sound: ClockSoundId) => void;
  readonly onClose: () => void;
}): React.ReactElement {
  const localize = useLocalize();
  const t = useTranslation();
  const finish = (): void => {
    sounds.stop();
    onClose();
  };
  return (
    <Ask
      title={localize(title)}
      confirm={t('Done')}
      width={430}
      within={Math.max(360, windowHeight - 56)}
      onConfirm={finish}
      onClose={finish}
    >
      <SoundPickerPanel
        value={value}
        sounds={sounds}
        allowStopPlaying={allowStopPlaying}
        maxListHeight={Math.max(150, windowHeight - (allowStopPlaying ? 415 : 345))}
        onSelect={onSelect}
      />
    </Ask>
  );
}

/** Compact native disclosure row showing selected sound, category icon, and inline preview toggle. */
export function SoundTriggerButton({
  label,
  value,
  sounds,
  onOpen,
}: {
  readonly label?: string;
  readonly value: ClockSoundId;
  readonly sounds: ClockSoundPlayer;
  readonly onOpen: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const option = soundOptionOf(value);
  const playing = React.useSyncExternalStore(
    sounds.subscribe,
    sounds.playingSound,
    sounds.playingSound,
  );
  const isPlayingThis = playing === value && value !== 'stop-playing';
  const iconName = iconForSound(option, isPlayingThis);

  return (
    <Row align="center" justify="between" gapPx={8} style={{ layout: { width: pct(100) } }}>
      <Pressable
        ariaLabel={t('Choose sound ({name})', { name: localize(option.label) })}
        onActivate={onOpen}
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'between',
            gap: px(10),
            flexGrow: 1,
            minWidth: px(0),
            padding: insets(7, 10),
          },
          corners: corners(10, 'round'),
          border: label ? undefined : { width: 1, style: 'solid', color: colorToken('border') },
          material: label ? undefined : new SolidMaterial(colorToken('surfaceSecondary')),
          states: {
            hover: { material: new SolidMaterial(colorToken('selectionHighlight')) },
          },
        }}
      >
        {localize(label) !== undefined && (
          <Text size={13} weight={500} style={{ layout: { flexShrink: 0 } }}>
            {localize(label)}
          </Text>
        )}
        <Row
          align="center"
          gapPx={6}
          style={{ layout: { minWidth: px(0), flexGrow: label ? 0 : 1 } }}
        >
          <KgxIcon
            name={iconName}
            size={13}
            color={isPlayingThis ? colorToken('accent') : colorToken('textSecondary')}
          />
          <Text
            size={13}
            tone={label ? 'secondary' : 'primary'}
            style={{ typography: { truncate: true } }}
          >
            {localize(option.label)}
          </Text>
          <KgxIcon name="chevron-right" size={14} color={colorToken('textMuted')} />
        </Row>
      </Pressable>

      {value !== 'stop-playing' && (
        <Button
          size="sm"
          variant="secondary"
          aria-label={
            isPlayingThis
              ? t('Stop {name}', { name: option.label })
              : t('Preview {name}', { name: option.label })
          }
          icon={<KgxIcon name={isPlayingThis ? 'square' : 'volume-2'} size={13} />}
          onClick={() => sounds.togglePreview(value)}
        />
      )}
    </Row>
  );
}
