/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, Button, Pressable, ScrollView, Text, VirtualList } from '@kgx/ui';
import type { LogReport } from '../../../core/log/types.js';
import { useTranslation } from '../../../locale/i18n.js';
import { formatMoment, useSystemTimeLocale } from '../../../locale/system.js';
import { Formats } from '../../monitor/model/formats.js';
import { readReport, type ReadReport } from '../log/report.js';
import type { ConsoleSession } from '../session.js';
import { useLook } from './parts.js';

const LIST = 210;
const ROW = 17;
/** Of a letter of 11.5 points in a type whose letters are all as wide. */
const LETTER = 7;

type Row =
  | { readonly id: number; readonly kind: 'title' | 'line'; readonly text: string }
  | { readonly id: number; readonly kind: 'fact'; readonly name: string; readonly text: string };

/** Lines that are longer than the page go on in the next one. */
function rowsOf({ facts, parts }: ReadReport, letters: number): readonly Row[] {
  const rows: Row[] = [];
  const line = (text: string): void => {
    if (text === '') rows.push({ id: rows.length, kind: 'line', text });
    for (let at = 0; at < text.length; at += letters)
      rows.push({ id: rows.length, kind: 'line', text: text.slice(at, at + letters) });
  };
  for (const [name, text] of facts) rows.push({ id: rows.length, kind: 'fact', name, text });
  for (const { title, lines } of parts) {
    if (rows.length > 0) line('');
    if (title) rows.push({ id: rows.length, kind: 'title', text: title });
    for (const text of lines) line(text);
  }
  return rows;
}

const mono = { fontFamily: 'mono', whiteSpace: 'pre' } as const;

function Shape({ row }: { readonly row: Row }): React.ReactElement {
  if (row.kind === 'fact')
    return (
      <Box style={{ layout: { display: 'flex', direction: 'row', gap: px(10), width: pct(100) } }}>
        <Text size={11.5} tone="muted" style={{ layout: { width: px(118), flexShrink: 0 } }}>
          {row.name}
        </Text>
        <Text
          size={11.5}
          style={{ layout: { flexGrow: 1, width: px(0) }, typography: { truncate: true } }}
        >
          {row.text}
        </Text>
      </Box>
    );
  if (row.kind === 'title')
    return (
      <Text size={12} weight={700}>
        {row.text}
      </Text>
    );
  return (
    <Text size={11.5} tone="secondary" style={{ typography: mono }}>
      {row.text}
    </Text>
  );
}

function Report({
  session,
  report,
  width,
}: {
  readonly session: ConsoleSession;
  readonly report: LogReport;
  readonly width: number;
}): React.ReactElement {
  const t = useTranslation();
  const { host } = session;
  const [text, setText] = React.useState<string | null>(null);
  React.useEffect(() => {
    let over = false;
    setText(null);
    session.text(report).then(
      (read) => {
        if (!over) setText(read);
      },
      () => {
        if (!over) setText(t('This report cannot be read.'));
      },
    );
    return () => {
      over = true;
    };
  }, [session, report, t]);
  const read = React.useMemo(() => (text === null ? null : readReport(text)), [text]);
  const letters = Math.max(30, Math.floor((width - 44) / LETTER));
  const rows = React.useMemo(() => (read ? rowsOf(read, letters) : []), [read, letters]);
  const { path } = report;
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          flexGrow: 1,
          width: px(0),
          height: pct(100),
        },
      }}
    >
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(6),
            width: pct(100),
            padding: insets(2, 14, 10, 18),
            flexShrink: 0,
          },
        }}
      >
        <Text
          size={15}
          weight={600}
          style={{ layout: { flexGrow: 1, width: px(0) }, typography: { truncate: true } }}
        >
          {report.name}
        </Text>
        {path !== undefined && host.reveal && (
          <Button size="sm" onClick={() => host.reveal?.(path)}>
            {t('Show in Files')}
          </Button>
        )}
        {host.save && (
          <Button size="sm" onClick={() => session.attempt(() => session.share())}>
            {t('Save As…')}
          </Button>
        )}
      </Box>
      <VirtualList<Row>
        items={rows}
        getKey={({ id }) => String(id)}
        rowHeight={ROW}
        overscan={10}
        paddingBottomPx={16}
        resetKey={report.id}
        ariaLabel={report.name}
        style={{ layout: { flexGrow: 1, height: px(0), padding: insets(0, 14, 0, 18) } }}
        renderItem={(row) => <Shape row={row} />}
      />
    </Box>
  );
}

/** The reports of one kind, and the one that is chosen as it can be read. */
export function Reports({
  session,
  width,
}: {
  readonly session: ConsoleSession;
  readonly width: number;
}): React.ReactElement {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const formats = React.useMemo(() => new Formats(system), [system]);
  const { place } = useLook(session);
  const { report } = session;
  const list = place === 'device' ? [] : session.reportsOf(place);
  if (!report)
    return (
      <Box
        style={{
          layout: { display: 'flex', alignItems: 'center', justifyContent: 'center', flexGrow: 1 },
        }}
      >
        <Text size={15} weight={600} tone="secondary">
          {t('No Reports')}
        </Text>
      </Box>
    );
  const single = place === 'system';
  const side = single ? 0 : Math.min(LIST, width * 0.4);
  return (
    <Box
      style={{
        layout: { display: 'flex', direction: 'row', flexGrow: 1, height: px(0), width: pct(100) },
      }}
    >
      {!single && (
        <ScrollView
          style={{
            layout: {
              width: px(side),
              height: pct(100),
              flexShrink: 0,
              padding: insets(0, 6, 10, 10),
            },
            border: {
              width: 0,
              color: colorToken('border'),
              sides: { right: { width: 1, color: colorToken('border') } },
            },
          }}
        >
          {list.map((one) => {
            const on = one.id === report.id;
            const when = formatMoment(system, one.time, {
              month: 'short',
              day: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
            });
            return (
              <Pressable
                key={one.id}
                ariaLabel={`${one.process ?? one.name}, ${when}`}
                ariaSelected={on}
                onActivate={() => session.set({ report: one.id })}
                style={{
                  layout: {
                    display: 'flex',
                    direction: 'column',
                    alignItems: 'start',
                    justifyContent: 'center',
                    gap: px(1),
                    width: pct(100),
                    height: px(44),
                    padding: insets(0, 10),
                  },
                  corners: corners(9, 'superellipse', 1.4),
                  material: new SolidMaterial(
                    on ? colorToken('selectionHighlight') : transparentColor,
                  ),
                }}
              >
                <Text
                  size={12.5}
                  weight={500}
                  style={{ layout: { maxWidth: pct(100) }, typography: { truncate: true } }}
                >
                  {one.process ?? one.name}
                </Text>
                <Text
                  size={11}
                  tone="muted"
                  style={{ layout: { maxWidth: pct(100) }, typography: { truncate: true } }}
                >
                  {[when, one.bytes === undefined ? '' : formats.bytes(one.bytes)]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
      <Report session={session} report={report} width={width - side} />
    </Box>
  );
}
