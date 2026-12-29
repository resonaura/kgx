/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, ContextMenu, KgxIcon, Pressable, ProgressBar, Row, ScrollView, Text } from '@kgx/ui';
import { isOver, type Printer, type PrintJob } from '../../../core/printing.js';
import { localizeMenu, useLocalize, useTranslation, type Message } from '../../../locale/i18n.js';
import { phraseWords } from '../../../locale/phrase.js';
import { formatMoment, useSystemTimeLocale } from '../../../locale/system.js';
import { Formats } from '../../monitor/model/formats.js';
import { Drop, Pulled, PullGround } from '../../shortcuts/view/pull.js';
import { jobMenu } from '../menus.js';
import { JOB_STATES } from '../names.js';
import type { PrintSession } from '../session.js';
import { SIGNS } from '../signs.js';
import { Deed, FILL, useLook, usePrinting } from './parts.js';

const ROW = 38;
const DEEDS = 78;
interface Column {
  readonly id: 'state' | 'pages' | 'progress' | 'submitted' | 'user' | 'size';
  readonly label: Message;
  readonly width: number;
  /** How wide the table has to be for it. */
  readonly from: number;
}
const COLUMNS: readonly Column[] = [
  { id: 'state', label: 'Status', width: 92, from: 0 },
  { id: 'pages', label: 'Pages', width: 58, from: 480 },
  { id: 'progress', label: 'Progress', width: 96, from: 560 },
  { id: 'submitted', label: 'Submitted', width: 116, from: 690 },
  { id: 'user', label: 'User', width: 76, from: 800 },
  { id: 'size', label: 'Size', width: 72, from: 880 },
];

function useCells() {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const formats = React.useMemo(() => new Formats(system), [system]);
  return (job: PrintJob, id: Column['id']): React.ReactNode => {
    const { state, pages, printed, submitted, user, bytes } = job;
    switch (id) {
      case 'state':
        return t(JOB_STATES[state]);
      case 'pages':
        return pages === undefined
          ? '—'
          : state === 'printing'
            ? `${Math.min(pages, Math.floor(printed) + 1)} / ${pages}`
            : String(pages);
      case 'progress': {
        if (state === 'printing')
          return (
            <ProgressBar
              aria-label={t('Progress')}
              {...(pages ? { value: (printed / pages) * 100 } : { isIndeterminate: true })}
            />
          );
        return state === 'done' ? formats.percent(100, 0) : '—';
      }
      case 'submitted':
        return formatMoment(system, submitted, {
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        });
      case 'user':
        return user;
      case 'size':
        return bytes === undefined ? '—' : formats.bytes(bytes);
    }
  };
}

function JobRow({
  session,
  job,
  columns,
  on,
}: {
  readonly session: PrintSession;
  readonly job: PrintJob;
  readonly columns: readonly Column[];
  readonly on: boolean;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const cell = useCells();
  const over = isOver(job);
  const { port } = session;
  return (
    <ContextMenu
      aria-label={job.name}
      style={FILL}
      items={localizeMenu(jobMenu(session, job), localize)}
      onOpenChange={(open) => {
        if (open) session.set({ job: job.id });
      }}
    >
      <Box style={{ layout: { position: 'relative', width: pct(100), height: px(ROW) } }}>
        <Pressable
          ariaLabel={`${job.name}, ${t(JOB_STATES[job.state])}`}
          ariaSelected={on}
          onActivate={() => session.set({ job: job.id })}
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              gap: px(10),
              width: pct(100),
              height: px(ROW),
              padding: insets(0, DEEDS, 0, 10),
            },
            corners: corners(9, 'superellipse', 1.4),
            material: new SolidMaterial(on ? colorToken('selectionHighlight') : transparentColor),
            opacity: over ? 0.7 : 1,
          }}
        >
          <KgxIcon icon={SIGNS.document} size={18} color={colorToken('textSecondary')} />
          <Box style={{ layout: { flexGrow: 1, width: px(0) } }}>
            <Text
              size={12.5}
              weight={500}
              style={{ typography: { truncate: true, align: 'left' } }}
            >
              {job.name}
            </Text>
            {job.trouble && (
              <Text
                size={11}
                tone="critical"
                style={{ typography: { truncate: true, align: 'left' } }}
              >
                {phraseWords(job.trouble, t)}
              </Text>
            )}
          </Box>
          {columns.map(({ id, width }) => {
            const said = cell(job, id);
            return (
              <Box key={id} style={{ layout: { width: px(width), flexShrink: 0 } }}>
                {typeof said === 'string' ? (
                  <Text
                    size={12}
                    tone={job.state === 'failed' && id === 'state' ? 'critical' : 'secondary'}
                    style={{ typography: { truncate: true, align: 'left', tabularNums: true } }}
                  >
                    {said}
                  </Text>
                ) : (
                  said
                )}
              </Box>
            );
          })}
        </Pressable>
        <Row
          align="center"
          justify="end"
          gapPx={2}
          style={{
            layout: {
              position: 'absolute',
              inset: { right: px(8), top: px((ROW - 24) / 2) },
            },
          }}
        >
          {over ? (
            <Deed
              label={t('Print Again')}
              icon={SIGNS.again}
              action={job.again ? () => session.attempt(() => port.again(job.id)) : undefined}
            />
          ) : (
            <Deed
              label={t(job.state === 'held' ? 'Resume' : 'Hold')}
              icon={job.state === 'held' ? SIGNS.resume : SIGNS.pause}
              action={() => session.toggleHold(job)}
            />
          )}
          <Deed
            label={t(over ? 'Remove from List' : 'Cancel Job')}
            icon={SIGNS.cancel}
            action={() => session.attempt(() => port.cancel(job.id))}
          />
        </Row>
      </Box>
    </ContextMenu>
  );
}

/** What waits for the printer and what it has done. A job is pulled above another to go first. */
export function Queue({
  session,
  printer,
  width,
}: {
  readonly session: PrintSession;
  readonly printer: Printer;
  readonly width: number;
}): React.ReactElement {
  const t = useTranslation();
  usePrinting(session);
  const { job: chosen, query } = useLook(session);
  const jobs = session.jobsOf(printer.id);
  const columns = COLUMNS.filter(({ from }) => width >= from);
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          flexGrow: 1,
          width: pct(100),
          height: px(0),
          minHeight: px(0),
        },
      }}
    >
      <Row
        align="center"
        gapPx={10}
        style={{
          layout: {
            height: px(26),
            flexShrink: 0,
            margin: insets(0, 12),
            padding: insets(0, DEEDS, 0, 38),
          },
          border: {
            width: 0,
            style: 'solid',
            color: colorToken('border'),
            sides: { bottom: { width: 0.5, color: colorToken('border') } },
          },
        }}
      >
        <Box style={{ layout: { flexGrow: 1, width: px(0) } }}>
          <Text size={11} weight={600} tone="muted" style={{ typography: { truncate: true } }}>
            {t('Document Name')}
          </Text>
        </Box>
        {columns.map(({ id, label, width: wide }) => (
          <Box key={id} style={{ layout: { width: px(wide), flexShrink: 0 } }}>
            <Text size={11} weight={600} tone="muted" style={{ typography: { truncate: true } }}>
              {t(label)}
            </Text>
          </Box>
        ))}
      </Row>
      {jobs.length === 0 ? (
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: px(6),
              flexGrow: 1,
              padding: insets(20, 30),
            },
          }}
        >
          <Text size={15} weight={600} tone="secondary">
            {t(query.trim() === '' ? 'No Print Jobs' : 'Nothing Found')}
          </Text>
          {query.trim() === '' && (
            <Text size={12} tone="muted" style={{ typography: { align: 'center' } }}>
              {t('Drop documents here to print them.')}
            </Text>
          )}
        </Box>
      ) : (
        <PullGround
          ghost={(id) => (
            <Text size={12.5} weight={600}>
              {jobs.find((job) => job.id === id)?.name ?? ''}
            </Text>
          )}
        >
          <ScrollView
            style={{
              layout: { width: pct(100), height: pct(100), padding: insets(6, 12, 12, 12) },
            }}
          >
            {jobs.map((job) => {
              const row = (
                <JobRow session={session} job={job} columns={columns} on={job.id === chosen} />
              );
              return isOver(job) ? (
                <React.Fragment key={job.id}>{row}</React.Fragment>
              ) : (
                <Drop
                  key={job.id}
                  id={`job:${job.id}`}
                  mark="above"
                  onDrop={(ids) => {
                    const [first] = ids;
                    if (first !== undefined && first !== job.id)
                      session.attempt(() => session.port.before(first, job.id));
                  }}
                >
                  <Pulled id={job.id} whole>
                    {row}
                  </Pulled>
                </Drop>
              );
            })}
          </ScrollView>
        </PullGround>
      )}
    </Box>
  );
}
