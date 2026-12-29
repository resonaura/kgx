/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, Button, Glass, Pressable, Row, Stack, Text } from '@kgx/ui';
import { useShell } from '../view/context.js';
import { useTranslation } from '../locale/i18n.js';
import { formatSystemTime, useSystemNow, useSystemTimeLocale } from '../locale/system.js';

const KEYBOARD_ROWS = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
  ['Z', 'X', 'C', 'V', 'B', 'N', 'M', 'Space'],
] as const;

/** What the Control Center puts over the desktop: the keyboard for the pointer, a recording, a saver. */
export const DesktopEffectsOverlay = React.memo(
  function DesktopEffectsOverlay(): React.ReactElement | null {
    const t = useTranslation();
    const shell = useShell();
    const cc = React.useSyncExternalStore(
      shell.controls.subscribe,
      shell.controls.state,
      shell.controls.state,
    );
    const system = useSystemTimeLocale();
    const now = useSystemNow();

    const { display, accessibility, voiceMemo } = cc;
    const hasAny =
      display.displaySleeping ||
      display.screenSaverActive ||
      accessibility.accessibilityKeyboard ||
      voiceMemo.recording;

    if (!hasAny) return null;

    return (
      <>
        {/* Voice Memo active recording HUD */}
        {voiceMemo.recording && (
          <Box
            dataKind="voice-memo-hud"
            style={{
              layout: {
                position: 'absolute',
                inset: { right: px(24), top: px(46) },
                zIndex: 7200,
              },
              pointerEvents: 'auto',
            }}
          >
            <Glass paddingPx={10} radiusPx={16}>
              <Row align="center" gapPx={10}>
                <Box
                  style={{
                    layout: { width: px(10), height: px(10) },
                    corners: corners(5, 'round'),
                    material: new SolidMaterial(rgba(255, 59, 48, 0.95)),
                  }}
                />
                <Text size={12.5} weight={600}>
                  {t('Voice Memo Recording')}
                </Text>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => void shell.controls.toggleVoiceMemo()}
                >
                  {t('Stop')}
                </Button>
              </Row>
            </Glass>
          </Box>
        )}

        {/* Accessibility On-Screen Keyboard */}
        {accessibility.accessibilityKeyboard && (
          <Box
            dataKind="accessibility-keyboard-hud"
            style={{
              layout: {
                position: 'absolute',
                inset: { left: px(24), bottom: px(96) },
                zIndex: 7300,
              },
              pointerEvents: 'auto',
            }}
          >
            <Glass paddingPx={12} radiusPx={18}>
              <Stack gapPx={6}>
                <Row justify="between" align="center">
                  <Text size={11.5} weight={600} tone="secondary">
                    {t('Accessibility Keyboard')}
                  </Text>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => shell.controls.toggleAccessibility('accessibilityKeyboard')}
                  >
                    {t('Close')}
                  </Button>
                </Row>
                {KEYBOARD_ROWS.map((row, rIdx) => (
                  <Row key={rIdx} gapPx={4} justify="center">
                    {row.map((key) => (
                      <Pressable
                        key={key}
                        ariaLabel={key}
                        onActivate={() => {
                          if (
                            typeof document !== 'undefined' &&
                            document.activeElement instanceof HTMLInputElement
                          ) {
                            document.activeElement.value +=
                              key === 'Space' ? ' ' : key.toLowerCase();
                          }
                        }}
                        style={{
                          layout: {
                            minWidth: px(key === 'Space' ? 96 : 30),
                            height: px(28),
                            padding: insets(0, 8),
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          },
                          corners: corners(6, 'round'),
                          material: new SolidMaterial(colorToken('controlFill')),
                          cursor: 'pointer',
                        }}
                      >
                        <Text size={12} weight={600}>
                          {key}
                        </Text>
                      </Pressable>
                    ))}
                  </Row>
                ))}
              </Stack>
            </Glass>
          </Box>
        )}

        {/* Display Sleep or Screen Saver full-screen curtain (click anywhere to wake) */}
        {(display.displaySleeping || display.screenSaverActive) && (
          <Box
            role="dialog"
            ariaLabel={display.displaySleeping ? t('Display Asleep') : t('Screen Saver')}
            onPress={() => {
              shell.controls.setDisplayEffect('displaySleeping', false);
              shell.controls.setDisplayEffect('screenSaverActive', false);
            }}
            style={{
              layout: {
                position: 'absolute',
                inset: insets(0),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 7900,
              },
              material: new SolidMaterial(
                display.displaySleeping ? rgba(0, 0, 0, 0.98) : rgba(8, 12, 22, 0.88),
              ),
              pointerEvents: 'auto',
              cursor: 'pointer',
            }}
          >
            {display.screenSaverActive && !display.displaySleeping && (
              <Stack gapPx={8} align="center">
                <Text
                  size={72}
                  weight={400}
                  style={{ typography: { color: rgba(255, 255, 255, 0.92), tabularNums: true } }}
                >
                  {formatSystemTime(system, now)}
                </Text>
                <Text size={14} style={{ typography: { color: rgba(255, 255, 255, 0.56) } }}>
                  {t('Click anywhere to wake')}
                </Text>
              </Stack>
            )}
          </Box>
        )}
      </>
    );
  },
);
