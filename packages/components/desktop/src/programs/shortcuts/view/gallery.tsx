/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, pct, px } from '@kgx/ir';
import { Box, Button, ScrollView, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { TEMPLATES, type Template } from '../library/gallery.js';
import type { ShortcutsSession } from '../session.js';
import { Card, Face, useLibrary } from './parts.js';

function Offer({
  session,
  template,
  width,
}: {
  readonly session: ShortcutsSession;
  readonly template: Template;
  readonly width: number;
}): React.ReactElement {
  const t = useTranslation();
  const { shortcuts } = useLibrary(session);
  const name = t(template.name);
  const has = shortcuts.some((one) => one.name === name);
  return (
    <Box style={{ layout: { width: px(width) } }}>
      <Card>
        <Box
          style={{
            layout: { display: 'flex', direction: 'row', gap: px(12), alignItems: 'center' },
          }}
        >
          <Face glyph={template.glyph} hue={template.hue} size={42} />
          <Box
            style={{
              layout: {
                display: 'flex',
                direction: 'column',
                gap: px(2),
                flexGrow: 1,
                width: px(0),
              },
            }}
          >
            <Text size={13.5} weight={600}>
              {name}
            </Text>
            <Text size={12} tone="muted">
              {t(template.about)}
            </Text>
          </Box>
          <Button
            size="sm"
            variant={has ? 'secondary' : 'primary'}
            aria-label={`${t(has ? 'Add Again' : 'Add')}: ${name}`}
            onClick={() => session.install(template)}
          >
            {t(has ? 'Add Again' : 'Add')}
          </Button>
        </Box>
      </Card>
    </Box>
  );
}

/** Shortcuts that are ready to be used. */
export function Gallery({
  session,
  width,
}: {
  readonly session: ShortcutsSession;
  readonly width: number;
}): React.ReactElement {
  const t = useTranslation();
  const groups = [...new Set(TEMPLATES.map(({ group }) => group))];
  const room = width - 40;
  const wide = room >= 640 ? Math.floor((room - 12) / 2) : room;
  return (
    <ScrollView style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}>
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'column',
            gap: px(10),
            padding: insets(6, 20, 24, 20),
          },
        }}
      >
        {groups.map((group) => (
          <React.Fragment key={group}>
            <Text
              size={17}
              weight={700}
              role="heading"
              style={{ layout: { padding: insets(8, 0, 0, 2) } }}
            >
              {t(group)}
            </Text>
            <Box
              style={{ layout: { display: 'flex', direction: 'row', wrap: 'wrap', gap: px(12) } }}
            >
              {TEMPLATES.filter((one) => one.group === group).map((template) => (
                <Offer key={template.id} session={session} template={template} width={wide} />
              ))}
            </Box>
          </React.Fragment>
        ))}
      </Box>
    </ScrollView>
  );
}
