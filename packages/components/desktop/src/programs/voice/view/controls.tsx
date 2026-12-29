/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, KgxIcon, KgxPopover, Pressable, Row, Slider, Stack, Text, Toggle } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { formatSystemNumber, useSystemTimeLocale } from '../../../locale/system.js';
import { Tool } from '../../tools.js';
import { SIGNS } from '../icons.js';
import { PLAIN, type Recording } from '../library/types.js';
import { clockOf } from '../library/view.js';
import type { VoiceSession } from '../session.js';
import { useFrames, useLook, usePlace } from './drawing.js';

const RED = colorToken('hueRed');

/** The time at the red line, to a hundredth of a second. */
export function Clock({ session }: { readonly session: VoiceSession }): React.ReactElement {
  const { taking, playing } = useLook(session);
  usePlace(session);
  const [, again] = React.useReducer((count: number) => count + 1, 0);
  useFrames(playing || taking === 'yes', again, 33);
  return (
    <Text
      size={38}
      weight={600}
      role="timer"
      style={{ typography: { tabularNums: true, lineHeight: 1.15, align: 'center' } }}
    >
      {clockOf(session.at())}
    </Text>
  );
}

function Options({
  session,
  recording,
}: {
  readonly session: VoiceSession;
  readonly recording: Recording;
}): React.ReactElement {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const { speed, skip, enhance } = recording.listening;
  const plain = speed === PLAIN.speed && !skip && !enhance;
  return (
    <Stack gapPx={12} style={{ layout: { width: px(272), padding: insets(6) } }}>
      <Row justify="between" align="center">
        <Text size={13} weight={700}>
          {t('Options')}
        </Text>
        <Pressable
          disabled={plain}
          onActivate={() => session.listen(PLAIN)}
          style={{ layout: { padding: insets(2, 4) }, opacity: plain ? 0.35 : 1 }}
        >
          <Text size={12} weight={500} style={{ typography: { color: colorToken('accent') } }}>
            {t('Reset')}
          </Text>
        </Pressable>
      </Row>
      <Slider
        label={`${t('Playback Speed')} · ${formatSystemNumber(system, speed)}×`}
        min={0.5}
        max={2}
        step={0.25}
        value={speed}
        onChange={(next) => session.listen({ speed: next })}
      />
      <Toggle
        label={t('Skip Silence')}
        isOn={skip}
        onIsOnChange={(on) => session.listen({ skip: on })}
      />
      <Toggle
        label={t('Enhance Recording')}
        isOn={enhance}
        onIsOnChange={(on) => session.listen({ enhance: on })}
      />
    </Stack>
  );
}

export function OptionsTool({
  session,
  recording,
}: {
  readonly session: VoiceSession;
  readonly recording: Recording;
}): React.ReactElement {
  const t = useTranslation();
  const [open, setOpen] = React.useState(false);
  const { speed, skip, enhance } = recording.listening;
  return (
    <KgxPopover
      viewportLayer
      open={open}
      onOpenChange={setOpen}
      placement="top"
      align="start"
      trigger={
        <Tool
          label={t('Playback Options')}
          on={open || speed !== 1 || skip || enhance}
          icon={SIGNS.options}
          action={() => setOpen(!open)}
        />
      }
    >
      <Options session={session} recording={recording} />
    </KgxPopover>
  );
}

/** Back, play and forward. */
export function Transport({ session }: { readonly session: VoiceSession }): React.ReactElement {
  const t = useTranslation();
  const { tape, taking, playing } = useLook(session);
  const able = tape !== null && tape.length > 0 && taking !== 'yes';
  const button = (
    label: string,
    icon: (typeof SIGNS)[keyof typeof SIGNS],
    size: number,
    action: () => void,
    keys?: string,
  ): React.ReactElement => (
    <Pressable
      ariaLabel={label}
      title={label}
      ariaKeyShortcuts={keys}
      disabled={!able}
      onActivate={action}
      style={{
        layout: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: px(46),
          height: px(46),
        },
        corners: corners(23, 'round'),
        material: new SolidMaterial(transparentColor),
        opacity: able ? 1 : 0.3,
        states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.07)) } },
      }}
    >
      <KgxIcon icon={icon} size={size} />
    </Pressable>
  );
  return (
    <Row gapPx={14} align="center" justify="center">
      {button(t('Jump Backward 15s'), SIGNS.back, 29, () => session.skip(-15))}
      {button(
        t(playing ? 'Pause' : 'Play'),
        playing ? SIGNS.pause : SIGNS.play,
        29,
        () => session.toggle(),
        'Space',
      )}
      {button(t('Jump Forward 15s'), SIGNS.forward, 29, () => session.skip(15))}
    </Row>
  );
}

function Wide({
  label,
  red = false,
  onPress,
  children,
}: {
  readonly label: string;
  readonly red?: boolean;
  readonly onPress: () => void;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Pressable
      ariaLabel={label}
      onActivate={onPress}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: px(7),
          height: px(40),
          minWidth: px(108),
          padding: insets(0, 18),
          flexShrink: 0,
        },
        corners: corners(20, 'round'),
        material: new SolidMaterial(
          red ? colorToken('hueRed', 0.14) : colorToken('textPrimary', 0.08),
        ),
        states: {
          hover: {
            material: new SolidMaterial(
              red ? colorToken('hueRed', 0.22) : colorToken('textPrimary', 0.13),
            ),
          },
        },
      }}
    >
      {children}
      <Text
        size={13.5}
        weight={600}
        style={{ typography: { color: red ? RED : colorToken('textPrimary') } }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const Dot = (): React.ReactElement => (
  <Box
    ariaHidden
    style={{
      layout: { width: px(12), height: px(12), flexShrink: 0 },
      corners: corners(6, 'round'),
      material: new SolidMaterial(RED),
    }}
  />
);

/** The round red button; it becomes a square while it records, as everywhere. */
export function RecordButton({ session }: { readonly session: VoiceSession }): React.ReactElement {
  const t = useTranslation();
  const { taking } = useLook(session);
  const on = taking === 'yes';
  const label = t(on ? 'Stop Recording' : 'New Recording');
  return (
    <Pressable
      ariaLabel={label}
      title={label}
      onActivate={() => void (on ? session.done() : session.record())}
      style={{
        layout: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: px(54),
          height: px(54),
          flexShrink: 0,
        },
        corners: corners(27, 'round'),
        material: new SolidMaterial(transparentColor),
        border: { width: 2.5, style: 'solid', color: colorToken('textPrimary', 0.28) },
        states: {
          hover: { border: { width: 2.5, style: 'solid', color: colorToken('textPrimary', 0.45) } },
        },
      }}
    >
      <Box
        style={{
          layout: { width: px(on ? 20 : 41), height: px(on ? 20 : 41) },
          corners: corners(on ? 5 : 20.5, on ? 'superellipse' : 'round'),
          material: new SolidMaterial(RED),
        }}
      />
    </Pressable>
  );
}

/** What can be done with the microphone now. */
export function Taking({ session }: { readonly session: VoiceSession }): React.ReactElement {
  const t = useTranslation();
  const { taking, editing, tape } = useLook(session);
  const place = usePlace(session);
  const ends = place >= (tape?.seconds ?? 0) - 0.05;
  if (taking === 'no' && !editing) return <RecordButton session={session} />;
  return (
    <Row gapPx={12} align="center" justify="center" style={{ layout: { height: px(54) } }}>
      {taking === 'yes' ? (
        <Wide red label={t('Pause')} onPress={() => void session.pause()}>
          <KgxIcon icon={SIGNS.pause} size={17} color={RED} />
        </Wide>
      ) : (
        <Wide red label={t(ends ? 'Resume' : 'Replace')} onPress={() => void session.resume()}>
          <Dot />
        </Wide>
      )}
      <Wide
        label={t('Done')}
        onPress={() =>
          void (editing && taking === 'no' ? session.endEditing(true) : session.done())
        }
      />
    </Row>
  );
}
