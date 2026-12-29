/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Button, KgxIcon, Pressable, Row, Slider, Stack, Text, useSay } from '@kgx/ui';
import { PanelLine } from '../panel/rows.js';
import { privacyToneColor, privacyToneForeground } from './colors.js';
import type {
  ShellBackgroundOption,
  ShellCameraEffects,
  ShellReactionKind,
} from './camera-panel.js';

export type CameraExpandedPanel =
  'portrait' | 'studioLight' | 'edgeLight' | 'background' | 'reactions' | 'mic' | null;

const REACTION_BUTTONS: readonly {
  readonly id: ShellReactionKind;
  readonly label: string;
  readonly icon: string;
}[] = [
  { id: 'heart', label: 'Heart', icon: 'heart' },
  { id: 'thumbs-up', label: 'Thumbs Up', icon: 'thumbs-up' },
  { id: 'thumbs-down', label: 'Thumbs Down', icon: 'thumbs-down' },
  { id: 'balloons', label: 'Balloons', icon: 'sparkles' },
  { id: 'rain', label: 'Rain', icon: 'cloud-rain' },
  { id: 'confetti', label: 'Confetti', icon: 'party-popper' },
  { id: 'lasers', label: 'Lasers', icon: 'zap' },
  { id: 'fireworks', label: 'Fireworks', icon: 'flame' },
];

export function EffectTile({
  label,
  icon,
  active,
  expandable,
  expanded,
  onToggle,
  onExpand,
}: {
  readonly label: string;
  readonly icon: string;
  readonly active: boolean;
  readonly expandable?: boolean;
  readonly expanded?: boolean;
  readonly onToggle: () => void;
  readonly onExpand?: () => void;
}): React.ReactElement {
  const t = useSay();
  return (
    <Box
      style={{
        layout: {
          width: pct(48),
          minHeight: px(42),
          padding: insets(5, 7),
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'between',
          gap: px(4),
        },
        corners: corners(10, 'superellipse'),
        material: new SolidMaterial(active ? privacyToneColor('green') : colorToken('controlFill')),
      }}
    >
      <Pressable
        ariaLabel={label}
        ariaPressed={active}
        onActivate={onToggle}
        style={{ layout: { flexGrow: 1, minWidth: px(0) } }}
      >
        <Row align="center" gapPx={6}>
          <KgxIcon
            name={icon}
            size={14}
            color={active ? privacyToneForeground() : colorToken('textPrimary')}
          />
          <Text
            size={11.5}
            weight={600}
            style={{
              typography: {
                truncate: true,
                color: active ? privacyToneForeground() : colorToken('textPrimary'),
              },
            }}
          >
            {label}
          </Text>
        </Row>
      </Pressable>
      {expandable && onExpand && (
        <Pressable
          ariaLabel={t('{label} options', { label })}
          ariaExpanded={expanded}
          onActivate={onExpand}
          style={{
            layout: {
              width: px(20),
              height: px(20),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            },
            corners: corners(6),
          }}
        >
          <KgxIcon
            name={expanded ? 'chevron-down' : 'chevron-right'}
            size={12}
            color={active ? privacyToneForeground() : colorToken('textSecondary')}
          />
        </Pressable>
      )}
    </Box>
  );
}

export function CameraEffectSubPanel({
  expanded,
  effects,
  backgrounds,
  onUpdateEffects,
  onTriggerReaction,
  onChooseCustomBackground,
}: {
  readonly expanded: CameraExpandedPanel;
  readonly effects: ShellCameraEffects;
  readonly backgrounds: readonly ShellBackgroundOption[];
  readonly onUpdateEffects: (patch: Partial<ShellCameraEffects>) => void;
  readonly onTriggerReaction: (kind: ShellReactionKind) => void;
  readonly onChooseCustomBackground?: () => void;
}): React.ReactElement | null {
  const t = useSay();
  if (expanded === 'portrait') {
    return (
      <Stack gapPx={4} style={{ layout: { padding: insets(4, 4) } }}>
        <PanelLine />
        <Slider
          label={t('Portrait Blur')}
          min={0}
          max={100}
          value={Math.round(effects.portraitBlur * 100)}
          onChange={(v) => onUpdateEffects({ portrait: true, portraitBlur: v / 100 })}
        />
      </Stack>
    );
  }
  if (expanded === 'studioLight') {
    return (
      <Stack gapPx={4} style={{ layout: { padding: insets(4, 4) } }}>
        <PanelLine />
        <Slider
          label={t('Studio Light Intensity')}
          min={0}
          max={100}
          value={Math.round(effects.studioLightIntensity * 100)}
          onChange={(v) => onUpdateEffects({ studioLight: true, studioLightIntensity: v / 100 })}
        />
      </Stack>
    );
  }
  if (expanded === 'edgeLight') {
    return (
      <Stack gapPx={6} style={{ layout: { padding: insets(4, 4) } }}>
        <PanelLine />
        <Slider
          label={t('Edge Light Brightness')}
          min={10}
          max={100}
          value={Math.round(effects.edgeLightBrightness * 100)}
          onChange={(v) => onUpdateEffects({ edgeLight: true, edgeLightBrightness: v / 100 })}
        />
        <Slider
          label={t('Color Temperature (Warm ↔ Cool)')}
          min={0}
          max={100}
          value={Math.round(effects.edgeLightTemperature * 100)}
          onChange={(v) => onUpdateEffects({ edgeLight: true, edgeLightTemperature: v / 100 })}
        />
      </Stack>
    );
  }
  if (expanded === 'background') {
    return (
      <Stack gapPx={6} style={{ layout: { padding: insets(4, 4) } }}>
        <PanelLine />
        <Row gapPx={6} wrap>
          {backgrounds.map((bg) => {
            const selected = effects.background.id === bg.id;
            return (
              <Pressable
                key={bg.id}
                ariaLabel={t('Background {label}', { label: t(bg.label) })}
                onActivate={() => onUpdateEffects({ background: bg })}
                style={{
                  layout: { padding: insets(4, 8) },
                  corners: corners(8),
                  material: new SolidMaterial(
                    selected ? privacyToneColor('green') : colorToken('controlFill'),
                  ),
                }}
              >
                <Text
                  size={11}
                  weight={500}
                  style={{
                    typography: {
                      color: selected ? privacyToneForeground() : colorToken('textPrimary'),
                    },
                  }}
                >
                  {t(bg.label)}
                </Text>
              </Pressable>
            );
          })}
          {onChooseCustomBackground && (
            <Button
              size="sm"
              variant="secondary"
              icon={<KgxIcon name="plus" size={12} />}
              onClick={onChooseCustomBackground}
            >
              {t('Custom Image')}
            </Button>
          )}
        </Row>
      </Stack>
    );
  }
  if (expanded === 'reactions') {
    return (
      <Stack gapPx={6} style={{ layout: { padding: insets(4, 4) } }}>
        <PanelLine />
        <Text size={11} tone="secondary">
          {t('Trigger Reaction (or use hand gestures)')}
        </Text>
        <Row gapPx={5} wrap>
          {REACTION_BUTTONS.map((r) => (
            <Button
              key={r.id}
              size="sm"
              variant="secondary"
              icon={<KgxIcon name={r.icon} size={13} />}
              onClick={() => onTriggerReaction(r.id)}
            >
              {t(r.label)}
            </Button>
          ))}
        </Row>
      </Stack>
    );
  }
  return null;
}
