/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, pct, px } from '@kgx/ir';
import { Box, Button, Row, ScrollView, Text, Toggle } from '@kgx/ui';
import { useLocalize, useTranslation, type Message } from '../../../locale/i18n.js';
import { formatSystemTime, systemLocale, useSystemTimeLocale } from '../../../locale/system.js';
import type { TimeLocale } from '../../../locale/state.js';
import { Tool } from '../../tools.js';
import type { Glyph } from '../glyphs.js';
import type { Hue, TriggerKind } from '../library/types.js';
import { triggerText } from '../names.js';
import type { ShortcutsSession } from '../session.js';
import { nameIn } from './editor/param.js';
import { Card, Empty, Face, useLibrary } from './parts.js';

/** What an automation can begin with. */
export const KINDS: Readonly<Record<TriggerKind, readonly [Message, Glyph, Hue]>> = {
  time: ['Time of Day', 'clock', 'orange'],
  app: ['App', 'app', 'blue'],
  focus: ['Do Not Disturb', 'focus', 'violet'],
  wifi: ['Wi-Fi', 'wifi', 'cyan'],
  battery: ['Battery Level', 'battery', 'green'],
  device: ['Bluetooth', 'bluetooth', 'blue'],
};
/** A time of the wall in the way of the person, whatever the zone. */
const clockIn =
  (system: TimeLocale) =>
  (minutes: number): string =>
    formatSystemTime({ ...system, timeZone: 'UTC' }, new Date(Date.UTC(2026, 0, 5, 0, minutes)), {
      zone: 'UTC',
    });

export function Automations({
  session,
}: {
  readonly session: ShortcutsSession;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const system = useSystemTimeLocale();
  const { automations, shortcuts } = useLibrary(session);
  const make = (
    <Button
      variant="primary"
      onClick={() => session.set({ dialog: { kind: 'automation', automation: null } })}
    >
      {t('New Automation…')}
    </Button>
  );
  if (automations.length === 0)
    return (
      <Empty
        glyph="clock"
        title={t('No Automations')}
        text={t(
          'An automation runs a shortcut by itself: at a time, when a program opens, when you join a network, or when the battery is low.',
        )}
      >
        <Box style={{ layout: { padding: insets(8, 0) } }}>{make}</Box>
      </Empty>
    );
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
        {automations.map((one) => {
          const [, glyph, hue] = KINDS[one.trigger.kind];
          const name = triggerText(one.trigger, t, systemLocale(system), clockIn(system), (id) =>
            localize(nameIn(session, 'apps', id)),
          );
          const does =
            shortcuts.find(({ id }) => id === one.shortcut)?.name ?? t('Missing Shortcut');
          return (
            <Card key={one.id}>
              <Row align="center" gapPx={12}>
                <Face glyph={glyph} hue={hue} size={34} />
                <Box
                  style={{
                    layout: {
                      display: 'flex',
                      direction: 'column',
                      gap: px(1),
                      flexGrow: 1,
                      width: px(0),
                    },
                  }}
                >
                  <Text size={13.5} weight={600}>
                    {name}
                  </Text>
                  <Text size={12} tone="muted">
                    {t(one.ask ? 'Asks, then runs “{name}”' : 'Runs “{name}”', { name: does })}
                  </Text>
                </Box>
                <Tool
                  label={`${t('Edit')}: ${name}`}
                  icon="pencil"
                  action={() => session.set({ dialog: { kind: 'automation', automation: one.id } })}
                />
                <Tool
                  label={`${t('Delete')}: ${name}`}
                  icon="trash"
                  action={() => session.removeAutomation(one.id)}
                />
                <Toggle
                  aria-label={name}
                  isOn={one.on}
                  onChange={(on) => session.turnAutomation(one.id, on)}
                />
              </Row>
            </Card>
          );
        })}
        <Row>{make}</Row>
      </Box>
    </ScrollView>
  );
}
