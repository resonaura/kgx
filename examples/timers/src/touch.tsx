/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useState } from 'react';
import { insets, pct } from '@kgx/ir';
import {
  AdaptiveRow,
  Button,
  Grid,
  Heading,
  KgxCard,
  KgxDialog,
  KgxProgressBar,
  Row,
  ScrollArea,
  Stack,
  Stepper,
  Text,
} from '@kgx/ui';
import {
  LIMITS,
  MINUTE,
  clock,
  describe,
  leftOf,
  nextOrder,
  phaseOf,
  type Timer,
  type TimerPhase,
  type Timers,
} from './timers.js';
import { useTimers } from './use-timers.js';

const ACTION: Readonly<Record<TimerPhase, string>> = {
  ready: 'Start',
  paused: 'Go on',
  running: 'Pause',
  done: 'Again',
};

function TimerCard({
  timer,
  now,
  onAct,
  onEdit,
}: {
  readonly timer: Timer;
  readonly now: number;
  readonly onAct: () => void;
  readonly onEdit: () => void;
}) {
  const phase = phaseOf(timer, now);
  const left = leftOf(timer, now);
  return (
    <KgxCard title={timer.name} subtitle={describe(timer, now)}>
      <Stack gapPx={12}>
        <Text mono size={34} weight={600}>
          {clock(left)}
        </Text>
        <KgxProgressBar
          value={timer.length - left}
          max={timer.length}
          tone={phase === 'done' ? 'success' : 'accent'}
          ariaLabel={`How much of ${timer.name} is over`}
        />
        <Row gapPx={8} wrap>
          <Button
            id={`act-${timer.id}`}
            variant={phase === 'running' ? 'secondary' : 'primary'}
            onPress={onAct}
          >
            {ACTION[phase]}
          </Button>
          <Button id={`edit-${timer.id}`} variant="ghost" onPress={onEdit}>
            Change
          </Button>
        </Row>
      </Stack>
    </KgxCard>
  );
}

/**
 * For a finger, a mouse and a keyboard. Cards stand in as many columns as their container holds,
 * and the dialog is a sheet where there is no room for a dialog. Neither asks what device this is.
 */
export function TouchTimers({ source }: { readonly source: Timers }) {
  const { timers, now } = useTimers(source);
  const [edited, edit] = useState<string>();
  const shown = timers.find(({ id }) => id === edited);
  return (
    <ScrollArea style={{ layout: { width: pct(100), height: pct(100) } }}>
      <Stack gapPx={18} style={{ layout: { padding: insets(20) } }}>
        <Heading level={1} size={26}>
          Timers
        </Heading>
        <Grid columns={4} minColumnWidthPx={240} gapPx={14}>
          {timers.map((timer) => (
            <TimerCard
              key={timer.id}
              timer={timer}
              now={now}
              onAct={() => source.act(nextOrder(timer, now))}
              onEdit={() => edit(timer.id)}
            />
          ))}
        </Grid>
      </Stack>
      {shown && (
        <KgxDialog
          title={shown.name}
          subtitle={describe(shown, now)}
          size="sm"
          onClose={() => edit(undefined)}
          footer={
            <Button
              id="reset"
              variant="secondary"
              onPress={() => source.act({ id: shown.id, want: 'reset' })}
            >
              Start over
            </Button>
          }
        >
          <AdaptiveRow stackBelow={240}>
            <Text>{`Length: ${shown.length / MINUTE} min`}</Text>
            <Stepper
              id="length"
              aria-label="Length in minutes"
              value={shown.length / MINUTE}
              min={LIMITS.min / MINUTE}
              max={LIMITS.max / MINUTE}
              onChange={(minutes) =>
                source.act({ id: shown.id, want: 'length', length: minutes * MINUTE })
              }
            />
          </AdaptiveRow>
        </KgxDialog>
      )}
    </ScrollArea>
  );
}
