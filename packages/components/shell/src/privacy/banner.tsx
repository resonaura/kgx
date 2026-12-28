/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import { Box, KgxIcon, Pressable, Row, Stack, Text } from '@kgx/ui';
import { PanelGroup } from '../panel/rows.js';
import { privacyToneColor, privacyToneForeground, type ShellPrivacyTone } from './colors.js';

export interface PrivacyBannerEntry {
  readonly id: string;
  readonly tone: ShellPrivacyTone;
  readonly icon: string;
  readonly appName: string;
  /** e.g., `"Camera"`, `"Microphone"`, `"Screen Recording"`, or `"Recently Used"`. */
  readonly detail: string;
  readonly recent?: boolean;
  readonly onActivate?: () => void;
}

export interface ControlCenterPrivacyBannerProps {
  readonly entries: readonly PrivacyBannerEntry[];
}

/**
 * Top privacy pill/card displayed at the very top of Control Center showing currently active
 * or recently used (within 60s) Camera, Microphone, and Screen Recording apps.
 */
export const ControlCenterPrivacyBanner = React.memo(function ControlCenterPrivacyBanner({
  entries,
}: ControlCenterPrivacyBannerProps): React.ReactElement | null {
  if (entries.length === 0) return null;

  return (
    <PanelGroup>
      <Stack gapPx={2} dataKind="control-center-privacy-banner">
        {entries.map((entry) => {
          const badgeColor = privacyToneColor(entry.tone);
          const content = (
            <Row
              align="center"
              justify="between"
              gapPx={8}
              style={{ layout: { padding: insets(5, 6) } }}
            >
              <Row align="center" gapPx={8} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
                <Box
                  style={{
                    layout: {
                      width: px(24),
                      height: px(24),
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    },
                    corners: corners(12, 'round'),
                    material: new SolidMaterial(badgeColor),
                    ...(entry.recent ? { opacity: 0.65 } : {}),
                  }}
                >
                  <KgxIcon name={entry.icon} size={13} color={privacyToneForeground()} />
                </Box>
                <Stack gapPx={0} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
                  <Text size={12} weight={600} style={{ typography: { truncate: true } }}>
                    {entry.appName}
                  </Text>
                  <Text size={11} tone="secondary" style={{ typography: { truncate: true } }}>
                    {entry.detail}
                  </Text>
                </Stack>
              </Row>
              {entry.onActivate && (
                <KgxIcon name="chevron-right" size={13} color={colorToken('textMuted')} />
              )}
            </Row>
          );

          if (!entry.onActivate) return <Box key={entry.id}>{content}</Box>;
          return (
            <Pressable
              key={entry.id}
              ariaLabel={`${entry.appName} ${entry.detail}`}
              onActivate={entry.onActivate}
              style={{ corners: corners(8) }}
            >
              {content}
            </Pressable>
          );
        })}
      </Stack>
    </PanelGroup>
  );
});
