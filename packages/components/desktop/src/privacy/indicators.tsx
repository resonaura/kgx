/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import {
  CameraEffectsPopover,
  ControlCenterPrivacyBanner,
  MicModePopover,
  PrivacyDot,
  PrivacyMenuPill,
  ScreenSharePopover,
  type BarStatus,
  type PrivacyBannerEntry,
} from '@kgx/shell';
import { mainScreen, type Screen } from '@kgx/spaces';
import { Box } from '@kgx/ui';
import { useShell, useShellSelector } from '../view/context.js';
import { BUILTIN_VIRTUAL_BACKGROUNDS } from './camfx-math.js';
import {
  DEFAULT_CAMERA_EFFECTS,
  DEFAULT_PRESENTER_OVERLAY,
  primaryIndicatorTone,
  toneOfKind,
  type AudioFxState,
  type CameraFxState,
  type MediaPrivacySession,
  type MediaPrivacyState,
  type MediaStreamKind,
  type PrivacyIndicatorTone,
} from './media-types.js';
import { useTranslation, useLocalize } from '../locale/i18n.js';

const EMPTY_MEDIA: MediaPrivacyState = { active: [], recent: [], cameraAvailable: false };
const EMPTY_AUDIO_FX: AudioFxState = {
  available: false,
  processing: false,
  backend: 'bypass',
  level: 0,
  devices: [],
  modesByClient: {},
};
const EMPTY_CAMERA_FX: CameraFxState = {
  available: false,
  processing: false,
  onnxReady: false,
  activeDeviceName: 'Built-in Camera',
  effectsByClient: {},
  presenter: DEFAULT_PRESENTER_OVERLAY,
  reactions: [],
  customBackgrounds: [],
};
const NOOP_SUBSCRIBE = (): (() => void) => () => undefined;
const READ_EMPTY = (): MediaPrivacyState => EMPTY_MEDIA;
const READ_EMPTY_AUDIO_FX = (): AudioFxState => EMPTY_AUDIO_FX;
const READ_EMPTY_CAMERA_FX = (): CameraFxState => EMPTY_CAMERA_FX;

function kindLabel(
  kind: MediaStreamKind,
): 'Camera' | 'Microphone' | 'System Audio Recording' | 'Screen Recording' {
  if (kind === 'camera') return 'Camera';
  if (kind === 'microphone') return 'Microphone';
  if (kind === 'system-audio') return 'System Audio Recording';
  return 'Screen Recording';
}

function kindIcon(kind: MediaStreamKind): string {
  if (kind === 'camera') return 'video';
  if (kind === 'microphone') return 'mic';
  return 'screen-share';
}

function backendLabelOf(backend: AudioFxState['backend']): string | undefined {
  if (backend === 'deepfilternet') return 'DeepFilterNet';
  if (backend === 'rnnoise') return 'RNNoise';
  if (backend === 'onnx') return 'ONNX';
  return undefined;
}

export interface PrivacyPopoverRenderers {
  readonly renderCamera?: (
    sessions: readonly MediaPrivacySession[],
    show: (id: string | null) => void,
  ) => React.ReactNode;
  readonly renderMic?: (
    sessions: readonly MediaPrivacySession[],
    show: (id: string | null) => void,
  ) => React.ReactNode;
  readonly renderScreen?: (
    sessions: readonly MediaPrivacySession[],
    show: (id: string | null) => void,
  ) => React.ReactNode;
}

const DEFAULT_RENDERERS: {
  renderCamera?: PrivacyPopoverRenderers['renderCamera'];
  renderMic?: PrivacyPopoverRenderers['renderMic'];
  renderScreen?: PrivacyPopoverRenderers['renderScreen'];
} = {};

export function registerPrivacyPopoverRenderers(renderers: PrivacyPopoverRenderers): void {
  if (renderers.renderCamera) DEFAULT_RENDERERS.renderCamera = renderers.renderCamera;
  if (renderers.renderMic) DEFAULT_RENDERERS.renderMic = renderers.renderMic;
  if (renderers.renderScreen) DEFAULT_RENDERERS.renderScreen = renderers.renderScreen;
}

function ConnectedMicPopover({
  sessions,
}: {
  readonly sessions: readonly MediaPrivacySession[];
}): React.ReactElement {
  const { audioFx } = useShell().ports;
  const distinctApps = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const s of sessions) if (!map.has(s.client)) map.set(s.client, s.appName);
    return [...map.entries()].map(([client, appName]) => ({ client, appName }));
  }, [sessions]);
  const [selectedClient, setSelectedClient] = React.useState<string>(
    () => distinctApps[0]?.client ?? '',
  );
  const effectiveClient = distinctApps.some((a) => a.client === selectedClient)
    ? selectedClient
    : (distinctApps[0]?.client ?? '');
  const activeApp = distinctApps.find((a) => a.client === effectiveClient);

  const fxState = React.useSyncExternalStore(
    audioFx ? audioFx.subscribe : NOOP_SUBSCRIBE,
    audioFx ? audioFx.state : READ_EMPTY_AUDIO_FX,
    audioFx ? audioFx.state : READ_EMPTY_AUDIO_FX,
  );

  const mode = audioFx?.modeFor(effectiveClient) ?? 'standard';

  return (
    <MicModePopover
      appName={activeApp?.appName ?? 'Microphone'}
      apps={distinctApps}
      selectedClient={effectiveClient}
      onSelectClient={setSelectedClient}
      mode={mode}
      level={fxState.level}
      backendLabel={backendLabelOf(fxState.backend)}
      devices={fxState.devices}
      onSelectMode={(nextMode) => audioFx?.setMode(effectiveClient, nextMode)}
      onSelectDevice={(deviceId) => audioFx?.selectDevice(deviceId)}
    />
  );
}

function ConnectedCameraPopover({
  sessions,
  allActive,
}: {
  readonly sessions: readonly MediaPrivacySession[];
  readonly allActive: readonly MediaPrivacySession[];
}): React.ReactElement {
  const t = useTranslation();
  const { cameraFx, audioFx, dialogs } = useShell().ports;
  const distinctApps = React.useMemo(() => {
    const map = new Map<string, { readonly appName: string; readonly deviceName: string }>();
    for (const s of sessions) {
      if (!map.has(s.client)) {
        map.set(s.client, { appName: s.appName, deviceName: s.deviceName ?? t('Built-in Camera') });
      }
    }
    return [...map.entries()].map(([client, info]) => ({ client, ...info }));
  }, [sessions, t]);

  const [selectedClient, setSelectedClient] = React.useState<string>(
    () => distinctApps[0]?.client ?? '',
  );
  const effectiveClient = distinctApps.some((a) => a.client === selectedClient)
    ? selectedClient
    : (distinctApps[0]?.client ?? '');
  const activeApp = distinctApps.find((a) => a.client === effectiveClient);

  const camState = React.useSyncExternalStore(
    cameraFx ? cameraFx.subscribe : NOOP_SUBSCRIBE,
    cameraFx ? cameraFx.state : READ_EMPTY_CAMERA_FX,
    cameraFx ? cameraFx.state : READ_EMPTY_CAMERA_FX,
  );
  const audioState = React.useSyncExternalStore(
    audioFx ? audioFx.subscribe : NOOP_SUBSCRIBE,
    audioFx ? audioFx.state : READ_EMPTY_AUDIO_FX,
    audioFx ? audioFx.state : READ_EMPTY_AUDIO_FX,
  );

  const effects =
    camState.effectsByClient[effectiveClient] ??
    cameraFx?.effectsFor(effectiveClient) ??
    DEFAULT_CAMERA_EFFECTS;
  const backgrounds = React.useMemo(
    () => [...BUILTIN_VIRTUAL_BACKGROUNDS, ...camState.customBackgrounds],
    [camState.customBackgrounds],
  );
  const sameAppUsesMic = allActive.some(
    (s) => s.kind === 'microphone' && s.client === effectiveClient,
  );

  const chooseCustomBackground = React.useCallback((): void => {
    if (!cameraFx) return;
    if (dialogs) {
      void dialogs
        .openPaths({
          title: t('Choose Custom Camera Background'),
          filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
        })
        .then((paths) => {
          const picked = paths?.[0];
          if (!picked) return;
          const label =
            picked
              .split('/')
              .at(-1)
              ?.replace(/\.[^.]+$/, '') || 'Custom';
          const spec = {
            kind: 'custom' as const,
            id: `custom-${Date.now()}`,
            label: label.slice(0, 18),
            value: picked,
          };
          cameraFx.addCustomBackground(spec);
          cameraFx.updateEffects(effectiveClient, { background: spec });
        });
      return;
    }
    // Fallback preset custom gradient card when file dialog port isn't mounted.
    const spec = {
      kind: 'gradient' as const,
      id: `custom-${Date.now()}`,
      label: t('Custom Studio'),
      value: '#1c2b4a',
      secondary: '#4a2854',
    };
    cameraFx.addCustomBackground(spec);
    cameraFx.updateEffects(effectiveClient, { background: spec });
  }, [cameraFx, dialogs, effectiveClient]);

  return (
    <CameraEffectsPopover
      appName={activeApp?.appName ?? t('Camera')}
      deviceName={activeApp?.deviceName ?? camState.activeDeviceName}
      apps={distinctApps.map(({ client, appName }) => ({ client, appName }))}
      selectedClient={effectiveClient}
      onSelectClient={setSelectedClient}
      effects={effects}
      backgrounds={backgrounds}
      onUpdateEffects={(patch) => cameraFx?.updateEffects(effectiveClient, patch)}
      onTriggerReaction={(kind) => cameraFx?.triggerReaction(effectiveClient, kind)}
      onChooseCustomBackground={chooseCustomBackground}
      attachPreview={cameraFx?.attachPreview}
      embeddedMic={
        sameAppUsesMic && audioFx
          ? {
              mode: audioFx.modeFor(effectiveClient),
              backendLabel: backendLabelOf(audioState.backend),
              onSelectMode: (mode) => audioFx.setMode(effectiveClient, mode),
            }
          : undefined
      }
    />
  );
}

function ConnectedScreenPopover({
  sessions,
  cameraAvailable,
}: {
  readonly sessions: readonly MediaPrivacySession[];
  readonly cameraAvailable: boolean;
}): React.ReactElement {
  const t = useTranslation();
  const { mediaPrivacy, cameraFx } = useShell().ports;
  const camState = React.useSyncExternalStore(
    cameraFx ? cameraFx.subscribe : NOOP_SUBSCRIBE,
    cameraFx ? cameraFx.state : READ_EMPTY_CAMERA_FX,
    cameraFx ? cameraFx.state : READ_EMPTY_CAMERA_FX,
  );
  const attachMini = React.useCallback(
    (canvas: HTMLCanvasElement) =>
      cameraFx?.attachPresenterPreview?.(canvas, 'mini') ?? (() => undefined),
    [cameraFx],
  );

  return (
    <ScreenSharePopover
      sessions={sessions.map((s) => ({
        id: s.id,
        appName: s.appName,
        detail: s.deviceName ?? t(kindLabel(s.kind)),
        audioOnly: s.kind === 'system-audio',
      }))}
      cameraAvailable={cameraAvailable}
      presenterMode={camState.presenter.mode}
      swapSide={camState.presenter.swapSide}
      fillBackground={camState.presenter.fillBackground}
      onStopSession={(id) => mediaPrivacy?.stopSession(id)}
      onPresenterModeChange={(mode) => cameraFx?.setPresenter({ mode })}
      onToggleSwapSide={() => cameraFx?.setPresenter({ swapSide: !camState.presenter.swapSide })}
      onToggleFillBackground={() =>
        cameraFx?.setPresenter({ fillBackground: !camState.presenter.fillBackground })
      }
      attachMiniPreview={cameraFx?.attachPresenterPreview ? attachMini : undefined}
    />
  );
}

export interface MediaPrivacyStatusModel {
  readonly state: MediaPrivacyState;
  readonly dotTone: PrivacyIndicatorTone | null;
  readonly pills: readonly BarStatus[];
  readonly banner: React.ReactNode;
}

/**
 * Computes coordinated macOS privacy indicators:
 * 1. Control Center Privacy Dot (`green` > `orange` > `purple`)
 * 2. Colored Menu Bar Pills (Green Camera with nested Mic indicator, Orange Mic-only, Purple Screen)
 * 3. Control Center Top Privacy Banner (active streams + 60-second `"Recently Used"` buffer)
 */
export function useMediaPrivacyStatus(
  open: string | null,
  show: (id: string | null) => void,
  locked: boolean,
): MediaPrivacyStatusModel {
  const t = useTranslation();
  const { mediaPrivacy } = useShell().ports;
  const media = React.useSyncExternalStore(
    mediaPrivacy ? mediaPrivacy.subscribe : NOOP_SUBSCRIBE,
    mediaPrivacy ? mediaPrivacy.state : READ_EMPTY,
    mediaPrivacy ? mediaPrivacy.state : READ_EMPTY,
  );

  return React.useMemo<MediaPrivacyStatusModel>(() => {
    const active = media.active;
    const dotTone = primaryIndicatorTone(active);

    const cameraSessions = active.filter((s) => s.kind === 'camera');
    const cameraClients = new Set(cameraSessions.map((s) => s.client));
    const cameraWithMic = active.some(
      (s) => s.kind === 'microphone' && cameraClients.has(s.client),
    );
    const micOnlySessions = active.filter(
      (s) => s.kind === 'microphone' && !cameraClients.has(s.client),
    );
    const screenSessions = active.filter((s) => s.kind === 'screen' || s.kind === 'system-audio');

    const pills: BarStatus[] = [];
    if (!locked) {
      if (cameraSessions.length > 0) {
        const distinctCamApps = new Set(cameraSessions.map((s) => s.client)).size;
        pills.push({
          id: 'privacy-camera',
          label: t('Video Menu'),
          symbol: (
            <PrivacyMenuPill
              tone="green"
              icon="video"
              withMicDot={cameraWithMic}
              count={distinctCamApps}
            />
          ),
          panel:
            open === 'privacy-camera'
              ? (DEFAULT_RENDERERS.renderCamera?.(cameraSessions, show) ?? (
                  <ConnectedCameraPopover sessions={cameraSessions} allActive={active} />
                ))
              : null,
        });
      }
      if (micOnlySessions.length > 0) {
        const distinctMicApps = new Set(micOnlySessions.map((s) => s.client)).size;
        pills.push({
          id: 'privacy-mic',
          label: t('Audio Menu'),
          symbol: <PrivacyMenuPill tone="orange" icon="mic" count={distinctMicApps} />,
          panel:
            open === 'privacy-mic'
              ? (DEFAULT_RENDERERS.renderMic?.(micOnlySessions, show) ?? (
                  <ConnectedMicPopover sessions={micOnlySessions} />
                ))
              : null,
        });
      }
      if (screenSessions.length > 0) {
        const distinctScreenApps = new Set(screenSessions.map((s) => s.client)).size;
        pills.push({
          id: 'privacy-screen',
          label: t('Screen Sharing'),
          symbol: <PrivacyMenuPill tone="purple" icon="screen-share" count={distinctScreenApps} />,
          panel:
            open === 'privacy-screen'
              ? (DEFAULT_RENDERERS.renderScreen?.(screenSessions, show) ?? (
                  <ConnectedScreenPopover
                    sessions={screenSessions}
                    cameraAvailable={media.cameraAvailable}
                  />
                ))
              : null,
        });
      }
    }

    const bannerEntries: PrivacyBannerEntry[] = [
      ...active.map((session): PrivacyBannerEntry => {
        const targetId =
          session.kind === 'camera'
            ? 'privacy-camera'
            : session.kind === 'microphone'
              ? cameraClients.has(session.client)
                ? 'privacy-camera'
                : 'privacy-mic'
              : 'privacy-screen';
        return {
          id: session.id,
          tone: toneOfKind(session.kind),
          icon: kindIcon(session.kind),
          appName: session.appName,
          detail: t(kindLabel(session.kind)),
          onActivate: () => show(targetId),
        };
      }),
      ...media.recent.slice(0, 3).map((entry): PrivacyBannerEntry => ({
        id: entry.id,
        tone: toneOfKind(entry.kind),
        icon: kindIcon(entry.kind),
        appName: entry.appName,
        detail: t('{kind} · Recently Used', { kind: t(kindLabel(entry.kind)) }),
        recent: true,
      })),
    ];

    const banner =
      bannerEntries.length > 0 ? <ControlCenterPrivacyBanner entries={bannerEntries} /> : undefined;

    return { state: media, dotTone, pills, banner };
  }, [locked, media, open, show, t]);
}

/**
 * Fullscreen-persistent Privacy Dot rendered at top-right when the Menu Bar is auto-hidden in
 * fullscreen mode. Always visible on the primary display; respects `indicatorsOnExternalDisplays`
 * on secondary displays.
 */
export const FullscreenPrivacyDot = React.memo(function FullscreenPrivacyDot({
  screen,
}: {
  readonly screen: Screen;
}): React.ReactElement | null {
  const localize = useLocalize();
  const t = useTranslation();
  const { mediaPrivacy, privacy } = useShell().ports;
  const isPrimary = useShellSelector((s) => mainScreen(s.desktop).id === screen.id);
  const media = React.useSyncExternalStore(
    mediaPrivacy ? mediaPrivacy.subscribe : NOOP_SUBSCRIBE,
    mediaPrivacy ? mediaPrivacy.state : READ_EMPTY,
    mediaPrivacy ? mediaPrivacy.state : READ_EMPTY,
  );
  const allowExternal = React.useSyncExternalStore(
    privacy ? privacy.subscribe : NOOP_SUBSCRIBE,
    () => privacy?.state().indicatorsOnExternalDisplays ?? true,
    () => true,
  );

  const tone = primaryIndicatorTone(media.active);
  if (!tone) return null;
  if (!isPrimary && !allowExternal) return null;

  return (
    <Box
      dataKind="fullscreen-privacy-dot"
      style={{
        layout: {
          position: 'absolute',
          inset: { top: px(10), right: px(14) },
          zIndex: 6001,
        },
        pointerEvents: 'none',
      }}
    >
      <PrivacyDot
        tone={tone}
        size={7}
        label={t('Privacy indicator: {name}', { name: localize(tone) })}
      />
    </Box>
  );
});
