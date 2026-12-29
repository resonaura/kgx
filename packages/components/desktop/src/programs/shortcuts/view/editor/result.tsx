/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px } from '@kgx/ir';
import { Box, Button, Image, KgxIcon, Text } from '@kgx/ui';
import { useTranslation } from '../../../../locale/i18n.js';
import { phraseWords } from '../../../../locale/phrase.js';
import { useSystemTimeLocale, systemLocale } from '../../../../locale/system.js';
import { bytesToDataUrl } from '../../../media/types.js';
import { joined, textOf, type Item } from '../../engine/items.js';
import { saidOf } from '../../engine/run.js';
import { GLYPHS } from '../../glyphs.js';
import type { ShortcutsSession } from '../../session.js';
import { Card, useLook } from '../parts.js';

const MOST = 12;
const LONGEST = 2000;

function Piece({
  item,
  session,
}: {
  readonly item: Item;
  readonly session: ShortcutsSession;
}): React.ReactElement {
  const t = useTranslation();
  const locale = systemLocale(useSystemTimeLocale());
  const file = typeof item === 'object' && item.type === 'file' ? item : null;
  const picture = React.useMemo(
    () => (file?.mime.startsWith('image/') ? bytesToDataUrl(file.bytes, file.mime) : null),
    [file],
  );
  if (!file) {
    const text = textOf(item, locale);
    return (
      <Text
        size={13}
        {...(typeof item === 'object' && item.type === 'dictionary'
          ? { style: { typography: { fontFamily: 'mono' as const } } }
          : {})}
      >
        {text.length > LONGEST ? `${text.slice(0, LONGEST)}…` : text}
      </Text>
    );
  }
  return (
    <Box
      style={{ layout: { display: 'flex', direction: 'row', alignItems: 'center', gap: px(10) } }}
    >
      {picture ? (
        <Image
          src={picture}
          alt={file.name}
          objectFit="contain"
          style={{ layout: { width: px(96), height: px(64) }, corners: corners(8) }}
        />
      ) : (
        <KgxIcon icon={GLYPHS.file} size={28} color={colorToken('textSecondary')} />
      )}
      <Box style={{ layout: { display: 'flex', direction: 'column', flexGrow: 1, width: px(0) } }}>
        <Text size={13} weight={600} style={{ typography: { truncate: true } }}>
          {file.name}
        </Text>
        <Text size={11.5} tone="muted">
          {`${Math.max(1, Math.round(file.bytes.length / 1024))} KB`}
        </Text>
      </Box>
      <Button
        size="sm"
        onClick={() => {
          session.host.files
            .save(file.name, file.bytes)
            .then(undefined, (error: unknown) => session.set({ trouble: saidOf(error) }));
        }}
      >
        {t('Save…')}
      </Button>
    </Box>
  );
}

/** What came of the last run, under the steps. */
export function Result({
  session,
  id,
}: {
  readonly session: ShortcutsSession;
  readonly id: string;
}): React.ReactElement | null {
  const t = useTranslation();
  const locale = systemLocale(useSystemTimeLocale());
  const going = useLook(session).going.get(id);
  if (!going || going.state === 'running') return null;
  const { state, output, problem } = going;
  const title =
    state === 'failed'
      ? 'The shortcut could not be run.'
      : state === 'cancelled'
        ? 'Stopped'
        : output.length > 0
          ? 'Result'
          : 'Done';
  return (
    <Box
      dataKind="shortcut-result"
      ariaLive="polite"
      style={{ layout: { width: pct(100), padding: insets(8, 0) } }}
    >
      <Card marked={state === 'failed' ? 'hueRed' : state === 'completed' ? 'hueGreen' : undefined}>
        <Box
          style={{
            layout: { display: 'flex', direction: 'row', alignItems: 'center', gap: px(8) },
          }}
        >
          <KgxIcon
            icon={GLYPHS[state === 'failed' ? 'alert' : state === 'cancelled' ? 'stop' : 'check']}
            size={18}
            color={colorToken(
              state === 'failed' ? 'hueRed' : state === 'cancelled' ? 'textSecondary' : 'hueGreen',
            )}
          />
          <Text size={13} weight={600} style={{ layout: { flexGrow: 1 } }}>
            {t(title)}
          </Text>
          {output.length > 0 && (
            <Button
              size="sm"
              onClick={() => void session.host.clipboard.write(joined(output, locale))}
            >
              {t('Copy')}
            </Button>
          )}
        </Box>
        {problem !== undefined && <Text size={12.5}>{phraseWords(problem, t)}</Text>}
        {output.slice(0, MOST).map((item, at) => (
          <Piece key={at} item={item} session={session} />
        ))}
        {output.length > MOST && (
          <Text size={12} tone="muted">
            {t('And {count} more', { count: output.length - MOST })}
          </Text>
        )}
      </Card>
    </Box>
  );
}
