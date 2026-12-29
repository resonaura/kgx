/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import { Box, Button, Pressable, Row, ScrollView, SegmentedControl, Stack, Text } from '@kgx/ui';
import { useTranslation, type Message } from '../../../locale/i18n.js';
import { formatMoment, useSystemTimeLocale } from '../../../locale/system.js';
import type { ProgramWindow } from '../../host.js';
import type { Row as Process } from '../model/derive.js';
import type { OpenThings, SocketStat } from '../model/types.js';
import { INSPECTOR_PAGES, type InspectorPage, type MonitorSession } from '../session.js';
import { Ending } from './ending.js';
import { PartFrame } from './frame.js';
import { useFormats, useNamed, useProcessName } from './words.js';

const PAGE_NAMES: Readonly<Record<InspectorPage, Message>> = {
  memory: 'Memory',
  statistics: 'Statistics',
  open: 'Open Files and Ports',
};

type Facts = readonly (readonly [Message, string])[];

function Pairs({ facts }: { readonly facts: Facts }) {
  const t = useTranslation();
  return (
    <Stack gapPx={7}>
      {facts.map(([label, value]) => (
        <Row key={label} gapPx={12} justify="between" align="start">
          <Text size={12.5} tone="secondary" style={{ layout: { flexShrink: 0 } }}>
            {t(label)}
          </Text>
          <Text
            size={12.5}
            style={{
              layout: { minWidth: px(0) },
              typography: { tabularNums: true, align: 'right' },
            }}
          >
            {value}
          </Text>
        </Row>
      ))}
    </Stack>
  );
}

const socketText = ({ protocol, local, remote, state }: SocketStat): string =>
  `${protocol} ${local}${remote === null ? '' : ` → ${remote}`}${state === null ? '' : ` (${state})`}`;

function Listed({ title, lines }: { readonly title: Message; readonly lines: readonly string[] }) {
  const t = useTranslation();
  if (lines.length === 0) return null;
  return (
    <Stack gapPx={3}>
      <Text size={11.5} weight={600} tone="secondary">
        {t(title)}
      </Text>
      {lines.map((line, index) => (
        <Text key={`${index}-${line}`} size={11.5}>
          {line}
        </Text>
      ))}
    </Stack>
  );
}

/** What it has open is read once a second at most, and only while it is shown. */
const OPEN_MS = 3000;

function Open({ session, pid }: { readonly session: MonitorSession; readonly pid: number }) {
  const t = useTranslation();
  const [open, setOpen] = React.useState<OpenThings | null>(null);
  React.useEffect(() => {
    let on = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = async (): Promise<void> => {
      const next = await session.host.backend.open(pid);
      if (!on) return;
      setOpen(next);
      timer = setTimeout(() => void read(), OPEN_MS);
    };
    void read();
    return () => {
      on = false;
      clearTimeout(timer);
    };
  }, [session, pid]);
  if (!open) return null;
  const nothing = open.files.length + open.libraries.length + open.sockets.length === 0;
  if (open.denied || nothing) {
    return (
      <Text size={12.5} tone="secondary">
        {t(
          open.denied
            ? 'The system does not tell you what this process has open.'
            : 'Nothing is open.',
        )}
      </Text>
    );
  }
  return (
    <Stack gapPx={14}>
      <Listed title="Connections" lines={open.sockets.map(socketText)} />
      <Listed title="Files" lines={open.files} />
      <Listed title="Libraries" lines={open.libraries} />
    </Stack>
  );
}

function useFacts(row: Process): Readonly<Record<'head' | 'memory' | 'statistics', Facts>> {
  const t = useTranslation();
  const { bytes, number, percent, time } = useFormats();
  const locale = useSystemTimeLocale();
  return {
    head: [
      ['User', row.user],
      ['% CPU', percent(row.cpu, 2)],
      ['State', t(row.state)],
      [
        'Started',
        formatMoment(locale, row.started, {
          day: 'numeric',
          month: 'short',
          hour: 'numeric',
          minute: '2-digit',
        }),
      ],
    ],
    memory: [
      ['Real Memory Size', bytes(row.resident)],
      ['Virtual Memory Size', bytes(row.virtual)],
      ['Shared Memory Size', bytes(row.shared)],
      ['Private Memory Size', bytes(row.memory)],
      ['Swap Used', bytes(row.swap)],
    ],
    statistics: [
      ['Threads', number(row.threads)],
      ['Ports', number(row.descriptors)],
      ['CPU Time', time(row.cpuMs)],
      ['Context Switches', number(row.switches)],
      ['Page Faults', number(row.minorFaults)],
      ['Page Ins', number(row.majorFaults)],
      ['Nice', number(row.nice)],
      ['Command', row.command],
    ],
  };
}

function Known({
  session,
  row,
  first,
}: {
  readonly session: MonitorSession;
  readonly row: Process;
  readonly first: InspectorPage;
}) {
  const t = useTranslation();
  const [page, setPage] = React.useState(first);
  const facts = useFacts(row);
  const named = useNamed();
  const above = session.now.state()?.rows.find(({ pid }) => pid === row.parent);
  const parent = above && named(above);
  return (
    <>
      <Stack gapPx={12} style={{ layout: { padding: insets(4, 18, 12, 18), flexShrink: 0 } }}>
        {parent && (
          <Row gapPx={12} justify="between">
            <Text size={12.5} tone="secondary">
              {t('Parent Process')}
            </Text>
            <Pressable
              ariaLabel={`${t('Parent Process')}: ${parent.name}`}
              onActivate={() => session.inspect(parent.pid)}
            >
              <Text size={12.5} style={{ typography: { color: colorToken('accent') } }}>
                {`${parent.name} (${parent.pid})`}
              </Text>
            </Pressable>
          </Row>
        )}
        <Pairs facts={facts.head} />
        <SegmentedControl<InspectorPage>
          aria-label={t('Inspect Process')}
          size="sm"
          even
          value={page}
          items={INSPECTOR_PAGES.map((value) => ({ value, label: t(PAGE_NAMES[value]) }))}
          onChange={setPage}
        />
      </Stack>
      <ScrollView style={{ layout: { flexGrow: 1, flexShrink: 1, minHeight: px(0) } }}>
        <Box
          style={{
            layout: { margin: insets(0, 18), padding: insets(12, 14) },
            corners: corners(10),
            material: new SolidMaterial(colorToken('textPrimary', 0.04)),
          }}
        >
          {page === 'open' ? (
            <Open session={session} pid={row.pid} />
          ) : (
            <Pairs facts={facts[page]} />
          )}
        </Box>
      </ScrollView>
      <Row
        justify="end"
        gapPx={8}
        style={{ layout: { padding: insets(12, 18, 16, 18), flexShrink: 0 } }}
      >
        <Button size="sm" onClick={() => void session.sample(row)}>
          {t('Sample Process')}
        </Button>
        <Button size="sm" destructive onClick={() => session.askEnd([row.pid], row.pid)}>
          {t('Quit')}
        </Button>
      </Row>
      <Ending session={session} at={row.pid} />
    </>
  );
}

/** All that is known of one process, as long as it lives and what was last known after that. */
export function ProcessInspector({
  window,
  session,
  pid,
  page,
  title,
}: {
  readonly window: ProgramWindow;
  readonly session: MonitorSession;
  readonly pid: number;
  readonly page: InspectorPage;
  readonly title: string;
}): React.ReactElement {
  const t = useTranslation();
  const name = useProcessName();
  React.useEffect(session.watch, [session]);
  const derived = React.useSyncExternalStore(
    session.now.subscribe,
    session.now.state,
    session.now.state,
  );
  const named = useNamed();
  const known = derived?.rows.find((one) => one.pid === pid);
  const row = known && named(known);
  return (
    <PartFrame window={window} title={row ? `${name(row)} (${pid})` : title}>
      {row ? (
        <Known session={session} row={row} first={page} />
      ) : (
        <Text size={12.5} tone="secondary" style={{ layout: { padding: insets(12, 18) } }}>
          {t(derived ? 'This process has ended.' : 'Reading the system…')}
        </Text>
      )}
    </PartFrame>
  );
}
