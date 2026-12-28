/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, Button, Glass, KgxIcon, Pressable, Row, Stack, Text } from '@kgx/ui';
import { useShell } from '../view/context.js';
import { useTranslation } from '../locale/i18n.js';
import { formatSystemTime, useSystemNow, useSystemTimeLocale } from '../locale/system.js';

const KEYBOARD_ROWS = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
  ['Z', 'X', 'C', 'V', 'B', 'N', 'M', 'Space'],
] as const;

/**
 * Live visual & accessibility overlay powered by Control Center:
 * - Night Shift warm color temperature & True Tone adaptive warmth
 * - Display Sleep (click/key to wake) & Screen Saver
 * - Invert Colors / Smart Invert / Color Filters / Dim Flashing Lights / Zoom (CSS filter in browser)
 * - Accessibility On-Screen Keyboard & Live Captions floating HUDs.
 */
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

    // Apply real CSS display filters in browser host when Vision Accessibility toggles are active.
    React.useEffect(() => {
      if (typeof document === 'undefined') return;
      const acc = cc.accessibility;
      const filters: string[] = [];
      if (acc.invertColors || acc.smartInvert) filters.push('invert(1) hue-rotate(180deg)');
      if (acc.colorFilters) filters.push('saturate(0.35) contrast(1.12)');
      if (acc.dimFlashingLights) filters.push('brightness(0.86)');
      const rootEl = document.documentElement;
      rootEl.style.filter = filters.join(' ');
      return () => {
        rootEl.style.filter = '';
      };
    }, [
      cc.accessibility.invertColors,
      cc.accessibility.smartInvert,
      cc.accessibility.colorFilters,
      cc.accessibility.dimFlashingLights,
    ]);

    const { display, accessibility, voiceMemo } = cc;
    const hasAny =
      display.nightShift ||
      display.trueTone ||
      display.displaySleeping ||
      display.screenSaverActive ||
      accessibility.accessibilityKeyboard ||
      accessibility.liveCaptions ||
      accessibility.backgroundSounds ||
      voiceMemo.recording;

    if (!hasAny) return null;

    return (
      <>
        {/* Warm color temperature overlays (Night Shift / True Tone) */}
        {(display.nightShift || display.trueTone) && (
          <Box
            ariaHidden
            dataKind="display-color-temp-overlay"
            style={{
              layout: { position: 'absolute', inset: insets(0), zIndex: 7800 },
              material: new SolidMaterial(
                display.nightShift ? rgba(255, 162, 66, 0.14) : rgba(255, 224, 184, 0.045),
              ),
              pointerEvents: 'none',
            }}
          />
        )}

        {/* Live Captions floating pill */}
        {accessibility.liveCaptions && (
          <Box
            dataKind="live-captions-hud"
            style={{
              layout: {
                position: 'absolute',
                inset: { left: px(24), bottom: px(108) },
                zIndex: 7200,
              },
              pointerEvents: 'auto',
            }}
          >
            <Glass paddingPx={12} radiusPx={16}>
              <Row align="center" gapPx={10}>
                <KgxIcon name="compose" size={16} color={colorToken('accent')} />
                <Text size={13} tone="primary">
                  Live Captions listening…
                </Text>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => shell.controls.toggleAccessibility('liveCaptions')}
                >
                  Off
                </Button>
              </Row>
            </Glass>
          </Box>
        )}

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
                  Voice Memo Recording
                </Text>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => void shell.controls.toggleVoiceMemo()}
                >
                  Stop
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
                    Accessibility Keyboard
                  </Text>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => shell.controls.toggleAccessibility('accessibilityKeyboard')}
                  >
                    Close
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
            ariaLabel={display.displaySleeping ? 'Display Asleep' : 'Screen Saver'}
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
