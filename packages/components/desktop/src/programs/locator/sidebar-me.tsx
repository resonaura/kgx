/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Button, Input, KgxIcon, Pressable, Row, Stack, Text, Toggle } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import type { LocatorSession, LocatorState } from './session.js';
import { CardBadge } from './silhouettes.js';
import type { LocationLabelPreset } from './types.js';

const LABEL_PRESETS: readonly LocationLabelPreset[] = [
  'None',
  'Home',
  'Work',
  'School',
  'Gym',
  'Custom',
];

function labelPresetText(
  preset: LocationLabelPreset,
  custom: string,
  t: ReturnType<typeof useTranslation>,
): string {
  if (preset === 'Custom') return custom.trim() || t('locLabelCustom');
  if (preset === 'Home') return t('locLabelHome');
  if (preset === 'Work') return t('locLabelWork');
  if (preset === 'School') return t('locLabelSchool');
  if (preset === 'Gym') return t('locLabelGym');
  return t('locLabelNone');
}

function GlassCard({ children }: { readonly children: React.ReactNode }): React.ReactElement {
  return (
    <Box
      style={{
        layout: { width: pct(100), padding: insets(12, 13) },
        corners: corners(14, 'superellipse', 1.4),
        material: new SolidMaterial(colorToken('surfaceSecondary', 0.64)),
        border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
      }}
    >
      {children}
    </Box>
  );
}

/** Tab 4 (`Me`): stacked translucent Liquid Glass cards matching YuzuOS/macOS conventions. */
export function MeTab({
  session,
  state,
  onOpenProviders,
  onOpenNotifications,
  onOpenHelpFriend,
}: {
  readonly session: LocatorSession;
  readonly state: LocatorState;
  readonly onOpenProviders: () => void;
  readonly onOpenNotifications: () => void;
  readonly onOpenHelpFriend: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const [editingLabel, setEditingLabel] = React.useState(false);
  const [customDraft, setCustomDraft] = React.useState(state.me.customLabel);

  return (
    <Stack gapPx={10} style={{ layout: { width: pct(100) } }}>
      {/* Card 1: My Location */}
      <GlassCard>
        <Stack gapPx={10}>
          <Row gapPx={10} align="center">
            <CardBadge icon="compass" tone="info" />
            <Stack gapPx={1} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
              <Text size={13.5} weight={600}>
                {t('locMyLocation')}
              </Text>
              <Text size={11.5} tone="secondary" style={{ typography: { truncate: true } }}>
                {`${t('locSharedFrom')}: ${state.me.deviceName}`}
              </Text>
            </Stack>
          </Row>
          <Toggle
            label={t('locShareLocation')}
            isOn={state.me.shareMyLocation}
            onIsOnChange={(shareMyLocation) => session.updateMe({ shareMyLocation })}
          />
        </Stack>
      </GlassCard>

      {/* Card 2: Location Label */}
      <GlassCard>
        <Stack gapPx={8}>
          <Row gapPx={10} align="center">
            <CardBadge icon="pin" tone="critical" />
            <Stack gapPx={1} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
              <Text size={13.5} weight={600}>
                {t('locLocationLabel')}
              </Text>
              <Text size={11.5} tone="secondary">
                {t('locLabelPrompt')}
              </Text>
            </Stack>
          </Row>
          <Pressable
            ariaLabel={t('locLocationLabel')}
            onActivate={() => setEditingLabel(!editingLabel)}
            style={{
              layout: { width: pct(100), padding: insets(6, 8) },
              corners: corners(9, 'round'),
              material: new SolidMaterial(colorToken('surfaceHover', 0.45)),
              cursor: 'pointer',
            }}
          >
            <Row justify="between" align="center" style={{ layout: { width: pct(100) } }}>
              <Text size={12.5} weight={500}>
                {labelPresetText(state.me.labelPreset, state.me.customLabel, t)}
              </Text>
              <KgxIcon name="chevron-right" size={14} color={colorToken('textSecondary')} />
            </Row>
          </Pressable>
          {editingLabel && (
            <Stack gapPx={6}>
              <Row gapPx={5} wrap>
                {LABEL_PRESETS.map((preset) => {
                  const on = state.me.labelPreset === preset;
                  return (
                    <Button
                      key={preset}
                      size="sm"
                      variant={on ? 'filled' : 'glass'}
                      onClick={() => {
                        session.setLocationLabel(preset, customDraft);
                        if (preset !== 'Custom') setEditingLabel(false);
                      }}
                    >
                      {labelPresetText(preset, '', t)}
                    </Button>
                  );
                })}
              </Row>
              {state.me.labelPreset === 'Custom' && (
                <Row gapPx={6} align="center">
                  <Input
                    aria-label={t('locCustomPlaceholder')}
                    placeholder={t('locCustomPlaceholder')}
                    value={customDraft}
                    onChange={setCustomDraft}
                  />
                  <Button
                    size="sm"
                    onClick={() => {
                      session.setLocationLabel('Custom', customDraft);
                      setEditingLabel(false);
                    }}
                  >
                    {t('locSave')}
                  </Button>
                </Row>
              )}
            </Stack>
          )}
        </Stack>
      </GlassCard>

      {/* Card 3: Settings */}
      <GlassCard>
        <Stack gapPx={10}>
          <Row gapPx={10} align="center">
            <CardBadge icon="settings" tone="secondary" />
            <Text size={13.5} weight={600}>
              {t('locSettings')}
            </Text>
          </Row>
          <Toggle
            label={t('locAllowFriends')}
            isOn={state.me.allowFriendRequests}
            onIsOnChange={(allowFriendRequests) => session.updateMe({ allowFriendRequests })}
          />
          <Pressable
            ariaLabel={t('locCustomNotif')}
            onActivate={onOpenNotifications}
            style={{
              layout: { width: pct(100), padding: insets(6, 4) },
              corners: corners(8, 'round'),
              cursor: 'pointer',
              states: { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
            }}
          >
            <Row justify="between" align="center" style={{ layout: { width: pct(100) } }}>
              <Text size={12.5} tone="accent">
                {t('locCustomNotif')}
              </Text>
              <KgxIcon name="chevron-right" size={14} color={colorToken('textSecondary')} />
            </Row>
          </Pressable>
          <Pressable
            ariaLabel={t('locConnectedNetworks')}
            onActivate={onOpenProviders}
            style={{
              layout: { width: pct(100), padding: insets(6, 4) },
              corners: corners(8, 'round'),
              cursor: 'pointer',
              states: { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
            }}
          >
            <Row justify="between" align="center" style={{ layout: { width: pct(100) } }}>
              <Text size={12.5} tone="accent">
                {t('locConnectedNetworks')}
              </Text>
              <KgxIcon name="chevron-right" size={14} color={colorToken('textSecondary')} />
            </Row>
          </Pressable>
        </Stack>
      </GlassCard>

      {/* Footer: Help a Friend */}
      <Pressable
        ariaLabel={t('locHelpFriend')}
        onActivate={onOpenHelpFriend}
        style={{
          layout: { width: pct(100), padding: insets(8, 10) },
          corners: corners(10, 'round'),
          cursor: 'pointer',
          states: { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
        }}
      >
        <Row justify="center" align="center" gapPx={6}>
          <KgxIcon name="external-link" size={13} color={colorToken('accent')} />
          <Text size={12.5} weight={600} tone="accent">
            {t('locHelpFriend')}
          </Text>
        </Row>
      </Pressable>
    </Stack>
  );
}
