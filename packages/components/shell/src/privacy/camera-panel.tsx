/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, KgxIcon, Pressable, Row, Stack, Text } from '@kgx/ui';
import { Panel, PANEL, PanelGroup, PanelLine, PanelRow, PanelSection } from '../panel/rows.js';
import { CameraEffectSubPanel, EffectTile, type CameraExpandedPanel } from './camera-controls.js';
import { privacyToneColor, privacyToneForeground } from './colors.js';
import { MicModeSection, type ShellMicMode } from './mic-panel.js';

export type ShellReactionKind =
  'heart' | 'thumbs-up' | 'thumbs-down' | 'balloons' | 'rain' | 'confetti' | 'lasers' | 'fireworks';

export interface ShellBackgroundOption {
  readonly kind: 'none' | 'solid' | 'gradient' | 'curated' | 'custom';
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly secondary?: string;
}

export interface ShellCameraEffects {
  readonly centerStage: boolean;
  readonly portrait: boolean;
  readonly portraitBlur: number;
  readonly studioLight: boolean;
  readonly studioLightIntensity: number;
  readonly edgeLight: boolean;
  readonly edgeLightBrightness: number;
  readonly edgeLightTemperature: number;
  readonly background: ShellBackgroundOption;
  readonly reactionsGestures: boolean;
  readonly framing: {
    readonly zoom: 1 | 1.5 | 2;
    readonly panX: number;
    readonly panY: number;
  };
}

export interface CameraEffectsPopoverProps {
  readonly appName: string;
  readonly deviceName: string;
  readonly apps?: readonly { readonly client: string; readonly appName: string }[];
  readonly selectedClient: string;
  readonly onSelectClient?: (client: string) => void;
  readonly effects: ShellCameraEffects;
  readonly backgrounds: readonly ShellBackgroundOption[];
  readonly onUpdateEffects: (patch: Partial<ShellCameraEffects>) => void;
  readonly onTriggerReaction: (kind: ShellReactionKind) => void;
  readonly onChooseCustomBackground?: () => void;
  readonly attachPreview?: (canvas: HTMLCanvasElement, client: string) => () => void;
  readonly embeddedMic?: {
    readonly mode: ShellMicMode;
    readonly backendLabel?: string;
    readonly onSelectMode: (mode: ShellMicMode) => void;
  };
}

/**
 * Green Camera Menu Bar Popover (Video Menu) matching macOS Sequoia / macOS 26.
 */
export function CameraEffectsPopover({
  appName,
  deviceName,
  apps,
  selectedClient,
  onSelectClient,
  effects,
  backgrounds,
  onUpdateEffects,
  onTriggerReaction,
  onChooseCustomBackground,
  attachPreview,
  embeddedMic,
}: CameraEffectsPopoverProps): React.ReactElement {
  const [expanded, setExpanded] = React.useState<CameraExpandedPanel>(null);
  const [previewHover, setPreviewHover] = React.useState(false);
  const canvasHostRef = React.useRef<unknown>(null);

  React.useEffect(() => {
    if (!attachPreview || typeof document === 'undefined') return undefined;
    const host = canvasHostRef.current;
    if (!(host instanceof HTMLElement)) return undefined;
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 180;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.objectFit = 'cover';
    host.replaceChildren(canvas);
    const detach = attachPreview(canvas, selectedClient);
    return () => {
      detach();
      canvas.remove();
    };
  }, [attachPreview, selectedClient]);

  const toggleSub = (panel: CameraExpandedPanel): void =>
    setExpanded((cur) => (cur === panel ? null : panel));

  const micModeLabel =
    embeddedMic?.mode === 'voice-isolation'
      ? 'Voice Isolation'
      : embeddedMic?.mode === 'wide-spectrum'
        ? 'Wide Spectrum'
        : 'Standard';

  return (
    <Panel label="Video Effects" width={PANEL.width + 16}>
      <Stack gapPx={8} paddingPx={4}>
        {apps && apps.length > 1 && onSelectClient ? (
          <Row gapPx={6} wrap style={{ layout: { padding: insets(2, 4) } }}>
            {apps.map((app) => {
              const current = app.client === selectedClient;
              return (
                <Pressable
                  key={app.client}
                  onActivate={() => onSelectClient(app.client)}
                  style={{
                    layout: { padding: insets(4, 10) },
                    corners: corners(12, 'round'),
                    material: new SolidMaterial(
                      current ? privacyToneColor('green') : colorToken('controlFill'),
                    ),
                  }}
                >
                  <Text
                    size={11}
                    weight={600}
                    style={{
                      typography: {
                        color: current ? privacyToneForeground() : colorToken('textPrimary'),
                      },
                    }}
                  >
                    {app.appName}
                  </Text>
                </Pressable>
              );
            })}
          </Row>
        ) : (
          <Row align="center" gapPx={8} style={{ layout: { padding: insets(2, 6) } }}>
            <Box
              style={{
                layout: {
                  width: px(22),
                  height: px(22),
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                },
                corners: corners(11, 'round'),
                material: new SolidMaterial(privacyToneColor('green')),
              }}
            >
              <KgxIcon name="video" size={12} color={privacyToneForeground()} />
            </Box>
            <Stack gapPx={0} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
              <Text size={13} weight={600} style={{ typography: { truncate: true } }}>
                {appName}
              </Text>
              <Text size={11} tone="secondary" style={{ typography: { truncate: true } }}>
                {deviceName}
              </Text>
            </Stack>
          </Row>
        )}

        <Box
          dataKind="camera-preview-card"
          onPointerEnter={() => setPreviewHover(true)}
          onPointerLeave={() => setPreviewHover(false)}
          style={{
            layout: {
              position: 'relative',
              width: pct(100),
              height: px(168),
              overflow: 'hidden',
            },
            corners: corners(12, 'superellipse'),
            material: new SolidMaterial(rgba(16, 18, 24, 0.92)),
            border: { width: 1, style: 'solid', color: colorToken('border') },
          }}
        >
          <Box
            boxRef={canvasHostRef}
            style={{ layout: { position: 'absolute', inset: insets(0) } }}
          />
          {!effects.centerStage && (previewHover || effects.framing.zoom > 1) && (
            <Row
              gapPx={4}
              dataKind="camera-framing-controls"
              style={{
                layout: {
                  position: 'absolute',
                  inset: { bottom: px(8), left: px(8) },
                  padding: insets(3, 5),
                },
                corners: corners(10, 'round'),
                material: new SolidMaterial(rgba(18, 20, 26, 0.78)),
              }}
            >
              {([1, 1.5, 2] as const).map((zoom) => (
                <Pressable
                  key={zoom}
                  ariaLabel={`Zoom ${zoom}x`}
                  onActivate={() => onUpdateEffects({ framing: { ...effects.framing, zoom } })}
                  style={{
                    layout: { padding: insets(2, 6) },
                    corners: corners(8, 'round'),
                    material: new SolidMaterial(
                      effects.framing.zoom === zoom
                        ? privacyToneColor('green')
                        : rgba(255, 255, 255, 0.1),
                    ),
                  }}
                >
                  <Text
                    size={10.5}
                    weight={600}
                    style={{ typography: { color: privacyToneForeground() } }}
                  >
                    {`${zoom}x`}
                  </Text>
                </Pressable>
              ))}
              {(effects.framing.zoom !== 1 ||
                effects.framing.panX !== 0 ||
                effects.framing.panY !== 0) && (
                <Pressable
                  ariaLabel="Reset framing"
                  onActivate={() => onUpdateEffects({ framing: { zoom: 1, panX: 0, panY: 0 } })}
                  style={{ layout: { padding: insets(2, 6) }, corners: corners(8, 'round') }}
                >
                  <Text size={10.5} style={{ typography: { color: privacyToneForeground() } }}>
                    Reset
                  </Text>
                </Pressable>
              )}
            </Row>
          )}
        </Box>

        <PanelGroup>
          <Stack gapPx={6} style={{ layout: { padding: insets(4, 4) } }}>
            <Row gapPx={6} justify="between" wrap>
              <EffectTile
                label="Center Stage"
                icon="scan-face"
                active={effects.centerStage}
                onToggle={() => onUpdateEffects({ centerStage: !effects.centerStage })}
              />
              <EffectTile
                label="Portrait"
                icon="aperture"
                active={effects.portrait}
                expandable
                expanded={expanded === 'portrait'}
                onToggle={() => onUpdateEffects({ portrait: !effects.portrait })}
                onExpand={() => toggleSub('portrait')}
              />
              <EffectTile
                label="Studio Light"
                icon="sun-dim"
                active={effects.studioLight}
                expandable
                expanded={expanded === 'studioLight'}
                onToggle={() => onUpdateEffects({ studioLight: !effects.studioLight })}
                onExpand={() => toggleSub('studioLight')}
              />
              <EffectTile
                label="Edge Light"
                icon="sun"
                active={effects.edgeLight}
                expandable
                expanded={expanded === 'edgeLight'}
                onToggle={() => onUpdateEffects({ edgeLight: !effects.edgeLight })}
                onExpand={() => toggleSub('edgeLight')}
              />
              <EffectTile
                label="Background"
                icon="image"
                active={effects.background.kind !== 'none'}
                expandable
                expanded={expanded === 'background'}
                onToggle={() => {
                  if (effects.background.kind !== 'none') {
                    onUpdateEffects({
                      background: backgrounds[0] ?? {
                        kind: 'none',
                        id: 'none',
                        label: 'None',
                        value: '',
                      },
                    });
                  } else {
                    const first = backgrounds.find((b) => b.kind !== 'none');
                    if (first) onUpdateEffects({ background: first });
                    setExpanded('background');
                  }
                }}
                onExpand={() => toggleSub('background')}
              />
              <EffectTile
                label="Reactions"
                icon="hand"
                active={effects.reactionsGestures}
                expandable
                expanded={expanded === 'reactions'}
                onToggle={() => onUpdateEffects({ reactionsGestures: !effects.reactionsGestures })}
                onExpand={() => toggleSub('reactions')}
              />
            </Row>
            <CameraEffectSubPanel
              expanded={expanded}
              effects={effects}
              backgrounds={backgrounds}
              onUpdateEffects={onUpdateEffects}
              onTriggerReaction={onTriggerReaction}
              onChooseCustomBackground={onChooseCustomBackground}
            />
          </Stack>
        </PanelGroup>

        {embeddedMic && (
          <PanelGroup>
            <PanelRow
              label="Mic Mode"
              detail={micModeLabel}
              symbol={<KgxIcon name="mic" size={14} />}
              on={embeddedMic.mode === 'voice-isolation'}
              expanded={expanded === 'mic'}
              onActivate={() => toggleSub('mic')}
            />
            {expanded === 'mic' && (
              <>
                <PanelLine />
                <PanelSection>Audio Input Mode</PanelSection>
                <MicModeSection
                  mode={embeddedMic.mode}
                  backendLabel={embeddedMic.backendLabel}
                  onSelectMode={embeddedMic.onSelectMode}
                />
              </>
            )}
          </PanelGroup>
        )}
      </Stack>
    </Panel>
  );
}
