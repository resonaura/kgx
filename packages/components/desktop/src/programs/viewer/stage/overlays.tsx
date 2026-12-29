/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, rgba, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, Button, Input, KgxIcon, Pressable, Row, Slider, Text } from '@kgx/ui';
import { formatDuration } from '../../media/types.js';
import type { ViewerSession, ViewerState } from '../session.js';
import { useTranslation } from '../../../locale/i18n.js';

/** Floating PDF search bar, PDF page stepper pill, and the controls of a film. */
export function StageOverlays({
  session,
  state,
  stageWidth,
  onSeekVideo,
}: {
  readonly session: ViewerSession;
  readonly state: ViewerState;
  readonly stageWidth: number;
  readonly onSeekVideo: (time: number) => void;
}): React.ReactElement {
  const t = useTranslation();
  return (
    <>
      {state.kind === 'pdf' && state.pdfSearchOpen && (
        <Row
          gapPx={6}
          align="center"
          motion={{
            initial: { opacity: 0, y: -12 },
            animate: { opacity: 1, y: 0 },
            durationMs: 170,
            ease: [0.22, 1, 0.36, 1],
          }}
          style={{
            layout: {
              position: 'absolute',
              inset: { top: px(12), right: px(16) },
              padding: insets(6, 10),
              zIndex: 20,
            },
            corners: corners(12, 'round'),
            material: new SolidMaterial(colorToken('surfaceElevated')),
            border: { width: 1, style: 'solid', color: colorToken('separator') },
            shadows: [{ offsetX: 0, offsetY: 8, blurRadius: 20, color: rgba(0, 0, 0, 0.22) }],
          }}
        >
          <KgxIcon name="search" size={14} color={colorToken('textSecondary')} />
          <Input
            autoFocus
            aria-label={t('Find in PDF')}
            placeholder={t('Find in PDF…')}
            value={state.pdfSearchQuery}
            onChange={(q) => session.setPdfSearch(q)}
            onSubmit={() => session.stepPdfMatch(1)}
            style={{ layout: { width: px(164), height: px(26) } }}
          />
          <Text size={11} tone="secondary" mono>
            {state.pdfMatches.length > 0
              ? `${state.pdfMatchIndex + 1}/${state.pdfMatches.length}`
              : state.pdfSearchQuery
                ? '0'
                : ''}
          </Text>
          <Button
            size="sm"
            variant="plain"
            aria-label={t('Previous match')}
            onClick={() => session.stepPdfMatch(-1)}
          >
            <KgxIcon name="arrow-up" size={13} />
          </Button>
          <Button
            size="sm"
            variant="plain"
            aria-label={t('Next match')}
            onClick={() => session.stepPdfMatch(1)}
          >
            <KgxIcon name="arrow-down" size={13} />
          </Button>
          <Button
            size="sm"
            variant="plain"
            aria-label={t('Close search')}
            onClick={() =>
              session.set({ pdfSearchOpen: false, pdfSearchQuery: '', pdfMatches: [] })
            }
          >
            <KgxIcon name="close" size={13} />
          </Button>
        </Row>
      )}

      {state.kind === 'pdf' && state.pdf && (
        <Row
          justify="center"
          style={{
            layout: { position: 'absolute', inset: { left: px(0), right: px(0), bottom: px(14) } },
            pointerEvents: 'none',
          }}
        >
          <Row
            gapPx={8}
            align="center"
            style={{
              layout: { padding: insets(4, 12) },
              corners: corners(99, 'round'),
              material: new SolidMaterial(rgba(18, 20, 28, 0.84)),
              border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.16) },
              shadows: [{ offsetX: 0, offsetY: 6, blurRadius: 20, color: rgba(0, 0, 0, 0.3) }],
              pointerEvents: 'auto',
            }}
          >
            <Pressable
              ariaLabel={t('Previous page')}
              disabled={state.pageIndex <= 0}
              onActivate={() => session.goPage(state.pageIndex - 1)}
              style={{
                layout: { padding: insets(4) },
                opacity: state.pageIndex <= 0 ? 0.35 : 1,
                material: new SolidMaterial(transparentColor),
              }}
            >
              <KgxIcon name="chevron-left" size={14} color={rgba(255, 255, 255)} />
            </Pressable>
            <Text
              size={12}
              weight={600}
              mono
              style={{ typography: { color: rgba(255, 255, 255) } }}
            >
              {t('Page {page} / {count}', {
                page: state.pageIndex + 1,
                count: state.pdf.pages.length,
              })}
            </Text>
            <Pressable
              ariaLabel={t('Next page')}
              disabled={state.pageIndex >= state.pdf.pages.length - 1}
              onActivate={() => session.goPage(state.pageIndex + 1)}
              style={{
                layout: { padding: insets(4) },
                opacity: state.pageIndex >= state.pdf.pages.length - 1 ? 0.35 : 1,
                material: new SolidMaterial(transparentColor),
              }}
            >
              <KgxIcon name="chevron-right" size={14} color={rgba(255, 255, 255)} />
            </Pressable>
          </Row>
        </Row>
      )}

      {state.kind === 'video' && (
        <Row
          justify="center"
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(16), right: px(16), bottom: px(14) },
            },
            pointerEvents: 'none',
          }}
        >
          <Row
            gapPx={10}
            align="center"
            style={{
              layout: {
                width: px(Math.min(540, Math.max(300, stageWidth - 36))),
                padding: insets(8, 14),
              },
              corners: corners(16, 'round'),
              material: new SolidMaterial(rgba(16, 18, 26, 0.86)),
              border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.18) },
              shadows: [{ offsetX: 0, offsetY: 10, blurRadius: 28, color: rgba(0, 0, 0, 0.38) }],
              pointerEvents: 'auto',
            }}
          >
            <Pressable
              ariaLabel={state.playing ? t('Pause') : t('Play')}
              onActivate={() => session.set({ playing: !state.playing })}
              style={{
                layout: {
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: px(30),
                  height: px(30),
                  flexShrink: 0,
                },
                corners: corners(15, 'round'),
                material: new SolidMaterial(rgba(255, 255, 255, 0.14)),
              }}
            >
              <KgxIcon
                name={state.playing ? 'pause' : 'play'}
                size={15}
                color={rgba(255, 255, 255)}
              />
            </Pressable>
            <Text size={11} mono style={{ typography: { color: rgba(255, 255, 255, 0.86) } }}>
              {formatDuration(state.time)}
            </Text>
            <Box style={{ layout: { flexGrow: 1, minWidth: px(80) } }}>
              <Slider
                aria-label={t('Video timeline')}
                min={0}
                max={Math.max(0.1, state.duration)}
                step={0.05}
                value={Math.min(state.duration, state.time)}
                onChange={onSeekVideo}
              />
            </Box>
            <Text size={11} mono style={{ typography: { color: rgba(255, 255, 255, 0.65) } }}>
              {formatDuration(state.duration)}
            </Text>
            <Pressable
              ariaLabel={t('Playback speed')}
              onActivate={() => {
                const speeds = [0.5, 1, 1.5, 2] as const;
                const next =
                  speeds[(speeds.indexOf(state.rate as 0.5 | 1 | 1.5 | 2) + 1) % speeds.length] ??
                  1;
                session.set({ rate: next });
              }}
              style={{
                layout: { padding: insets(3, 7) },
                corners: corners(6, 'round'),
                material: new SolidMaterial(rgba(255, 255, 255, 0.12)),
              }}
            >
              <Text
                size={10}
                weight={600}
                mono
                style={{ typography: { color: rgba(255, 255, 255) } }}
              >
                {state.rate}×
              </Text>
            </Pressable>
            <Pressable
              ariaLabel={state.muted ? t('Unmute') : t('Mute')}
              onActivate={() => session.set({ muted: !state.muted })}
              style={{
                layout: { padding: insets(4) },
                material: new SolidMaterial(transparentColor),
              }}
            >
              <KgxIcon
                name={state.muted ? 'volume-x' : 'volume-2'}
                size={15}
                color={rgba(255, 255, 255)}
              />
            </Pressable>
          </Row>
        </Row>
      )}
    </>
  );
}
