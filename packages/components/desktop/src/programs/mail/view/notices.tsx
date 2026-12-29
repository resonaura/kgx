/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, Button, Pressable, Text, useKgxUi } from '@kgx/ui';
import { createGlassSurfaceMaterial } from '@kgx/theme-mizu';
import { useTranslation } from '../../../locale/i18n.js';
import { phraseWords } from '../../../locale/phrase.js';
import { QuickView } from '../../media/quickview.js';
import type { MediaBridge } from '../../media/types.js';
import { files } from '../library/query.js';
import type { MailSession } from '../session.js';
import { useLook } from './parts.js';

const line = {
  display: 'flex',
  direction: 'row',
  alignItems: 'center',
  gap: px(10),
} as const;

/** At the bottom: a letter that can still be stopped, or what went wrong. */
export function Notices({ session }: { readonly session: MailSession }): React.ReactElement | null {
  const t = useTranslation();
  const { theme } = useKgxUi();
  const { leaving, trouble } = useLook(session);
  const [now, setNow] = React.useState(session.now);
  const until = leaving?.until;
  React.useEffect(() => {
    if (until === undefined) return undefined;
    setNow(session.now());
    const timer = setInterval(() => setNow(session.now()), 250);
    return () => clearInterval(timer);
  }, [session, until]);
  const glass = React.useMemo(
    () => createGlassSurfaceMaterial(theme, { variant: 'regular' }),
    [theme],
  );
  const left = until === undefined ? 0 : Math.ceil((until - now) / 1000);
  if (left <= 0 && !trouble) return null;
  return (
    <Box
      role={trouble ? 'alert' : 'status'}
      style={{
        layout: {
          ...line,
          position: 'absolute',
          justifyContent: 'center',
          inset: { left: px(0), right: px(0), bottom: px(18) },
          zIndex: 20,
        },
        pointerEvents: 'none',
      }}
    >
      <Box
        motion={{
          initial: { opacity: 0, y: 14 },
          animate: { opacity: 1, y: 0 },
          durationMs: 220,
          ease: 'easeOut',
        }}
        style={{
          layout: { ...line, padding: insets(8, 9, 8, 18), maxWidth: px(520) },
          corners: corners(22, 'round'),
          material: glass,
          shadows: [{ offsetX: 0, offsetY: 8, blurRadius: 26, color: rgba(0, 0, 0, 0.24) }],
          pointerEvents: 'auto',
        }}
      >
        <Text
          size={13}
          tone={trouble ? 'critical' : 'primary'}
          style={{ layout: { flexShrink: 1 }, typography: { tabularNums: true } }}
        >
          {trouble ? phraseWords(trouble, t) : t('Sending in {count} s', { count: left })}
        </Text>
        {trouble ? (
          <Button size="sm" onClick={() => session.set({ trouble: null })}>
            {t('OK')}
          </Button>
        ) : (
          <Pressable
            onActivate={() => void session.post.undo()}
            style={{
              layout: { padding: insets(5, 13) },
              corners: corners(15, 'round'),
              material: new SolidMaterial(colorToken('accent')),
            }}
          >
            <Text
              size={13}
              weight={600}
              style={{ typography: { color: colorToken('accentForeground') } }}
            >
              {t('Undo Send')}
            </Text>
          </Pressable>
        )}
      </Box>
    </Box>
  );
}

/** Looks into an attachment without opening another program. */
export function AttachmentLook({
  session,
}: {
  readonly session: MailSession;
}): React.ReactElement | null {
  const { look } = useLook(session);
  const message = look ? session.message(look.message) : undefined;
  const media = React.useMemo<MediaBridge>(
    () => ({
      read: async (id) => {
        const file = message?.attachments.find((one) => one.id === id);
        const bytes = message && file ? await session.bytes(message, file) : null;
        if (!bytes) throw new Error(file?.name ?? id);
        return bytes;
      },
    }),
    [session, message],
  );
  if (!look || !message) return null;
  const beside = files(message).map(({ id, name, size }) => ({
    id,
    name,
    type: 'file' as const,
    parentId: null,
    size,
  }));
  const entry = beside.find(({ id }) => id === look.file);
  if (!entry) return null;
  return (
    <Box
      style={{
        layout: {
          position: 'absolute',
          inset: insets(0),
          width: pct(100),
          height: pct(100),
          zIndex: 40,
        },
      }}
    >
      <QuickView
        entry={entry}
        beside={beside}
        media={media}
        onSelect={({ id }) => session.set({ look: { message: message.id, file: id } })}
        onClose={() => session.set({ look: null })}
        onOpen={({ id }) => void session.save(message, [id])}
      />
    </Box>
  );
}
