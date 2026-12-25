/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import {
  AlertDialog,
  Button,
  Picker,
  ScrollView,
  Section,
  Slider,
  Stack,
  Text,
  Toggle,
  useKeyStyle,
  ValueStepper,
} from '@kgx/ui';
import { COLOURS, type Colours } from './colours.js';
import { HISTORIES, type Ground, type TerminalSession, type TerminalWishes } from './session.js';

export const useTerminalWishes = ({ wishes }: TerminalSession): TerminalWishes =>
  React.useSyncExternalStore(wishes.subscribe, wishes.state, wishes.state);

const GROUND_NAMES = [
  { value: 'vibrancy', label: 'Vibrancy' },
  { value: 'glass', label: 'Glass' },
  { value: 'solid', label: 'Solid' },
] as const;
const CARETS = [
  { value: 'block', label: 'Block' },
  { value: 'bar', label: 'Bar' },
  { value: 'underline', label: 'Underline' },
] as const;

export function TerminalSettings({
  session,
  onClose,
}: {
  readonly session: TerminalSession;
  readonly onClose: () => void;
}): React.ReactElement {
  const wishes = useTerminalWishes(session);
  const command = useKeyStyle() === 'command';
  const change = (next: Partial<TerminalWishes>): void => session.change(next);
  return (
    <AlertDialog
      open
      title="Terminal Settings"
      style={{ layout: { maxWidth: px(440) } }}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      actions={<Button onPress={onClose}>Done</Button>}
    >
      <ScrollView style={{ layout: { maxHeight: px(360) } }}>
        <Stack gapPx={12}>
          <Section header="Look">
            <Picker<Colours>
              label="Colours"
              selection={wishes.colours}
              options={COLOURS}
              onSelectionChange={(colours) => change({ colours })}
            />
            <Picker<Ground>
              label="Background"
              selection={wishes.ground}
              options={GROUND_NAMES}
              onSelectionChange={(ground) => change({ ground })}
            />
            {wishes.ground !== 'solid' && (
              <Slider
                label="Density"
                minLabel="Clear"
                maxLabel="Dense"
                min={0}
                max={1}
                step={0.01}
                value={wishes.cover}
                onChange={(cover) => change({ cover })}
              />
            )}
            <ValueStepper
              label="Size of the letters"
              value={wishes.size}
              min={8}
              max={32}
              onChange={(size) => change({ size })}
            />
            <Picker<TerminalWishes['caret']>
              label="Caret"
              selection={wishes.caret}
              options={CARETS}
              onSelectionChange={(caret) => change({ caret })}
            />
            <Toggle
              label="Bright colours for bold letters"
              isOn={wishes.boldBright}
              onIsOnChange={(boldBright) => change({ boldBright })}
            />
          </Section>
          <Section header="Keyboard">
            <Toggle
              label="Alt is the Meta key"
              isOn={wishes.altIsMeta ?? !command}
              onIsOnChange={(altIsMeta) => change({ altIsMeta })}
            />
          </Section>
          <Section header="Tabs" footer="The number of lines counts for new tabs.">
            <Picker<string>
              label="Lines to go back"
              selection={String(wishes.history)}
              options={HISTORIES.map((count) => ({
                value: String(count),
                label: count.toLocaleString('en'),
              }))}
              onSelectionChange={(history) => change({ history: Number(history) })}
            />
            <Toggle
              label="Close a tab when its shell ends"
              isOn={wishes.closeAtEnd}
              onIsOnChange={(closeAtEnd) => change({ closeAtEnd })}
            />
            <Toggle
              label="Ask before something that runs is ended"
              isOn={wishes.confirm}
              onIsOnChange={(confirm) => change({ confirm })}
            />
          </Section>
        </Stack>
      </ScrollView>
    </AlertDialog>
  );
}

/** Asks whether what runs may end with its tab or its window. */
export function EndDialog({
  names,
  what,
  onDone,
}: {
  readonly names: readonly string[];
  readonly what: 'tab' | 'window';
  readonly onDone: (end: boolean) => void;
}): React.ReactElement {
  return (
    <AlertDialog
      open
      title={`Close this ${what}?`}
      onOpenChange={(open) => {
        if (!open) onDone(false);
      }}
      actions={
        <>
          <Button variant="secondary" onPress={() => onDone(false)}>
            Cancel
          </Button>
          <Button onPress={() => onDone(true)}>Close</Button>
        </>
      }
    >
      <Text size={13}>{`It ends what still runs in it: ${names.join(', ')}.`}</Text>
    </AlertDialog>
  );
}
