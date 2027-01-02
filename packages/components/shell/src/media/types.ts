/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export type MediaChromeMode = 'cinema' | 'compact';
export type MediaAspectMode = 'contain' | 'cover' | 'fill';
export type MediaPopoverKind = 'sources' | 'audio' | 'subtitles' | 'settings' | null;

export interface MediaChapter {
  readonly id: string;
  readonly title: string;
  readonly startSec: number;
}

export interface MediaStreamSource {
  readonly id: string;
  readonly label: string;
  readonly provider: 'local' | 'jellyfin' | 'lampa' | 'direct';
  readonly server?: string;
  readonly quality: string;
  readonly url: string;
  readonly mime?: string;
  readonly hdr?: boolean;
  readonly detail?: string;
}

export interface MediaAudioTrack {
  readonly id: string;
  readonly label: string;
  readonly language: string;
  readonly dub?: string;
  readonly channels?: string;
  readonly codec?: string;
  readonly streamUrl?: string;
}

export interface MediaSubtitleTrack {
  readonly id: string;
  readonly label: string;
  readonly language: string;
  readonly format?: 'srt' | 'vtt' | 'ass' | 'embedded';
  readonly url?: string;
}

export interface SubtitleStylePrefs {
  readonly fontSize: number;
  readonly opacity: number;
  readonly offsetSec: number;
}

export const DEFAULT_SUBTITLE_STYLE: SubtitleStylePrefs = {
  fontSize: 18,
  opacity: 0.92,
  offsetSec: 0,
};

export interface MediaPlayerState {
  readonly title?: string;
  readonly subtitle?: string;
  readonly playing: boolean;
  readonly time: number;
  readonly duration: number;
  readonly bufferedSec?: number;
  readonly rate: number;
  readonly volume: number;
  readonly muted: boolean;
  readonly loop?: boolean;
  readonly aspect?: MediaAspectMode;
  readonly pip?: boolean;
  readonly casting?: boolean;
  readonly sources?: readonly MediaStreamSource[];
  readonly activeSourceId?: string;
  readonly audioTracks?: readonly MediaAudioTrack[];
  readonly activeAudioId?: string;
  readonly subtitleTracks?: readonly MediaSubtitleTrack[];
  readonly activeSubtitleId?: string | null;
  readonly subtitleStyle?: SubtitleStylePrefs;
  readonly chapters?: readonly MediaChapter[];
  readonly activeCueText?: string;
}

export interface MediaPlayerCallbacks {
  readonly onPlayPause: () => void;
  readonly onSeek: (timeSec: number) => void;
  readonly onProgress?: (timeSec: number) => void;
  readonly onVolumeChange: (volume: number) => void;
  readonly onMuteToggle: () => void;
  readonly onRateChange: (rate: number) => void;
  readonly onLoopToggle?: () => void;
  readonly onAspectChange?: (aspect: MediaAspectMode) => void;
  readonly onSelectSource?: (sourceId: string) => void;
  readonly onSelectAudio?: (audioId: string) => void;
  readonly onSelectSubtitle?: (subtitleId: string | null) => void;
  readonly onSubtitleStyleChange?: (style: SubtitleStylePrefs) => void;
  readonly onTogglePip?: () => void;
  readonly onTriggerCast?: () => void;
  readonly onClose?: () => void;
}

export function formatMediaTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}
