/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useEffect, useRef, useState } from 'react';
import { colorToken, insets, pct, px } from '@kgx/ir';
import {
  Box,
  KgxIcon,
  RemoteButton,
  RemotePanel,
  RemoteScope,
  RemoteSection,
  RemoteStepper,
  RemoteText,
  RemoteTile,
  type RemoteFocus,
} from '@kgx/ui';
import { LIMITS, MINUTE, describe, nextOrder, phaseOf, type Timers } from './timers.js';
import { useTimers } from './use-timers.js';

/** For a remote: arrows move, Select starts and pauses, a held Select opens the rest. */
export function TvTimers({ source }: { readonly source: Timers }) {
  const { timers, now } = useTimers(source);
  const [opened, open] = useState<string>();
  const shown = timers.find(({ id }) => id === opened);
  const focus = useRef<RemoteFocus>(null);
  // A remote is of no use until something has the focus.
  useEffect(() => void focus.current?.restore(), []);
  return (
    <Box style={{ layout: { width: pct(100), height: pct(100), padding: insets(27, 48) } }}>
      <RemoteScope scopeRef={focus}>
        <RemoteSection title="Timers">
          {timers.map((timer, index) => (
            <RemoteTile
              key={timer.id}
              id={`timer-${timer.id}`}
              title={timer.name}
              detail={describe(timer, now)}
              icon={(size, lit) => (
                <KgxIcon
                  name="clock"
                  size={size}
                  color={colorToken(lit ? 'accentForeground' : 'textPrimary')}
                />
              )}
              active={phaseOf(timer, now) === 'running'}
              preferred={index === 0}
              onPress={() => source.act(nextOrder(timer, now))}
              onHold={() => open(timer.id)}
            />
          ))}
        </RemoteSection>
        <Box style={{ layout: { padding: insets(18, 0, 0, 0) } }}>
          <RemoteText size={13}>Hold Select to change a timer.</RemoteText>
        </Box>
      </RemoteScope>
      {shown && (
        <RemotePanel
          title={shown.name}
          detail={describe(shown, now)}
          onClose={() => open(undefined)}
        >
          <Box style={{ layout: { display: 'flex', direction: 'column', gap: px(14) } }}>
            <RemoteStepper
              id="timer-length"
              label="Length"
              value={shown.length / MINUTE}
              min={LIMITS.min / MINUTE}
              max={LIMITS.max / MINUTE}
              format={(minutes) => `${minutes} min`}
              lessLabel="A minute less"
              moreLabel="A minute more"
              onChange={(minutes) =>
                source.act({ id: shown.id, want: 'length', length: minutes * MINUTE })
              }
            />
            <RemoteButton
              id="timer-reset"
              label="Start over"
              wide
              onPress={() => {
                source.act({ id: shown.id, want: 'reset' });
                open(undefined);
              }}
            />
          </Box>
        </RemotePanel>
      )}
    </Box>
  );
}
