/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Pressable, Row, Stack, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { formatMoment, useSystemTimeLocale } from '../../../locale/system.js';
import type { Mover, Story } from '../market/types.js';
import type { StocksSession } from '../session.js';
import { Line, percentWords, useMarket, wayOf } from './parts.js';

const GAP = 12;

function useWords(story: Story): readonly [title: string, body: string] {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const percent = (part: number): string => percentWords(system, Math.abs(part), false);
  if (story.kind === 'article') return [story.title, story.publisher];
  if (story.kind === 'market') {
    const { up, down, best, worst } = story;
    return [
      t(
        up === down
          ? 'As many symbols rise as fall'
          : up > down
            ? 'Most symbols rise'
            : 'Most symbols fall',
      ),
      t('Up: {up}, down: {down}. {best} did best and {worst} worst.', {
        up,
        down,
        best: best.symbol,
        worst: worst.symbol,
      }),
    ];
  }
  const { kind, symbol, name, value } = story;
  switch (kind) {
    case 'moves':
      return [
        t(value > 0 ? '{name} rises {percent}' : '{name} falls {percent}', {
          name,
          percent: percent(value),
        }),
        t('{symbol} against its last close.', { symbol }),
      ];
    case 'high':
      return [
        t('{name} is near its highest price of the year', { name }),
        value > -0.0005
          ? t('{symbol} has not cost more in 52 weeks.', { symbol })
          : t('{symbol} is {percent} below its 52-week high.', { symbol, percent: percent(value) }),
      ];
    case 'low':
      return [
        t('{name} is near its lowest price of the year', { name }),
        value < 0.0005
          ? t('{symbol} has not cost less in 52 weeks.', { symbol })
          : t('{symbol} is {percent} above its 52-week low.', { symbol, percent: percent(value) }),
      ];
    case 'busy':
      return [
        t('{name} is traded more than usual', { name }),
        t('The volume of {symbol} is {percent} of its average.', {
          symbol,
          percent: percentWords(system, value, false),
        }),
      ];
  }
}

const CARD = {
  corners: corners(14, 'superellipse', 1.4),
  material: new SolidMaterial(colorToken('textPrimary', 0.045)),
};

function MoverChip({
  session,
  mover,
}: {
  readonly session: StocksSession;
  readonly mover: Mover;
}): React.ReactElement {
  const system = useSystemTimeLocale();
  return (
    <Pressable
      ariaLabel={`${mover.symbol}, ${percentWords(system, mover.value)}`}
      onActivate={() => session.open(mover.symbol)}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          gap: px(6),
          alignItems: 'center',
          padding: insets(4, 9),
        },
        corners: corners(99, 'round'),
        material: new SolidMaterial(colorToken('textPrimary', 0.06)),
        states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.11)) } },
      }}
    >
      <Text size={12} weight={600}>
        {mover.symbol}
      </Text>
      <Text
        size={12}
        weight={600}
        style={{ typography: { tabularNums: true, color: colorToken(wayOf(mover.value)) } }}
      >
        {percentWords(system, mover.value)}
      </Text>
    </Pressable>
  );
}

function StoryCard({
  session,
  story,
  width,
  plain,
}: {
  readonly session: StocksSession;
  readonly story: Story;
  readonly width: number;
  /** The one that is open is not opened again. */
  readonly plain: boolean;
}): React.ReactElement {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const [title, body] = useWords(story);
  const real = !session.live.source.simulated;
  const inner = (
    <Row gapPx={12} align="center" style={{ layout: { width: pct(100) } }}>
      <Stack gapPx={3} style={{ layout: { flexGrow: 1, width: px(0) } }}>
        <Text size={11} weight={600} tone="muted">
          {`${story.kind === 'article' ? story.publisher : t(real ? 'Market Data' : 'Simulated market')} · ${formatMoment(system, story.at, { timeStyle: 'short' })}`}
        </Text>
        <Text size={14} weight={700} style={{ typography: { maxLines: 2 } }}>
          {title}
        </Text>
        {story.kind !== 'article' && (
          <Text size={12} tone="secondary" style={{ typography: { maxLines: 2 } }}>
            {body}
          </Text>
        )}
        {story.kind === 'market' && (
          <Row gapPx={6} style={{ layout: { padding: insets(5, 0, 0, 0) } }}>
            <MoverChip session={session} mover={story.best} />
            <MoverChip session={session} mover={story.worst} />
          </Row>
        )}
      </Stack>
      {story.kind !== 'article' && (
        <Line line={story.line} base={story.before} width={88} height={54} label="" />
      )}
    </Row>
  );
  const layout = { width: px(width), padding: insets(12, 14) };
  if (story.kind === 'article') {
    return (
      <Pressable
        ariaLabel={`${title}. ${body}`}
        onActivate={() => session.host.openLink(story.url)}
        style={{
          ...CARD,
          layout,
          states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.08)) } },
        }}
      >
        {inner}
      </Pressable>
    );
  }
  if (plain || story.kind === 'market') return <Box style={{ ...CARD, layout }}>{inner}</Box>;
  return (
    <Pressable
      ariaLabel={`${title}. ${body}`}
      onActivate={() => session.open(story.symbol)}
      style={{
        ...CARD,
        layout,
        states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.08)) } },
      }}
    >
      {inner}
    </Pressable>
  );
}

/** What is told of a symbol, or of all of the market. */
export function News({
  session,
  symbol,
  width,
}: {
  readonly session: StocksSession;
  readonly symbol: string | null;
  readonly width: number;
}): React.ReactElement {
  const t = useTranslation();
  const { stories } = useMarket(session);
  const told = stories[symbol ?? ''];
  const columns = width > 620 ? 2 : 1;
  const wide = Math.floor((width - GAP * (columns - 1)) / columns);
  const silent = session.live.source.stories === undefined;
  return (
    <Stack gapPx={10}>
      <Text size={symbol === null ? 26 : 17} weight={700} role="heading">
        {t(symbol === null ? 'Business News' : 'Related Stories')}
      </Text>
      {!told || told.length === 0 ? (
        <Text size={13} tone="muted">
          {t(
            silent
              ? 'This source of prices tells no stories.'
              : told
                ? 'There is nothing to tell today.'
                : 'Loading',
          )}
        </Text>
      ) : (
        <Row wrap gapPx={GAP} align="stretch">
          {told.map((story, at) => (
            <StoryCard
              key={story.id}
              session={session}
              story={story}
              width={at === 0 && symbol === null ? width : wide}
              plain={symbol !== null}
            />
          ))}
        </Row>
      )}
    </Stack>
  );
}
