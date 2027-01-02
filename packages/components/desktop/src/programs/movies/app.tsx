/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostMotionLayerHandle, HostVideoProps, KgxScrollHandle } from '@kgx/host';
import { insets, pct, px, SolidMaterial } from '@kgx/ir';
import { UnifiedMediaPlayer } from '@kgx/shell';
import {
  Box,
  Button,
  Chip,
  KgxIcon,
  KgxSpinner,
  KgxUiThemeScope,
  ProgressiveBlur,
  Row,
  ScrollView,
  SegmentedControl,
  Stack,
  Text,
  VideoSurface,
  WINDOW_HEADER_HEIGHT,
  WINDOW_LIGHTS_INSET,
  WindowControls,
} from '@kgx/ui';
import type { ProgramWindow } from '../host.js';
import { MenuTool } from '../tools.js';
import { AccountsModal, CinemaSettingsModal } from './accounts-modal.js';
import { MoviesDiscoverView, MoviesLibraryView, MoviesSearchView } from './browse.js';
import { CINEMA_BG, CINEMA_INK, CINEMA_MUTED, preferredArtworkUrl } from './cards.js';
import { MovieDetailView } from './detail.js';
import { MoviesHomeView } from './home.js';
import { sampleTopBackdropTone } from './ratings.js';
import type { MoviesSession } from './session.js';
import { createBrowserVideoFrameSource, useRemoteSubtitleCue } from './trailer-frames.js';
import type { MoviesNavTab } from './types.js';

export interface StreamFrameSourceRequest {
  readonly url: string;
  readonly startSec: number;
  readonly getStartSec?: () => number;
  readonly rate: number;
  readonly volume: number;
  readonly muted: boolean;
  readonly playing?: boolean;
  readonly onMetrics?: (metrics: {
    readonly ok: boolean;
    readonly ttffMs?: number;
    readonly fps?: number;
    readonly stalled: boolean;
  }) => void;
}

export interface MoviesAppProps {
  readonly window?: ProgramWindow;
  readonly session: MoviesSession;
  readonly onTriggerCast?: () => void;
  readonly createStreamFrameSource?: (
    req: StreamFrameSourceRequest,
  ) => HostVideoProps['frameSource'];
}

const NAV_TABS: readonly { readonly value: MoviesNavTab; readonly label: string }[] = [
  { value: 'home', label: 'Watch Now' },
  { value: 'library', label: 'Library' },
  { value: 'discover', label: 'Discover' },
  { value: 'search', label: 'Search' },
];

/**
 * Native YuzuOS `Cinema` application using `@kgx/ui` `WindowControls`, `SegmentedControl`,
 * `Button`, `Badge`, `Card`, `Chip`, `ToggleButton`, `KgxSearchField`, `AlertDialog`, official
 * trailer playback, and the shared `@kgx/shell` `UnifiedMediaPlayer`.
 */
export function MoviesApp({
  window,
  session,
  onTriggerCast,
  createStreamFrameSource,
}: MoviesAppProps): React.ReactElement {
  const state = React.useSyncExternalStore(session.subscribe, session.get, session.get);
  const scrollRef = React.useRef<KgxScrollHandle | null>(null);
  const [heroTopTone, setHeroTopTone] = React.useState<'light' | 'dark'>('dark');
  const [scrolledPastHero, setScrolledPastHero] = React.useState(false);
  const [scrollWin, setScrollWin] = React.useState({ top: 0, height: 820 });
  const blurLayerRef = React.useRef<HostMotionLayerHandle | null>(null);
  const [seekGen, setSeekGen] = React.useState(0);
  const pb = state.playback;
  const activePlaybackSource = pb
    ? (pb.sources.find((s) => s.id === pb.activeSourceId) ?? pb.sources[0])
    : undefined;
  const playbackUrl = activePlaybackSource?.url;
  const playbackStartRef = React.useRef(0);
  playbackStartRef.current = pb?.time ?? 0;
  const volumeBucket = Math.round((pb?.volume ?? 0.85) * 10);
  const streamFrameSource = React.useMemo(() => {
    if (!createStreamFrameSource || !pb || !playbackUrl) return undefined;
    return createStreamFrameSource({
      url: playbackUrl,
      startSec: playbackStartRef.current,
      getStartSec: () => playbackStartRef.current,
      rate: pb.rate,
      volume: volumeBucket / 10,
      muted: pb.muted,
      onMetrics: (m) => session.reportPlaybackMetrics(m),
    });
  }, [createStreamFrameSource, playbackUrl, pb?.rate, pb?.muted, volumeBucket, seekGen, session]);
  const activeSubtitleUrl =
    pb && pb.activeSubtitleId
      ? activePlaybackSource?.subtitleTracks.find((s) => s.id === pb.activeSubtitleId)?.url
      : undefined;
  const remoteCueText = useRemoteSubtitleCue(
    activeSubtitleUrl,
    (pb?.time ?? 0) + (pb?.subtitleStyle.offsetSec ?? 0),
  );
  const trailer = state.activeTrailer;
  const isHome = state.tab === 'home' && !state.selectedDetail;
  const activeHeroBackdrop = isHome && state.home.hero
    ? preferredArtworkUrl(state.home.hero, 'backdrop', state.preferences.resolveMetadataExternally) : undefined;
  const handleSeek = React.useCallback((sec: number) => {
    playbackStartRef.current = sec; session.seekPlayback(sec); setSeekGen((n) => n + 1);
  }, [session]);

  React.useEffect(() => {
    setHeroTopTone('dark');
    if (!activeHeroBackdrop) return undefined;
    let cancelled = false;
    void sampleTopBackdropTone(activeHeroBackdrop).then((tone) => {
      if (!cancelled) setHeroTopTone(tone);
    });
    return () => {
      cancelled = true;
    };
  }, [activeHeroBackdrop]);

  React.useEffect(() => {
    const top = scrollRef.current?.scrollTop ?? 0;
    const height = scrollRef.current?.clientHeight ?? 0;
    blurLayerRef.current?.set({ opacity: isHome ? Math.min(1, Math.max(0, top / 72)) : 1 });
    if (!activeHeroBackdrop) setScrolledPastHero(false);
    setScrollWin((prev) => {
      const qTop = Math.floor(top / 160) * 160;
      const qH = height > 0 ? Math.max(480, Math.round(height / 80) * 80) : prev.height;
      return prev.top === qTop && prev.height === qH ? prev : { top: qTop, height: qH };
    });
  }, [isHome, activeHeroBackdrop, state.tab, state.selectedDetail]);

  const handleViewportScroll = React.useCallback(() => {
    const node = scrollRef.current;
    if (!node) return;
    const top = node.scrollTop;
    if (isHome) blurLayerRef.current?.set({ opacity: Math.min(1, Math.max(0, top / 72)) });
    const past = top > 380;
    setScrolledPastHero((prev) => (prev === past ? prev : past));
    const qTop = Math.floor(top / 160) * 160;
    const qH = node.clientHeight > 0 ? Math.max(480, Math.round(node.clientHeight / 80) * 80) : 820;
    setScrollWin((prev) => (prev.top === qTop && prev.height === qH ? prev : { top: qTop, height: qH }));
  }, [isHome]);

  const headerMode: 'light' | 'dark' =
    activeHeroBackdrop && !scrolledPastHero ? heroTopTone : 'dark';
  const activeTrailerEntry = trailer
    ? (trailer.trailers.find((t) => t.id === trailer.activeTrailerId) ?? trailer.trailers[0])
    : undefined;
  const trailerFrameUrl = activeTrailerEntry?.previewUrl ?? trailer?.item.previewVideoUrl;
  const trailerFrameSource = React.useMemo(
    () => createBrowserVideoFrameSource(trailerFrameUrl, { loop: false, muted: false }),
    [trailerFrameUrl],
  );

  const connectedCount =
    (state.accounts.jellyfinConnected ? 1 : 0) +
    (state.accounts.cubConnected ? 1 : 0) +
    (state.accounts.localFolders.length > 0 ? 1 : 0);
  const moreItems = React.useMemo(
    () => [
      { id: 'settings', label: 'Cinema Settings…', shortcut: '⌘,', onSelect: () => session.setSettingsOpen(true) },
      {
        id: 'sources',
        label: connectedCount > 0 ? `Sources & Accounts (${connectedCount})…` : 'Sources & Accounts…',
        onSelect: () => session.setAccountsOpen(true),
      },
      'separator' as const,
      { id: 'refresh', label: 'Refresh Catalog', shortcut: '⌘R', onSelect: () => void session.refresh() },
    ],
    [connectedCount, session],
  );

  React.useEffect(() => {
    if (!pb?.playing || streamFrameSource) return undefined;
    const timer = setInterval(() => {
      const cur = session.get().playback;
      if (!cur || !cur.playing) return;
      const next = cur.time + 0.5 * cur.rate;
      session.updatePlaybackTime(next >= cur.duration ? 0 : next);
    }, 500);
    return () => clearInterval(timer);
  }, [pb?.playing, pb?.rate, session, streamFrameSource]);

  if (trailer && activeTrailerEntry) {
    const active = activeTrailerEntry;
    return (
      <Box
        dataKind="cinema-trailer-player"
        style={{
          layout: {
            display: 'flex',
            direction: 'column',
            width: pct(100),
            height: pct(100),
            overflow: 'hidden',
          },
          material: new SolidMaterial(CINEMA_BG),
        }}
      >
        <Row
          justify="between"
          align="center"
          gapPx={12}
          style={{
            layout: {
              width: pct(100),
              height: px(WINDOW_HEADER_HEIGHT),
              padding: insets(0, 16, 0, window?.controls ? WINDOW_LIGHTS_INSET : 16),
              flexShrink: 0,
            },
          }}
        >
          <Row align="center" gapPx={12}>
            {window?.controls && <WindowControls {...window.controls} />}
            <Button variant="ghost" size="sm" onPress={session.closeTrailer}>
              <Row align="center" gapPx={5}>
                <KgxIcon name="arrow-left" size={14} />
                <Text size={12.5} weight={600}>
                  Done
                </Text>
              </Row>
            </Button>
          </Row>
          <Stack align="center" gapPx={0} style={{ layout: { minWidth: px(0) } }}>
            <Text
              size={13.5}
              weight={700}
              style={{ typography: { color: CINEMA_INK, truncate: true } }}
            >
              {trailer.item.title}
            </Text>
            <Text size={11} style={{ typography: { color: CINEMA_MUTED, truncate: true } }}>
              {active.title}
            </Text>
          </Stack>
          <Box style={{ layout: { minWidth: px(120), display: 'flex', justifyContent: 'end' } }}>
            {trailer.trailers.length > 1 && (
              <SegmentedControl<string>
                size="sm"
                aria-label="Select trailer"
                value={active.id}
                options={trailer.trailers.map((t, i) => ({
                  value: t.id,
                  label: `Trailer ${i + 1}`,
                }))}
                onValueChange={session.selectTrailer}
              />
            )}
          </Box>
        </Row>
        <Box style={{ layout: { flexGrow: 1, width: pct(100), minHeight: px(0) } }}>
          <VideoSurface
            key={active.id}
            src={active.url}
            frameSource={trailerFrameSource}
            poster={trailer.item.backdrop}
            autoPlay
            controls
            playsInline
            objectFit="contain"
            style={{ layout: { width: pct(100), height: pct(100) } }}
          />
        </Box>
      </Box>
    );
  }

  if (pb) {
    const activeSource = activePlaybackSource;
    const cueList =
      pb.activeSubtitleId && activeSource?.sampleCues
        ? activeSource.sampleCues[pb.activeSubtitleId]
        : undefined;
    const cueIndex = cueList?.length
      ? Math.floor((pb.time + pb.subtitleStyle.offsetSec) / 5) % cueList.length
      : -1;
    const activeCueText =
      remoteCueText ??
      (cueList && cueIndex >= 0 ? cueList[(cueIndex + cueList.length) % cueList.length] : undefined);

    return (
      <Box
        dataKind="cinema-player"
        style={{ layout: { width: pct(100), height: pct(100), overflow: 'hidden' } }}
      >
        <UnifiedMediaPlayer
          src={activeSource?.url}
          frameSource={streamFrameSource}
          poster={pb.item.backdrop ?? pb.item.poster}
          mode="cinema"
          state={{
            title: pb.episodeTitle
              ? `${pb.item.title} · S${pb.season}E${pb.episode} ${pb.episodeTitle}`
              : pb.item.title,
            subtitle: `${pb.item.year} · ${pb.item.genres.slice(0, 2).join(' · ')}`,
            playing: pb.playing,
            time: pb.time,
            duration: pb.duration,
            bufferedSec: Math.min(pb.duration, pb.time + 160),
            rate: pb.rate,
            volume: pb.volume,
            muted: pb.muted,
            aspect: pb.aspect,
            pip: pb.pip,
            casting: pb.casting,
            sources: pb.sources,
            activeSourceId: pb.activeSourceId,
            audioTracks: activeSource?.audioTracks,
            activeAudioId: pb.activeAudioId,
            subtitleTracks: activeSource?.subtitleTracks,
            activeSubtitleId: pb.activeSubtitleId,
            subtitleStyle: pb.subtitleStyle,
            chapters: activeSource?.chapters,
            activeCueText,
          }}
          callbacks={{
            onPlayPause: session.togglePlayPause,
            onSeek: handleSeek,
            onProgress: session.updatePlaybackTime,
            onVolumeChange: session.setVolume,
            onMuteToggle: session.toggleMute,
            onRateChange: session.setRate,
            onAspectChange: session.setAspect,
            onSelectSource: session.switchSource,
            onSelectAudio: session.selectAudioTrack,
            onSelectSubtitle: session.selectSubtitleTrack,
            onSubtitleStyleChange: session.setSubtitleStyle,
            onTogglePip: session.togglePip,
            onTriggerCast: () => {
              session.toggleCasting();
              onTriggerCast?.();
            },
            onClose: session.closePlayback,
          }}
        />
      </Box>
    );
  }

  return (
    <Box
      dataKind="cinema-app"
      style={{
        layout: {
          position: 'relative',
          display: 'flex',
          direction: 'column',
          width: pct(100),
          height: pct(100),
          overflow: 'hidden',
        },
        material: new SolidMaterial(CINEMA_BG),
      }}
    >
      {/* Full-bleed scroll viewport sits behind the floating vibrancy header */}
      {state.loading && state.home.items.length === 0 ? (
        <Row
          justify="center"
          align="center"
          style={{
            layout: {
              flexGrow: 1,
              width: pct(100),
              minHeight: px(0),
              padding: insets(WINDOW_HEADER_HEIGHT, 0, 0, 0),
            },
          }}
        >
          <KgxSpinner size={24} />
        </Row>
      ) : (
        <ScrollView
          scrollRef={scrollRef}
          onScroll={handleViewportScroll}
          style={{ layout: { flexGrow: 1, width: pct(100), minHeight: px(0) } }}
        >
          {state.error && (
            <Box
              style={{
                layout: {
                  padding: insets(
                    state.tab === 'home' && !state.selectedDetail ? WINDOW_HEADER_HEIGHT + 8 : 8,
                    22,
                    8,
                    22,
                  ),
                },
              }}
            >
              <Chip size="md" color="danger" variant="soft">
                {state.error}
              </Chip>
            </Box>
          )}

          {state.selectedDetail ? (
            <Box style={{ layout: { width: pct(100), padding: insets(WINDOW_HEADER_HEIGHT, 0, 0, 0) } }}>
              <MovieDetailView item={state.selectedDetail} state={state} session={session} />
            </Box>
          ) : state.tab === 'home' ? (
            <MoviesHomeView state={state} session={session} scrollTop={scrollWin.top} viewportHeight={scrollWin.height} />
          ) : (
            <Box style={{ layout: { width: pct(100), padding: insets(WINDOW_HEADER_HEIGHT, 0, 0, 0) } }}>
              {state.tab === 'library' ? (
                <MoviesLibraryView state={state} session={session} scrollTop={scrollWin.top} viewportHeight={scrollWin.height} />
              ) : state.tab === 'discover' ? (
                <MoviesDiscoverView state={state} session={session} scrollTop={scrollWin.top} viewportHeight={scrollWin.height} />
              ) : (
                <MoviesSearchView state={state} session={session} scrollTop={scrollWin.top} viewportHeight={scrollWin.height} />
              )}
            </Box>
          )}
        </ScrollView>
      )}

      {/* Floating Window Titlebar with clear Vibrancy blur (imperatively faded on Home scroll, zero re-renders) */}
      <Box
        motionLayer={{ opacity: isHome ? 0 : 1 }}
        motionLayerRef={blurLayerRef}
        style={{
          layout: {
            position: 'absolute',
            inset: { top: px(0), left: px(0), right: px(0) },
            height: px(WINDOW_HEADER_HEIGHT + 24),
            zIndex: 20,
          },
          pointerEvents: 'none',
        }}
      >
        <ProgressiveBlur
          maxRadius={14}
          edge="top"
          style={{
            layout: { position: 'absolute', inset: insets(0) },
            pointerEvents: 'none',
          }}
        />
      </Box>

      {/* Adaptive header controls mirror the desktop Menu Bar's KgxUiThemeScope tone switching */}
      <KgxUiThemeScope mode={headerMode}>
        <Row
          justify="between"
          align="center"
          style={{
            layout: {
              position: 'absolute',
              inset: { top: px(0), left: px(0), right: px(0) },
              width: pct(100),
              height: px(WINDOW_HEADER_HEIGHT),
              padding: insets(0, 16, 0, window?.controls ? WINDOW_LIGHTS_INSET : 16),
              flexShrink: 0,
              zIndex: 25,
            },
          }}
        >
          <Box style={{ layout: { minWidth: px(120) } }}>
            {window?.controls && <WindowControls {...window.controls} />}
          </Box>

          <SegmentedControl<MoviesNavTab>
            size="sm"
            purpose="tabs"
            aria-label="Cinema navigation"
            value={state.selectedDetail ? null : state.tab}
            options={NAV_TABS}
            onValueChange={session.setTab}
          />

          <Row justify="end" align="center" style={{ layout: { minWidth: px(120) } }}>
            <MenuTool label="More" icon="more-horizontal" items={moreItems} />
          </Row>
        </Row>
      </KgxUiThemeScope>

      <CinemaSettingsModal state={state} session={session} />
      <AccountsModal state={state} session={session} />
    </Box>
  );
}
