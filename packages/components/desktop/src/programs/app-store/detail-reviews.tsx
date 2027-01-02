/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  GradientMaterial,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
} from '@kgx/ir';
import { hexColor } from './composited-icon.js';
import {
  Badge,
  Box,
  Button,
  Image,
  KgxIcon,
  Modal,
  Picker,
  Pressable,
  ProgressBar,
  Row,
  Stack,
  Text,
  TextInput,
} from '@kgx/ui';
import type { RatingSummary, StoreReview, StoreScreenshot } from './types.js';

export function ScreenshotCarousel({
  screenshots,
}: {
  readonly screenshots: readonly StoreScreenshot[];
}): React.ReactElement | null {
  const [lightbox, setLightbox] = React.useState<number | null>(null);
  if (screenshots.length === 0) return null;

  const active = lightbox !== null ? screenshots[lightbox] : null;

  return (
    <Stack gapPx={8}>
      <Text size={15} weight={700}>
        Preview
      </Text>
      <Row
        gapPx={12}
        style={{ layout: { width: pct(100), overflow: 'auto', padding: insets(2, 0, 6, 0) } }}
      >
        {screenshots.map((shot, idx) => {
          const [g0, g1] = shot.gradient ?? ['#1e293b', '#334155'];
          return (
            <Pressable
              key={shot.id}
              ariaLabel={`Inspect screenshot: ${shot.title}`}
              onActivate={() => setLightbox(idx)}
              style={{
                layout: {
                  width: px(284),
                  height: px(164),
                  flexShrink: 0,
                  padding: insets(14),
                  display: 'flex',
                  direction: 'column',
                  justifyContent: 'end',
                  overflow: 'hidden',
                },
                corners: corners(14, 'superellipse'),
                material: new GradientMaterial(
                  [
                    { offset: 0, color: hexColor(g0) },
                    { offset: 1, color: hexColor(g1) },
                  ],
                  135,
                ),
                border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.16) },
              }}
            >
              {shot.imageUrl ? (
                <Image
                  src={shot.imageUrl}
                  alt={shot.title}
                  objectFit="cover"
                  style={{ layout: { width: px(284), height: px(164) } }}
                />
              ) : (
                <Stack gapPx={3}>
                  <Text
                    size={13}
                    weight={700}
                    style={{ typography: { color: rgba(255, 255, 255, 1) } }}
                  >
                    {shot.title}
                  </Text>
                  <Text size={11} style={{ typography: { color: rgba(255, 255, 255, 0.82) } }}>
                    {shot.caption}
                  </Text>
                </Stack>
              )}
            </Pressable>
          );
        })}
      </Row>

      <Modal
        open={active !== null}
        title={active?.title ?? 'Screenshot'}
        onOpenChange={(open) => {
          if (!open) setLightbox(null);
        }}
        footer={
          <Row justify="between" align="center" gapPx={8} style={{ layout: { width: pct(100) } }}>
            <Row gapPx={6}>
              <Button
                size="sm"
                variant="secondary"
                disabled={lightbox === null || lightbox <= 0}
                onClick={() => setLightbox((i) => (i !== null && i > 0 ? i - 1 : i))}
              >
                Previous
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={lightbox === null || lightbox >= screenshots.length - 1}
                onClick={() =>
                  setLightbox((i) => (i !== null && i < screenshots.length - 1 ? i + 1 : i))
                }
              >
                Next
              </Button>
            </Row>
            <Button variant="primary" size="sm" onClick={() => setLightbox(null)}>
              Done
            </Button>
          </Row>
        }
      >
        {active && (
          <Stack gapPx={10}>
            <Box
              style={{
                layout: {
                  width: px(520),
                  height: px(300),
                  padding: insets(24),
                  display: 'flex',
                  direction: 'column',
                  justifyContent: 'end',
                },
                corners: corners(14, 'superellipse'),
                material: new GradientMaterial(
                  [
                    { offset: 0, color: hexColor(active.gradient?.[0] ?? '#1e293b') },
                    { offset: 1, color: hexColor(active.gradient?.[1] ?? '#3b82f6') },
                  ],
                  135,
                ),
              }}
            >
              {active.imageUrl ? (
                <Image
                  src={active.imageUrl}
                  alt={active.title}
                  objectFit="contain"
                  style={{ layout: { width: px(472), height: px(252) } }}
                />
              ) : (
                <Stack gapPx={4}>
                  <Text
                    size={18}
                    weight={700}
                    style={{ typography: { color: rgba(255, 255, 255, 1) } }}
                  >
                    {active.title}
                  </Text>
                  <Text size={13} style={{ typography: { color: rgba(255, 255, 255, 0.88) } }}>
                    {active.caption}
                  </Text>
                </Stack>
              )}
            </Box>
          </Stack>
        )}
      </Modal>
    </Stack>
  );
}

export function ReviewsSection({
  appName,
  fallbackRating,
  fallbackCount,
  reviews,
  summary,
  onSubmit,
}: {
  readonly appName: string;
  readonly fallbackRating: number;
  readonly fallbackCount: number;
  readonly reviews: readonly StoreReview[];
  readonly summary?: RatingSummary;
  readonly onSubmit: (review: {
    readonly author: string;
    readonly rating: number;
    readonly summary: string;
    readonly description: string;
  }) => Promise<void>;
}): React.ReactElement {
  const [writing, setWriting] = React.useState(false);
  const [author, setAuthor] = React.useState('');
  const [rating, setRating] = React.useState('5');
  const [headline, setHeadline] = React.useState('');
  const [body, setBody] = React.useState('');

  const avg = summary && summary.total > 0 ? summary.average : fallbackRating;
  const total = summary && summary.total > 0 ? summary.total : fallbackCount;
  const stars = summary?.stars ?? [0, 0, 1, 2, Math.max(1, reviews.length)];
  const maxBar = Math.max(1, ...stars);

  const handleSave = (): void => {
    if (!headline.trim()) return;
    void onSubmit({
      author: author.trim() || 'YuzuOS User',
      rating: Number(rating) || 5,
      summary: headline.trim(),
      description: body.trim(),
    }).then(() => {
      setWriting(false);
      setHeadline('');
      setBody('');
    });
  };

  return (
    <Stack gapPx={12}>
      <Row justify="between" align="center">
        <Text size={15} weight={700}>
          Ratings & Reviews (GNOME ODRS + YuzuOS)
        </Text>
        <Button
          size="sm"
          variant="secondary"
          icon={<KgxIcon name="pencil" size={13} />}
          onClick={() => setWriting(true)}
        >
          Write a Review
        </Button>
      </Row>

      <Row gapPx={20} align="center" wrap>
        <Stack align="center" gapPx={2} style={{ layout: { minWidth: px(92) } }}>
          <Text size={32} weight={700}>
            {avg.toFixed(1)}
          </Text>
          <Text size={11} tone="secondary">
            out of 5 · {total} ratings
          </Text>
        </Stack>
        <Stack gapPx={4} style={{ layout: { flexGrow: 1, minWidth: px(200) } }}>
          {[5, 4, 3, 2, 1].map((star) => {
            const count = stars[star - 1] ?? 0;
            return (
              <Row key={star} align="center" gapPx={8}>
                <Text size={11} tone="secondary" style={{ layout: { width: px(28) } }}>
                  {star} ★
                </Text>
                <Box style={{ layout: { flexGrow: 1 } }}>
                  <ProgressBar
                    value={Math.round((count / maxBar) * 100)}
                    size="sm"
                    aria-label={`${star} star reviews`}
                  />
                </Box>
              </Row>
            );
          })}
        </Stack>
      </Row>

      {reviews.length === 0 ? (
        <Text size={12} tone="secondary">
          No written reviews yet for {appName}. Be the first to share your experience.
        </Text>
      ) : (
        <Row gapPx={10} wrap>
          {reviews.map((rev) => (
            <Box
              key={rev.id}
              style={{
                layout: { padding: insets(12), minWidth: px(250), flexGrow: 1 },
                corners: corners(12, 'superellipse'),
                material: new SolidMaterial(colorToken('surfaceElevated')),
                border: { width: 1, style: 'solid', color: colorToken('border') },
              }}
            >
              <Stack gapPx={5}>
                <Row justify="between" align="center" gapPx={8}>
                  <Text size={13} weight={600}>
                    {rev.summary}
                  </Text>
                  <Badge size="sm" variant="soft">
                    {rev.source}
                  </Badge>
                </Row>
                <Text size={11} tone="secondary">
                  {'★'.repeat(rev.rating)} · {rev.author} · {rev.date}
                </Text>
                <Text size={12}>{rev.description}</Text>
              </Stack>
            </Box>
          ))}
        </Row>
      )}

      <Modal
        open={writing}
        title={`Review ${appName}`}
        onOpenChange={setWriting}
        footer={
          <Row gapPx={8}>
            <Button variant="secondary" onClick={() => setWriting(false)}>
              Cancel
            </Button>
            <Button variant="primary" disabled={!headline.trim()} onClick={handleSave}>
              Publish
            </Button>
          </Row>
        }
      >
        <Stack gapPx={10}>
          <Picker<string>
            label="Rating"
            selection={rating}
            options={[
              { value: '5', label: '★★★★★ (5 Stars)' },
              { value: '4', label: '★★★★ (4 Stars)' },
              { value: '3', label: '★★★ (3 Stars)' },
              { value: '2', label: '★★ (2 Stars)' },
              { value: '1', label: '★ (1 Star)' },
            ]}
            onSelectionChange={setRating}
          />
          <TextInput
            ariaLabel="Your name"
            placeholder="Name (optional)"
            value={author}
            onChange={setAuthor}
          />
          <TextInput
            ariaLabel="Review title"
            placeholder="Summary headline"
            value={headline}
            onChange={setHeadline}
          />
          <TextInput
            ariaLabel="Review body"
            placeholder="How does it run on YuzuOS?"
            value={body}
            onChange={setBody}
          />
        </Stack>
      </Modal>
    </Stack>
  );
}
