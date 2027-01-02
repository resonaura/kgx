/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  BackdropMaterial,
  colorToken,
  corners,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
} from '@kgx/ir';
import { Box, KgxIcon, Pressable, Row, Slider, Stack, Text, useKgxUi } from '@kgx/ui';
import {
  DEFAULT_SUBTITLE_STYLE,
  type MediaAspectMode,
  type MediaPlayerCallbacks,
  type MediaPlayerState,
  type MediaPopoverKind,
} from './types.js';

const INK = rgba(250, 251, 255);
const MUTED = rgba(220, 228, 245, 0.76);
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
const ASPECTS: readonly { readonly id: MediaAspectMode; readonly label: string }[] = [
  { id: 'contain', label: 'Fit' },
  { id: 'cover', label: 'Fill' },
  { id: 'fill', label: 'Stretch' },
];

const POPOVER_GLASS = new BackdropMaterial(
  {
    blurRadius: 26,
    saturation: 1.45,
    vibrancy: 'regular',
    tintColor: rgba(18, 20, 28),
    tintOpacity: 0.78,
  },
  { fallbackColor: rgba(18, 20, 28, 0.95) },
);

function OptionRow({
  label,
  detail,
  selected,
  onSelect,
}: {
  readonly label: string;
  readonly detail?: string;
  readonly selected: boolean;
  readonly onSelect: () => void;
}): React.ReactElement {
  return (
    <Pressable
      ariaLabel={label}
      ariaPressed={selected}
      onActivate={onSelect}
      style={{
        layout: { width: pct(100), padding: insets(7, 10) },
        corners: corners(10, 'round'),
        material: new SolidMaterial(
          selected ? colorToken('accent', 0.34) : rgba(255, 255, 255, 0.04),
        ),
        states: { hover: { material: new SolidMaterial(rgba(255, 255, 255, 0.14)) } },
      }}
    >
      <Row justify="between" align="center" gapPx={8} style={{ layout: { width: pct(100) } }}>
        <Stack gapPx={1} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
          <Text
            size={12}
            weight={selected ? 600 : 500}
            style={{ typography: { color: INK, truncate: true } }}
          >
            {label}
          </Text>
          {detail && (
            <Text size={10.5} style={{ typography: { color: MUTED, truncate: true } }}>
              {detail}
            </Text>
          )}
        </Stack>
        {selected && <KgxIcon name="check" size={13} color={INK} />}
      </Row>
    </Pressable>
  );
}

/** Floating Liquid Glass popovers on the Unified Media Player bar (Sources, Audio/Dub, Subtitles, Settings). */
export function MediaBarPopover({
  open,
  state,
  callbacks,
  onClose,
}: {
  readonly open: MediaPopoverKind;
  readonly state: MediaPlayerState;
  readonly callbacks: MediaPlayerCallbacks;
  readonly onClose: () => void;
}): React.ReactElement | null {
  const { viewport } = useKgxUi();
  if (!open) return null;
  const subStyle = state.subtitleStyle ?? DEFAULT_SUBTITLE_STYLE;

  return (
    <Box
      role="dialog"
      ariaLabel={`Media ${open}`}
      dataKind={`media-popover-${open}`}
      motion={{
        initial: viewport.reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 },
        animate: { opacity: 1, y: 0 },
        durationMs: 160,
        ease: [0.22, 1, 0.36, 1],
      }}
      style={{
        layout: {
          position: 'absolute',
          inset: { right: px(12), bottom: px(92) },
          width: px(286),
          maxHeight: px(320),
          overflow: 'auto',
          padding: insets(10),
          zIndex: 35,
        },
        corners: corners(18, 'superellipse', 1.4),
        material: viewport.reducedTransparency
          ? new SolidMaterial(rgba(22, 24, 32, 0.96))
          : POPOVER_GLASS,
        border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.2) },
        shadows: [{ offsetX: 0, offsetY: 10, blurRadius: 28, color: rgba(0, 0, 0, 0.48) }],
        pointerEvents: 'auto',
      }}
    >
      <Stack gapPx={6}>
        <Row justify="between" align="center" style={{ layout: { padding: insets(0, 4, 4, 4) } }}>
          <Text size={12} weight={700} style={{ typography: { color: INK } }}>
            {open === 'sources'
              ? 'Source & Quality'
              : open === 'audio'
                ? 'Audio & Voiceover'
                : open === 'subtitles'
                  ? 'Subtitles'
                  : 'Playback Settings'}
          </Text>
          <Pressable
            ariaLabel="Close popover"
            onActivate={onClose}
            style={{ layout: { padding: insets(2) } }}
          >
            <KgxIcon name="close" size={13} color={MUTED} />
          </Pressable>
        </Row>

        {open === 'sources' &&
          (state.sources?.length ? (
            state.sources.map((src) => {
              const providerLabel =
                src.provider === 'lampa'
                  ? 'Online'
                  : src.provider === 'jellyfin'
                    ? 'Jellyfin'
                    : src.provider === 'local'
                      ? 'Local'
                      : 'Direct';
              const title = src.server
                ? `${src.server} · ${src.quality}${src.hdr ? ' HDR' : ''}`
                : `${src.label} · ${src.quality}${src.hdr ? ' HDR' : ''}`;
              const sub = [
                src.server && src.label !== src.server ? src.label : undefined,
                src.detail,
              ]
                .filter(Boolean)
                .join(' · ') || providerLabel;
              return (
                <OptionRow
                  key={src.id}
                  label={title}
                  detail={sub}
                  selected={src.id === state.activeSourceId}
                  onSelect={() => {
                    callbacks.onSelectSource?.(src.id);
                    onClose();
                  }}
                />
              );
            })
          ) : (
            <Text size={11.5} style={{ typography: { color: MUTED } }}>
              Playing direct source
            </Text>
          ))}

        {open === 'audio' &&
          (state.audioTracks?.length ? (
            state.audioTracks.map((tr) => (
              <OptionRow
                key={tr.id}
                label={tr.label}
                detail={[tr.dub, tr.language.toUpperCase(), tr.channels, tr.codec]
                  .filter(Boolean)
                  .join(' · ')}
                selected={tr.id === state.activeAudioId}
                onSelect={() => {
                  callbacks.onSelectAudio?.(tr.id);
                  onClose();
                }}
              />
            ))
          ) : (
            <Text size={11.5} style={{ typography: { color: MUTED } }}>
              Default audio stream
            </Text>
          ))}

        {open === 'subtitles' && (
          <Stack gapPx={6}>
            <OptionRow
              label="Off"
              selected={!state.activeSubtitleId}
              onSelect={() => {
                callbacks.onSelectSubtitle?.(null);
              }}
            />
            {(state.subtitleTracks ?? []).map((sub) => (
              <OptionRow
                key={sub.id}
                label={sub.label}
                detail={[sub.language.toUpperCase(), sub.format?.toUpperCase()]
                  .filter(Boolean)
                  .join(' · ')}
                selected={sub.id === state.activeSubtitleId}
                onSelect={() => callbacks.onSelectSubtitle?.(sub.id)}
              />
            ))}
            {callbacks.onSubtitleStyleChange && (
              <Stack gapPx={6} style={{ layout: { padding: insets(6, 4, 2, 4) } }}>
                <Slider
                  label={`Size (${Math.round(subStyle.fontSize)}px)`}
                  min={12}
                  max={32}
                  step={1}
                  value={subStyle.fontSize}
                  onChange={(fontSize) =>
                    callbacks.onSubtitleStyleChange?.({ ...subStyle, fontSize })
                  }
                />
                <Slider
                  label={`Opacity (${Math.round(subStyle.opacity * 100)}%)`}
                  min={0.3}
                  max={1}
                  step={0.05}
                  value={subStyle.opacity}
                  onChange={(opacity) =>
                    callbacks.onSubtitleStyleChange?.({ ...subStyle, opacity })
                  }
                />
                <Slider
                  label={`Timing (${subStyle.offsetSec >= 0 ? '+' : ''}${subStyle.offsetSec.toFixed(1)}s)`}
                  min={-5}
                  max={5}
                  step={0.1}
                  value={subStyle.offsetSec}
                  onChange={(offsetSec) =>
                    callbacks.onSubtitleStyleChange?.({ ...subStyle, offsetSec })
                  }
                />
              </Stack>
            )}
          </Stack>
        )}

        {open === 'settings' && (
          <Stack gapPx={8}>
            <Text size={11} style={{ typography: { color: MUTED } }}>
              Playback Speed
            </Text>
            <Row gapPx={4} wrap>
              {SPEEDS.map((r) => (
                <Pressable
                  key={r}
                  ariaLabel={`${r}x speed`}
                  ariaPressed={state.rate === r}
                  onActivate={() => callbacks.onRateChange(r)}
                  style={{
                    layout: { padding: insets(4, 9) },
                    corners: corners(9, 'round'),
                    material: new SolidMaterial(
                      state.rate === r ? colorToken('accent', 0.45) : rgba(255, 255, 255, 0.08),
                    ),
                  }}
                >
                  <Text size={11.5} weight={600} style={{ typography: { color: INK } }}>
                    {r}×
                  </Text>
                </Pressable>
              ))}
            </Row>
            {callbacks.onAspectChange && (
              <>
                <Text size={11} style={{ typography: { color: MUTED } }}>
                  Aspect Ratio
                </Text>
                <Row gapPx={4}>
                  {ASPECTS.map((a) => (
                    <Pressable
                      key={a.id}
                      ariaLabel={a.label}
                      ariaPressed={(state.aspect ?? 'contain') === a.id}
                      onActivate={() => callbacks.onAspectChange?.(a.id)}
                      style={{
                        layout: { padding: insets(4, 10) },
                        corners: corners(9, 'round'),
                        material: new SolidMaterial(
                          (state.aspect ?? 'contain') === a.id
                            ? colorToken('accent', 0.45)
                            : rgba(255, 255, 255, 0.08),
                        ),
                      }}
                    >
                      <Text size={11.5} weight={600} style={{ typography: { color: INK } }}>
                        {a.label}
                      </Text>
                    </Pressable>
                  ))}
                </Row>
              </>
            )}
            <Row gapPx={6} wrap>
              {callbacks.onTogglePip && (
                <OptionRow
                  label={state.pip ? 'Exit Picture-in-Picture' : 'Picture-in-Picture'}
                  selected={Boolean(state.pip)}
                  onSelect={() => {
                    callbacks.onTogglePip?.();
                    onClose();
                  }}
                />
              )}
              {callbacks.onTriggerCast && (
                <OptionRow
                  label={state.casting ? 'Casting Active' : 'Cast to AirPlay / Display…'}
                  selected={Boolean(state.casting)}
                  onSelect={() => {
                    callbacks.onTriggerCast?.();
                    onClose();
                  }}
                />
              )}
            </Row>
          </Stack>
        )}
      </Stack>
    </Box>
  );
}
