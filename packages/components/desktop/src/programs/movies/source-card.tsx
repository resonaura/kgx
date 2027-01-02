/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import {
  AlertDialog,
  Box,
  Button,
  Card,
  Chip,
  Image,
  KgxIcon,
  KgxSpinner,
  Pressable,
  Row,
  ScrollShadow,
  Section,
  Stack,
  Text,
  ToggleButton,
} from '@kgx/ui';
import {
  CINEMA_CARD,
  CINEMA_HAIRLINE,
  CINEMA_INK,
  CINEMA_MUTED,
  CINEMA_PILL_INK,
  CINEMA_PRIMARY_BUTTON_STYLE,
} from './cards.js';
import type { MovieItem, MovieSourceOption, MovieTrailer } from './types.js';

const QUALITY_ORDER: readonly string[] = ['4k', '2160p', '1440p', '1080p', '720p', '480p', '360p'];

export function qualityRank(quality: string): number {
  const idx = QUALITY_ORDER.indexOf(quality.trim().toLowerCase());
  return idx >= 0 ? idx : QUALITY_ORDER.length;
}

export function displayQualityBadge(quality: string): string {
  const q = quality.trim();
  return /^2160p$/i.test(q) ? '4K' : q || 'Auto';
}

/** Ranks audio tracks so full dubbing is always prioritized by default over multi-voice or original. */
export function dubPriorityRank(label: string, dub?: string): number {
  const s = `${label} ${dub ?? ''}`.toLowerCase();
  if (/\bdub(?:bing|bed)?\b|дубл(?:яж|ирован|\.|ован)/i.test(s)) return 0;
  if (/\b(?:mvo|licensed|multi[- ]?voice|проф|лиценз|полн(?:ый|ое))/i.test(s)) return 1;
  if (/\borig(?:inal)?\b|оригин/i.test(s)) return 3;
  return 2;
}

function bestByDub<T extends { readonly label: string; readonly dub?: string }>(tracks: readonly T[]): T | undefined {
  if (tracks.length === 0) return undefined;
  return [...tracks].sort((a, b) => dubPriorityRank(a.label, a.dub) - dubPriorityRank(b.label, b.dub))[0];
}

export function matchingAudioId(
  source: MovieSourceOption,
  preferredLabel?: string,
  preferredLangs?: readonly string[],
): string | undefined {
  const target = (preferredLabel ?? '').trim().toLowerCase();
  if (target) {
    const exact = source.audioTracks.find((a) => a.label.trim().toLowerCase() === target);
    if (exact) return exact.id;
    const partial = source.audioTracks.find((a) => a.label.trim().toLowerCase().includes(target));
    if (partial) return partial.id;
  }
  for (const raw of preferredLangs ?? []) {
    const lang = raw.trim().toLowerCase();
    if (!lang || lang === 'auto') continue;
    const langMatches = source.audioTracks.filter((a) => a.language.toLowerCase().startsWith(lang));
    if (langMatches.length > 0) return bestByDub(langMatches)?.id;
    if (lang === 'en') {
      const orig = source.audioTracks.find((a) => /orig|оригин|english|англ/i.test(a.label));
      if (orig) return orig.id;
    }
  }
  const bestDub = bestByDub(source.audioTracks);
  if (bestDub && dubPriorityRank(bestDub.label, bestDub.dub) <= 1) return bestDub.id;
  const labelTarget = source.label.trim().toLowerCase();
  if (labelTarget) {
    const bySource = source.audioTracks.find((a) => a.label.trim().toLowerCase() === labelTarget);
    if (bySource) return bySource.id;
  }
  return bestDub?.id ?? source.audioTracks[0]?.id;
}

export function matchingSubtitleId(
  source: MovieSourceOption,
  preferredLangs?: readonly string[],
  mode: 'auto' | 'off' | 'custom' = 'auto',
): string | null {
  if (mode === 'off') return null;
  if (mode === 'custom' && preferredLangs && preferredLangs.length > 0) {
    for (const raw of preferredLangs) {
      const lang = raw.trim().toLowerCase();
      if (!lang) continue;
      const exact = source.subtitleTracks.find((s) => s.language.toLowerCase().startsWith(lang));
      if (exact) return exact.id;
    }
    return null;
  }
  return source.subtitleTracks[0]?.id ?? null;
}

export function mergeSourcePlaceholders(
  fresh: readonly MovieSourceOption[],
  existing: readonly MovieSourceOption[],
): readonly MovieSourceOption[] {
  const loaded = new Set(
    fresh.filter((s) => s.provider === 'lampa').map((s) => (s.server ?? s.label).toLowerCase()),
  );
  const keep = existing.filter(
    (s) => s.provider === 'lampa' && s.server && !loaded.has(s.server.toLowerCase()),
  );
  return keep.length > 0 ? [...fresh, ...keep] : fresh;
}

function sourcePriorityTier(source: MovieSourceOption): number {
  if (source.provider === 'local') return 0;
  if (source.provider === 'jellyfin') {
    return /hls/i.test(source.label) ? 2 : 1;
  }
  return 3;
}

export function pickResolvedSource(
  resolved: readonly MovieSourceOption[],
  preferredQuality?: string,
): MovieSourceOption | undefined {
  const playable = resolved.filter((s) => Boolean(s.url));
  if (playable.length === 0) return undefined;
  const bestTier = Math.min(...playable.map(sourcePriorityTier));
  const tierSources = playable.filter((s) => sourcePriorityTier(s) === bestTier);
  const firstServer = (tierSources[0]?.server ?? tierSources[0]?.label ?? '').trim().toLowerCase();
  const topGroup =
    bestTier === 3 && firstServer
      ? tierSources.filter((s) => (s.server ?? s.label).trim().toLowerCase() === firstServer)
      : tierSources;
  if (preferredQuality) {
    const exact = topGroup.find((s) => s.quality === preferredQuality);
    if (exact) return exact;
  }
  return [...topGroup].sort((a, b) => qualityRank(a.quality) - qualityRank(b.quality))[0];
}

export interface GroupedSourceCardItem {
  readonly primary: MovieSourceOption;
  readonly title: string;
  readonly subtitle?: string;
  readonly qualityBadge: string;
  readonly hdr: boolean;
  readonly detail: string;
  readonly audioCount: number;
  readonly subtitleCount: number;
}

/** Groups multi-quality variants from the same provider into one clean tile per source. */
export function groupSourcesForDisplay(
  sources: readonly MovieSourceOption[],
): readonly GroupedSourceCardItem[] {
  const groups = new Map<string, MovieSourceOption[]>();
  for (const src of sources) {
    const key =
      src.provider === 'lampa'
        ? `online:${(src.server ?? src.label).trim().toLowerCase()}`
        : `${src.provider}:${(src.server ?? src.id).trim().toLowerCase()}`;
    const list = groups.get(key) ?? [];
    list.push(src);
    groups.set(key, list);
  }
  const out: GroupedSourceCardItem[] = [];
  for (const list of groups.values()) {
    const sorted = [...list].sort((a, b) => qualityRank(a.quality) - qualityRank(b.quality));
    const primary = sorted.find((s) => Boolean(s.url)) ?? sorted[0]!;
    const qualities = [...new Set(sorted.map((s) => s.quality).filter(Boolean))];
    const hdr = sorted.some((s) => Boolean(s.hdr));
    const title = primary.server || primary.label || 'Online';
    const subtitle =
      primary.server && primary.label && primary.label !== primary.server
        ? primary.label
        : primary.provider === 'jellyfin'
          ? 'Media Server'
          : primary.provider === 'local'
            ? 'Local Library'
            : undefined;
    const detail = !primary.url
      ? (primary.detail ?? 'Select to load streams')
      : qualities.length > 1
        ? qualities.slice(0, 4).join(' · ')
        : (primary.detail ??
          `${primary.audioTracks.length || 1} Audio · ${primary.subtitleTracks.length} Subtitles`);
    out.push({
      primary,
      title,
      subtitle,
      qualityBadge: displayQualityBadge(primary.quality),
      hdr,
      detail,
      audioCount: primary.audioTracks.length,
      subtitleCount: primary.subtitleTracks.length,
    });
  }
  return out;
}

/** Native `@kgx/ui` `Card` source tile in Cinema's "Available On" selector strip. */
export function SourceCard({
  source,
  grouped,
  onPlay,
}: {
  readonly source: MovieSourceOption;
  readonly grouped?: GroupedSourceCardItem;
  readonly onPlay: () => void;
}): React.ReactElement {
  const iconName =
    source.provider === 'local'
      ? 'hard-drive'
      : source.provider === 'jellyfin'
        ? 'monitor'
        : 'globe';
  const title = grouped?.title ?? source.server ?? source.label;
  const subtitle = grouped ? grouped.subtitle : source.server && source.label !== source.server ? source.label : undefined;
  const badge = grouped ? grouped.qualityBadge : displayQualityBadge(source.quality);
  const hdr = grouped?.hdr ?? Boolean(source.hdr);
  const detail =
    grouped?.detail ??
    source.detail ??
    `${source.audioTracks.length || 1} Audio · ${source.subtitleTracks.length} Subtitles`;
  const audioCount = grouped?.audioCount ?? source.audioTracks.length;
  const subCount = grouped?.subtitleCount ?? source.subtitleTracks.length;

  return (
    <Pressable
      ariaLabel={`Play from ${title}`}
      onActivate={onPlay}
      style={{ layout: { minWidth: px(244), maxWidth: px(310) } }}
    >
      <Card
        variant="plain"
        style={{
          layout: { width: pct(100), padding: insets(13, 15) },
          material: new SolidMaterial(CINEMA_CARD),
          border: { width: 1, style: 'solid', color: CINEMA_HAIRLINE },
          states: {
            hover: {
              material: new SolidMaterial(rgba(255, 255, 255, 0.09)),
              border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.28) },
            },
          },
        }}
      >
        <Stack gapPx={8} style={{ layout: { width: pct(100) } }}>
          <Row justify="between" align="center" gapPx={8}>
            <Row align="center" gapPx={8}>
              <KgxIcon name={iconName} size={15} color={CINEMA_INK} />
              <Stack gapPx={1}>
                <Text size={13} weight={700} style={{ typography: { color: CINEMA_INK } }}>
                  {title}
                </Text>
                {subtitle && (
                  <Text size={10.5} style={{ typography: { color: CINEMA_MUTED } }}>
                    {subtitle}
                  </Text>
                )}
              </Stack>
            </Row>
            <Chip size="sm" variant="secondary">
              {`${badge}${hdr ? ' HDR' : ''}`}
            </Chip>
          </Row>
          <Text size={11.5} style={{ typography: { color: CINEMA_MUTED } }}>
            {detail}
          </Text>
          <Row justify="between" align="center">
            <Text size={11} style={{ typography: { color: CINEMA_MUTED } }}>
              {source.url
                ? `${audioCount || 1} audio · ${subCount} subs`
                : 'Ready on demand'}
            </Text>
            <Row align="center" gapPx={4}>
              <KgxIcon name="play" size={11} color={CINEMA_INK} />
              <Text
                size={11.5}
                weight={700}
                style={{ typography: { color: CINEMA_INK } }}
              >
                {source.url ? 'Play Now' : 'Load & Play'}
              </Text>
            </Row>
          </Row>
        </Stack>
      </Card>
    </Pressable>
  );
}

/** Horizontal rail of official YouTube trailers & clips with play overlays. */
export function TrailersRail({
  trailers,
  onPlay,
}: {
  readonly trailers: readonly MovieTrailer[];
  readonly onPlay: (trailerId: string) => void;
}): React.ReactElement | null {
  if (trailers.length === 0) return null;
  return (
    <Stack gapPx={10}>
      <Text size={17} weight={700} style={{ typography: { color: CINEMA_INK } }}>
        Trailers & Clips
      </Text>
      <ScrollShadow
        orientation="horizontal"
        variant="fade"
        size={48}
        hideScrollBar
        style={{
          layout: {
            width: pct(100),
            direction: 'row',
            gap: px(12),
            padding: insets(2, 16, 8, 2),
          },
        }}
      >
        {trailers.map((tr) => (
          <Pressable
            key={tr.id}
            ariaLabel={`Play ${tr.title}`}
            onActivate={() => onPlay(tr.id)}
            style={{ layout: { width: px(244), flexShrink: 0 } }}
          >
            <Card
              variant="plain"
              style={{
                layout: { width: pct(100), overflow: 'hidden', padding: insets(0) },
                material: new SolidMaterial(CINEMA_CARD),
                border: { width: 1, style: 'solid', color: CINEMA_HAIRLINE },
              }}
            >
              <Box style={{ layout: { position: 'relative', width: pct(100), height: px(136) } }}>
                <Image
                  src={tr.thumbnail}
                  alt={tr.title}
                  objectFit="cover"
                  transitionMs={320}
                  style={{ layout: { width: pct(100), height: pct(100) } }}
                />
                <Row
                  justify="center"
                  align="center"
                  style={{
                    layout: { position: 'absolute', inset: insets(0) },
                    material: new SolidMaterial(rgba(7, 7, 10, 0.32)),
                  }}
                >
                  <Box
                    style={{
                      layout: {
                        width: px(42),
                        height: px(42),
                        alignItems: 'center',
                        justifyContent: 'center',
                      },
                      corners: corners(21, 'round'),
                      material: new SolidMaterial(rgba(10, 10, 14, 0.82)),
                      border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.24) },
                    }}
                  >
                    <KgxIcon name="play" size={16} color={CINEMA_INK} />
                  </Box>
                </Row>
              </Box>
              <Stack gapPx={2} style={{ layout: { padding: insets(9, 11) } }}>
                <Text
                  size={12.5}
                  weight={600}
                  style={{ typography: { color: CINEMA_INK, truncate: true } }}
                >
                  {tr.title}
                </Text>
                <Text size={11} style={{ typography: { color: CINEMA_MUTED } }}>
                  {tr.type}
                </Text>
              </Stack>
            </Card>
          </Pressable>
        ))}
      </ScrollShadow>
    </Stack>
  );
}

/** Modal sheet letting the user choose source, quality, voiceover, and episode before downloading. */
export function DownloadOptionsModal({
  open, item, sources, preferredLangs, initialSeason, onClose, onResolveSource, onConfirm,
}: {
  readonly open: boolean; readonly item: MovieItem; readonly sources: readonly MovieSourceOption[];
  readonly preferredLangs: readonly string[]; readonly initialSeason: number;
  readonly onClose: () => void;
  readonly onResolveSource?: (server: string, season?: number, episode?: number) => Promise<readonly MovieSourceOption[]>;
  readonly onConfirm: (picked: { readonly source: MovieSourceOption; readonly quality: string; readonly voice?: string; readonly season?: number; readonly episode?: number }) => void;
}): React.ReactElement | null {
  const isSeries = item.kind === 'series' && Boolean(item.seasons?.length);
  const [season, setSeason] = React.useState(initialSeason);
  const [episode, setEpisode] = React.useState(1);
  const [localSources, setLocalSources] = React.useState(sources);
  const [resolving, setResolving] = React.useState(false);
  const grouped = React.useMemo(() => groupSourcesForDisplay(localSources), [localSources]);
  const [groupKey, setGroupKey] = React.useState('');
  const [quality, setQuality] = React.useState('');
  const [audioId, setAudioId] = React.useState<string | undefined>(undefined);

  React.useEffect(() => {
    if (!open) return;
    setLocalSources(sources); setSeason(initialSeason); setEpisode(1);
    const list = groupSourcesForDisplay(sources);
    const first = list.find((g) => Boolean(g.primary.url)) ?? list[0];
    if (!first) return;
    setGroupKey(first.title); setQuality(first.primary.quality || '1080p');
    setAudioId(matchingAudioId(first.primary, undefined, preferredLangs));
  }, [open, sources, initialSeason, preferredLangs]);

  if (!open) return null;
  const activeGroup = grouped.find((g) => g.title === groupKey) ?? grouped[0];
  const variants = activeGroup ? localSources.filter((s) => (s.server || s.label || 'Online').toLowerCase() === activeGroup.title.toLowerCase()) : [];
  const qualities = [...new Set(variants.map((v) => v.quality || '1080p'))].sort((a, b) => qualityRank(a) - qualityRank(b));
  const selectedSource = variants.find((v) => (v.quality || '1080p') === quality) ?? activeGroup?.primary;
  const tracks = selectedSource?.audioTracks ?? [];
  const selectedVoice = tracks.find((t) => t.id === audioId)?.label;
  const episodes = (item.seasons?.find((s) => s.season === season) ?? item.seasons?.[0])?.episodes ?? [];

  const pickGroup = async (g: GroupedSourceCardItem): Promise<void> => {
    setGroupKey(g.title);
    if (!g.primary.url && g.primary.server && onResolveSource) {
      setResolving(true);
      const next = await onResolveSource(g.primary.server, isSeries ? season : undefined, isSeries ? episode : undefined).catch(() => []);
      setResolving(false);
      if (next.length > 0) {
        setLocalSources(mergeSourcePlaceholders(next, localSources));
        const pick = next.find((s) => Boolean(s.url)) ?? next[0]!;
        setQuality(pick.quality || '1080p');
        setAudioId(matchingAudioId(pick, undefined, preferredLangs));
        return;
      }
    }
    setQuality(g.primary.quality || '1080p');
    setAudioId(matchingAudioId(g.primary, undefined, preferredLangs));
  };

  return (
    <AlertDialog open dismissible title={`Download · ${item.title}`} onOpenChange={(v) => { if (!v) onClose(); }} style={{ layout: { width: px(500) } }}
      actions={
        <Row justify="end" gapPx={8}>
          <Button variant="ghost" onPress={onClose}>Cancel</Button>
          <Button variant="secondary" disabled={!selectedSource || resolving} style={CINEMA_PRIMARY_BUTTON_STYLE}
            onPress={() => { if (selectedSource) onConfirm({ source: selectedSource, quality: quality || selectedSource.quality || '1080p', voice: selectedVoice, season: isSeries ? season : undefined, episode: isSeries ? episode : undefined }); }}>
            <Text size={13} weight={700} style={{ typography: { color: CINEMA_PILL_INK } }}>{resolving ? 'Loading…' : `Download ${displayQualityBadge(quality || '1080p')}`}</Text>
          </Button>
        </Row>
      }>
      <Stack gapPx={12} style={{ layout: { width: pct(100), minWidth: px(0) } }}>
        <Section header="Source">
          <Row gapPx={6} wrap>{grouped.map((g) => <ToggleButton key={g.title} size="sm" isSelected={activeGroup?.title === g.title} onPress={() => void pickGroup(g)}>{g.title}</ToggleButton>)}</Row>
        </Section>
        {resolving && <Row align="center" gapPx={8}><KgxSpinner size={14} /><Text size={12} tone="muted">Loading stream options…</Text></Row>}
        {qualities.length > 0 && (
          <Section header="Quality">
            <Row gapPx={6} wrap>{qualities.map((q) => <ToggleButton key={q} size="sm" isSelected={quality === q} onPress={() => setQuality(q)}>{displayQualityBadge(q)}</ToggleButton>)}</Row>
          </Section>
        )}
        {tracks.length > 0 && (
          <Section header="Audio / Voiceover">
            <Row gapPx={6} wrap>{tracks.slice(0, 14).map((t) => <ToggleButton key={t.id} size="sm" isSelected={audioId === t.id} onPress={() => setAudioId(t.id)}>{t.label}</ToggleButton>)}</Row>
          </Section>
        )}
        {isSeries && item.seasons && (
          <Section header={`Episode · S${season} E${episode}`}>
            <Stack gapPx={6}>
              <Row gapPx={5} wrap>{item.seasons.map((s) => <ToggleButton key={s.season} size="sm" isSelected={season === s.season} onPress={() => { setSeason(s.season); setEpisode(1); }}>{`S${s.season}`}</ToggleButton>)}</Row>
              {episodes.length > 0 && <Row gapPx={5} wrap>{episodes.slice(0, 20).map((ep) => <ToggleButton key={ep.episode} size="sm" isSelected={episode === ep.episode} onPress={() => setEpisode(ep.episode)}>{`E${ep.episode}`}</ToggleButton>)}</Row>}
            </Stack>
          </Section>
        )}
      </Stack>
    </AlertDialog>
  );
}
