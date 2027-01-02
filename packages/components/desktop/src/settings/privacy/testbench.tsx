/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Button, LabeledContent, Row, Section, Stack } from '@kgx/ui';
import type { DesktopPorts } from '../../core/ports.js';
import { usePort } from '../../view/context.js';

export interface PrivacyTestbenchSectionProps {
  readonly ports: DesktopPorts;
}

/**
 * Compact interactive Testbench controls inside Settings -> Privacy & Security (Browser mode)
 * for exercising permission prompts, live/simulated Camera, Mic, Screen Sharing, multi-app
 * switcher collisions, Edge Light, Reactions, and Presenter Overlay.
 */
export function PrivacyTestbenchSection({
  ports,
}: PrivacyTestbenchSectionProps): React.ReactElement | null {
  const privacy = ports.privacy;
  const media = ports.mediaPrivacy;
  const [statusNote, setStatusNote] = React.useState('');

  if (!privacy || !media?.startStream) return null;
  const mediaState = usePort(media);
  const startStream = media.startStream;

  const toggleStream = async (spec: {
    readonly kind: 'camera' | 'microphone' | 'screen' | 'system-audio';
    readonly client: string;
    readonly appName: string;
    readonly deviceName?: string;
    readonly real?: boolean;
  }): Promise<void> => {
    const existing = mediaState.active.find(
      (s) => s.kind === spec.kind && s.client === spec.client,
    );
    if (existing) {
      media.stopSession(existing.id);
      setStatusNote(`Stopped ${spec.appName} (${spec.kind}).`);
      return;
    }
    const id = await startStream(spec);
    setStatusNote(
      id
        ? `Started ${spec.appName} (${spec.kind}).`
        : `Could not start ${spec.appName} (${spec.kind}).`,
    );
  };

  const hasActive = (client: string, kind: 'camera' | 'microphone' | 'screen' | 'system-audio') =>
    mediaState.active.some((s) => s.client === client && s.kind === kind);

  const askPrompt = async (
    service:
      | 'camera'
      | 'microphone'
      | 'location'
      | 'photos'
      | 'speech-recognition'
      | 'app-management'
      | 'full-disk-access'
      | 'files:desktop'
      | 'screen-recording'
      | 'accessibility',
    client: string,
    appName: string,
    usageDescription: string,
  ): Promise<void> => {
    privacy.removePermission(service, client);
    const res = await privacy.request({
      service,
      client,
      clientType: 'bundle_id',
      appName,
      usageDescription,
    });
    setStatusNote(`Prompt result for ${appName} (${service}): ${res.authValue}`);
  };

  return (
    <Section
      header="Browser Testbench"
      footer={
        statusNote ||
        'Zero-Trust TCC Testbench: trigger first-run consent dialogs for built-in YuzuOS system apps and third-party apps.'
      }
    >
      <LabeledContent label="System App Prompts">
        <Row gapPx={6} wrap>
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              void askPrompt(
                'app-management',
                'app-store',
                'App Store',
                'App Store needs App Management access to install, update, or remove apps in Applications.',
              )
            }
          >
            App Store (App Mgmt)
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              void askPrompt(
                'location',
                'weather',
                'Weather',
                'Weather uses your current location to show local forecasts and alerts.',
              )
            }
          >
            Weather (Location)
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              void askPrompt(
                'speech-recognition',
                'voice',
                'Voice Memos',
                'Voice Memos uses Speech Recognition to transcribe recordings on-device.',
              )
            }
          >
            Voice (Speech)
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              void askPrompt(
                'full-disk-access',
                'terminal',
                'Terminal',
                'Terminal requested Full Disk Access across protected user directories.',
              )
            }
          >
            Terminal (Full Disk)
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              void askPrompt(
                'photos',
                'photos',
                'Photos',
                'Photos would like to read and organize your personal photo library.',
              )
            }
          >
            Photos (Library)
          </Button>
        </Row>
      </LabeledContent>

      <LabeledContent label="TCC Prompts">
        <Row gapPx={6} wrap>
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              void askPrompt(
                'camera',
                'com.resonaura.studio-cam',
                'Studio Cam',
                'Studio Cam uses your camera for live video preview and effects.',
              )
            }
          >
            Camera
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              void askPrompt(
                'files:desktop',
                'com.resonaura.notes-sync',
                'Notes Sync',
                'Notes Sync reads attachments from your Desktop folder.',
              )
            }
          >
            Desktop Folder
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              void askPrompt(
                'screen-recording',
                'com.resonaura.recorder',
                'Screen Recorder',
                'Screen Recorder needs Screen & System Audio Recording to capture windows.',
              )
            }
          >
            Screen (Elevated)
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              void askPrompt(
                'accessibility',
                'com.resonaura.macros',
                'Window Macros',
                'Window Macros uses Accessibility to move and resize windows.',
              )
            }
          >
            Accessibility
          </Button>
        </Row>
      </LabeledContent>

      <LabeledContent label="Live Hardware (WebRTC)">
        <Row gapPx={6} wrap>
          <Button
            size="sm"
            variant={hasActive('com.resonaura.meet', 'camera') ? 'primary' : 'secondary'}
            onClick={() =>
              void toggleStream({
                kind: 'camera',
                client: 'com.resonaura.meet',
                appName: 'Yuzu Meet',
                deviceName: 'FaceTime HD / WebRTC Camera',
                real: true,
              })
            }
          >
            {hasActive('com.resonaura.meet', 'camera') ? 'Stop Real Cam' : 'Real Webcam'}
          </Button>
          <Button
            size="sm"
            variant={hasActive('com.resonaura.meet', 'microphone') ? 'primary' : 'secondary'}
            onClick={() =>
              void toggleStream({
                kind: 'microphone',
                client: 'com.resonaura.meet',
                appName: 'Yuzu Meet',
                deviceName: 'WebRTC Microphone',
                real: true,
              })
            }
          >
            {hasActive('com.resonaura.meet', 'microphone') ? 'Stop Real Mic' : 'Real Mic'}
          </Button>
          <Button
            size="sm"
            variant={hasActive('com.resonaura.meet', 'screen') ? 'primary' : 'secondary'}
            onClick={() =>
              void toggleStream({
                kind: 'screen',
                client: 'com.resonaura.meet',
                appName: 'Yuzu Meet',
                deviceName: 'Primary Display',
                real: true,
              })
            }
          >
            {hasActive('com.resonaura.meet', 'screen') ? 'Stop Share' : 'Share Screen'}
          </Button>
        </Row>
      </LabeledContent>

      <LabeledContent label="Simulated Apps">
        <Stack gapPx={6}>
          <Row gapPx={6} wrap>
            <Button
              size="sm"
              variant={hasActive('com.obsproject.Studio', 'camera') ? 'primary' : 'secondary'}
              onClick={() =>
                void toggleStream({
                  kind: 'camera',
                  client: 'com.obsproject.Studio',
                  appName: 'OBS Studio',
                  deviceName: 'Virtual Camera',
                  real: false,
                })
              }
            >
              {hasActive('com.obsproject.Studio', 'camera')
                ? 'Stop OBS Cam'
                : 'OBS Camera (2nd App)'}
            </Button>
            <Button
              size="sm"
              variant={hasActive('com.discordapp.Discord', 'microphone') ? 'primary' : 'secondary'}
              onClick={() =>
                void toggleStream({
                  kind: 'microphone',
                  client: 'com.discordapp.Discord',
                  appName: 'Discord',
                  deviceName: 'Built-in Microphone',
                  real: false,
                })
              }
            >
              {hasActive('com.discordapp.Discord', 'microphone')
                ? 'Stop Discord Mic'
                : 'Discord Mic-Only'}
            </Button>
            <Button
              size="sm"
              variant={hasActive('com.obsproject.Studio', 'screen') ? 'primary' : 'secondary'}
              onClick={() =>
                void toggleStream({
                  kind: 'screen',
                  client: 'com.obsproject.Studio',
                  appName: 'OBS Studio',
                  deviceName: 'Desktop 1',
                  real: false,
                })
              }
            >
              {hasActive('com.obsproject.Studio', 'screen')
                ? 'Stop OBS Screen'
                : 'OBS Screen Share'}
            </Button>
          </Row>
        </Stack>
      </LabeledContent>

      <LabeledContent label="Reset TCC Store">
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            privacy.reset('all');
            media.clearRecent?.();
            setStatusNote('Reset all TCC permissions and cleared recent activity.');
          }}
        >
          Reset All
        </Button>
      </LabeledContent>
    </Section>
  );
}
