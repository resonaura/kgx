/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import {
  Box,
  Button,
  KgxIcon,
  Pressable,
  Row,
  SegmentedControl,
  Stack,
  Text,
  useSay,
} from '@kgx/ui';
import { Panel, PANEL, PanelGroup, PanelLine, PanelRow, PanelSection } from '../panel/rows.js';
import { privacyToneColor, privacyToneForeground } from './colors.js';
import { LivePreview } from './preview.js';

export type ShellPresenterMode = 'off' | 'small' | 'large';

export interface ShellScreenSession {
  readonly id: string;
  readonly appName: string;
  readonly detail: string;
  readonly audioOnly?: boolean;
}

export interface ScreenSharePopoverProps {
  readonly sessions: readonly ShellScreenSession[];
  readonly cameraAvailable: boolean;
  readonly presenterMode: ShellPresenterMode;
  readonly swapSide: boolean;
  readonly fillBackground: boolean;
  readonly onStopSession: (sessionId: string) => void;
  readonly onPresenterModeChange: (mode: ShellPresenterMode) => void;
  readonly onToggleSwapSide: () => void;
  readonly onToggleFillBackground: () => void;
  readonly attachMiniPreview?: (canvas: HTMLCanvasElement) => () => void;
}

/**
 * Purple Screen Sharing / Recording Menu Bar Popover matching macOS Sonoma/Sequoia:
 * - Lists active capturing/sharing apps with quick Stop Sharing/Recording action
 * - Presenter Overlay segmented control (`Off` / `Small` / `Large`) when a camera is available
 * - Hover corner controls on the `Large` mini preview (`Swap Side` & `Fill Background`)
 */
export function ScreenSharePopover({
  sessions,
  cameraAvailable,
  presenterMode,
  swapSide,
  fillBackground,
  onStopSession,
  onPresenterModeChange,
  onToggleSwapSide,
  onToggleFillBackground,
  attachMiniPreview,
}: ScreenSharePopoverProps): React.ReactElement {
  const t = useSay();
  const [hoverPreview, setHoverPreview] = React.useState(false);

  return (
    <Panel label={t('Screen Sharing')} width={PANEL.width + 12}>
      <Stack gapPx={8} paddingPx={4}>
        <PanelGroup>
          <PanelSection>{t('Sharing & Recording')}</PanelSection>
          <Stack gapPx={4}>
            {sessions.map((session) => (
              <PanelRow
                key={session.id}
                label={session.appName}
                detail={session.detail}
                on
                symbol={<KgxIcon name="screen-share" size={14} />}
                trailing={
                  <Button size="sm" variant="secondary" onClick={() => onStopSession(session.id)}>
                    {session.audioOnly ? t('Stop') : t('Stop Sharing')}
                  </Button>
                }
              />
            ))}
          </Stack>
        </PanelGroup>

        {cameraAvailable && (
          <PanelGroup>
            <Stack gapPx={8} style={{ layout: { padding: insets(6, 6) } }}>
              <Row justify="between" align="center">
                <Text size={12} weight={600}>
                  {t('Presenter Overlay')}
                </Text>
                <Box
                  style={{
                    layout: { width: px(8), height: px(8) },
                    corners: corners(4, 'round'),
                    material: new SolidMaterial(
                      presenterMode === 'off'
                        ? colorToken('controlFill')
                        : privacyToneColor('purple'),
                    ),
                  }}
                />
              </Row>

              <SegmentedControl<ShellPresenterMode>
                aria-label={t('Presenter Overlay Mode')}
                value={presenterMode}
                options={[
                  { value: 'off', label: t('Off') },
                  { value: 'small', label: t('Small') },
                  { value: 'large', label: t('Large') },
                ]}
                onValueChange={onPresenterModeChange}
              />

              {presenterMode === 'small' && (
                <Text size={11} tone="secondary">
                  {t('Drag the circular camera bubble directly on your desktop to reposition it.')}
                </Text>
              )}

              {presenterMode === 'large' && (
                <>
                  <PanelLine />
                  <Box
                    dataKind="presenter-large-mini-preview"
                    onPointerEnter={() => setHoverPreview(true)}
                    onPointerLeave={() => setHoverPreview(false)}
                    style={{
                      layout: {
                        position: 'relative',
                        width: pct(100),
                        height: px(142),
                        overflow: 'hidden',
                      },
                      corners: corners(10, 'superellipse'),
                      material: new SolidMaterial(rgba(20, 18, 30, 0.94)),
                      border: { width: 1, style: 'solid', color: colorToken('border') },
                    }}
                  >
                    {attachMiniPreview && (
                      <LivePreview attach={attachMiniPreview} width={560} height={284} />
                    )}
                    {/* Hover corner controls matching macOS Large Presenter Overlay */}
                    <Row
                      justify="between"
                      style={{
                        layout: {
                          position: 'absolute',
                          inset: { top: px(8), left: px(8), right: px(8) },
                        },
                        opacity: hoverPreview ? 1 : 0.78,
                      }}
                    >
                      <Pressable
                        ariaLabel={t('Swap Side')}
                        onActivate={onToggleSwapSide}
                        style={{
                          layout: {
                            width: px(28),
                            height: px(28),
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          },
                          corners: corners(14, 'round'),
                          material: new SolidMaterial(
                            swapSide ? privacyToneColor('purple') : rgba(18, 20, 26, 0.78),
                          ),
                        }}
                      >
                        <KgxIcon
                          name="arrow-left-right"
                          size={14}
                          color={privacyToneForeground()}
                        />
                      </Pressable>
                      <Pressable
                        ariaLabel={t('Fill Background')}
                        onActivate={onToggleFillBackground}
                        style={{
                          layout: {
                            width: px(28),
                            height: px(28),
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          },
                          corners: corners(14, 'round'),
                          material: new SolidMaterial(
                            fillBackground ? privacyToneColor('purple') : rgba(18, 20, 26, 0.78),
                          ),
                        }}
                      >
                        <KgxIcon
                          name={fillBackground ? 'minimize-2' : 'maximize-2'}
                          size={14}
                          color={privacyToneForeground()}
                        />
                      </Pressable>
                    </Row>
                  </Box>
                </>
              )}
            </Stack>
          </PanelGroup>
        )}
      </Stack>
    </Panel>
  );
}
