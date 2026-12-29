/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, KgxIcon, Pressable, Row, ScrollView, Stack, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { chapterAt, outlineOf, pageOf, type Chapter } from '../pdf/outline.js';
import type { PartProps } from './parts.js';

/** What the author of a document wrote as its contents. */
export function Contents({ session, state }: PartProps): React.ReactElement {
  const t = useTranslation();
  const { pdf, pageIndex } = state;
  const chapters = React.useMemo(() => (pdf?.file ? outlineOf(pdf.file) : []), [pdf?.file]);
  const [turned, setTurned] = React.useState<ReadonlySet<Chapter>>(new Set());
  const here = pdf ? chapterAt(chapters, pdf, pageIndex) : null;
  if (!pdf || chapters.length === 0)
    return (
      <Stack align="center" style={{ layout: { padding: insets(40, 12) } }}>
        <Text size={12} tone="secondary">
          {t('No table of contents')}
        </Text>
      </Stack>
    );
  const rows = (list: readonly Chapter[], depth: number): React.ReactNode =>
    list.map((chapter, index) => {
      const page = pageOf(chapter, pdf);
      const open = chapter.open !== turned.has(chapter);
      const active = chapter === here;
      return (
        <React.Fragment key={index}>
          <Row
            align="center"
            gapPx={2}
            style={{
              layout: { padding: insets(0, 8, 0, 4 + depth * 12), minHeight: px(26) },
              corners: corners(7, 'round'),
              material: new SolidMaterial(
                active ? colorToken('selectionHighlight') : transparentColor,
              ),
            }}
          >
            <Box style={{ layout: { width: px(16), flexShrink: 0 } }}>
              {chapter.children.length > 0 && (
                <Pressable
                  ariaLabel={open ? t('Collapse') : t('Expand')}
                  ariaExpanded={open}
                  onActivate={() =>
                    setTurned((was) => {
                      const next = new Set(was);
                      if (!next.delete(chapter)) next.add(chapter);
                      return next;
                    })
                  }
                  style={{
                    layout: { padding: insets(3) },
                    material: new SolidMaterial(transparentColor),
                  }}
                >
                  <KgxIcon
                    name={open ? 'chevron-down' : 'chevron-right'}
                    size={10}
                    color={colorToken('textSecondary')}
                  />
                </Pressable>
              )}
            </Box>
            <Pressable
              ariaPressed={active}
              disabled={page < 0}
              onActivate={() => session.goPage(page)}
              style={{
                layout: {
                  display: 'flex',
                  direction: 'row',
                  justifyContent: 'between',
                  gap: px(6),
                  flexGrow: 1,
                  minWidth: px(0),
                  padding: insets(4, 0),
                },
                material: new SolidMaterial(transparentColor),
              }}
            >
              <Text
                size={12}
                weight={active ? 600 : 400}
                style={{ layout: { minWidth: px(0) }, typography: { truncate: true } }}
              >
                {chapter.title}
              </Text>
              {page >= 0 && (
                <Text size={11} tone="muted">
                  {page + 1}
                </Text>
              )}
            </Pressable>
          </Row>
          {open && rows(chapter.children, depth + 1)}
        </React.Fragment>
      );
    });
  return (
    <ScrollView
      ariaLabel={t('Table of Contents')}
      shadowSizePx={0}
      style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
    >
      <Box style={{ layout: { padding: insets(6, 8) } }}>{rows(chapters, 0)}</Box>
    </ScrollView>
  );
}
