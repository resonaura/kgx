/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Text, VirtualList } from '@kgx/ui';
import type { PrintSource } from '../../../core/printing.js';
import { useTranslation } from '../../../locale/i18n.js';
import { phraseWords, type Said } from '../../../locale/phrase.js';
import { PdfPageThumb } from '../../media/thumbnails.js';
import type { FilterBook } from '../../filters/filter.js';
import { openPdf } from '../../viewer/pdf/paper.js';
import type { PdfPageModel } from '../../viewer/pdf/types.js';
import { reasonOf } from '../desk.js';
import { impose } from '../paper/impose.js';
import { layOut, type LaidOut, type PrintChoice } from './choice.js';

export interface Laid {
  readonly laid: LaidOut | null;
  readonly pages: readonly PdfPageModel[];
  /** The next one is being made. */
  readonly busy: boolean;
  /** Nothing can be printed with what was typed as pages. */
  readonly none: boolean;
  readonly trouble: Said | null;
}
const FIRST: Laid = { laid: null, pages: [], busy: true, none: false, trouble: null };
/** A person who types or presses quickly does not want each step of it drawn. */
const WAIT = 140;

/** The sheets as they will come out, made anew when something about them is changed. */
export function useLaid(
  source: PrintSource,
  choice: PrintChoice,
  range: string,
  filters?: FilterBook,
): Laid {
  const [state, setState] = React.useState(FIRST);
  const { paper, landscape, scale, perSheet, filter } = choice;
  const latest = React.useRef(choice);
  latest.current = choice;
  const first = React.useRef(true);
  React.useEffect(() => {
    let wanted = true;
    setState((now) => ({ ...now, busy: true }));
    const make = async (): Promise<Laid> => {
      const laid = await layOut(source, latest.current, range, filters);
      if (!laid) return { ...FIRST, busy: false, none: true };
      const { pdf } = await openPdf(await impose(laid.model, laid.sheets));
      return { laid, pages: pdf.pages, busy: false, none: false, trouble: null };
    };
    const timer = setTimeout(
      () => {
        first.current = false;
        make().then(
          (next) => wanted && setState(next),
          (error: unknown) =>
            wanted && setState({ ...FIRST, busy: false, trouble: reasonOf(error) }),
        );
      },
      first.current ? 0 : WAIT,
    );
    return () => {
      wanted = false;
      clearTimeout(timer);
    };
  }, [source, range, paper, landscape, scale, perSheet, filter, filters]);
  return state;
}

const WORDS = 24;
const SPACE = 14;

export function Preview({
  state: { pages, busy, none, trouble },
  width,
  height,
}: {
  readonly state: Laid;
  readonly width: number;
  readonly height: number;
}): React.ReactElement {
  const t = useTranslation();
  const wide = width - 2 * SPACE - 10;
  const highest = height - 2 * SPACE - WORDS;
  const [first] = pages;
  const by = first ? Math.min(wide / first.width, highest / first.height) : 1;
  const tallest = pages.reduce((most, page) => Math.max(most, page.height * by), 0);
  const words = trouble
    ? phraseWords(trouble, t)
    : none
      ? t('There are no such pages.')
      : busy && pages.length === 0
        ? t('Preparing the preview…')
        : null;
  return (
    <Box
      role="group"
      ariaLabel={t('Preview')}
      style={{
        layout: {
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: px(width),
          height: px(height),
          flexShrink: 0,
        },
        corners: corners(14, 'superellipse', 1.4),
        material: new SolidMaterial(colorToken('textPrimary', 0.07)),
      }}
    >
      {words === null ? (
        <VirtualList
          items={pages}
          getKey={({ id }) => id}
          rowHeight={tallest + WORDS}
          paddingTopPx={SPACE}
          paddingBottomPx={SPACE - 8}
          ariaLabel={t('Preview')}
          style={{ layout: { width: pct(100), height: pct(100) } }}
          renderItem={(page, at) => (
            <Box
              style={{
                layout: {
                  display: 'flex',
                  direction: 'column',
                  alignItems: 'center',
                  width: pct(100),
                },
                opacity: busy ? 0.6 : 1,
              }}
            >
              <PdfPageThumb page={page} width={Math.floor(page.width * by)} />
              <Text
                size={11}
                tone="muted"
                style={{
                  layout: { padding: insets(4, 0, 0, 0) },
                  typography: { tabularNums: true },
                }}
              >
                {t('Page {page} of {count}', { page: at + 1, count: pages.length })}
              </Text>
            </Box>
          )}
        />
      ) : (
        <Text
          size={12}
          tone={trouble ? 'critical' : 'muted'}
          role="status"
          style={{ layout: { padding: insets(0, 20) }, typography: { align: 'center' } }}
        >
          {words}
        </Text>
      )}
    </Box>
  );
}
