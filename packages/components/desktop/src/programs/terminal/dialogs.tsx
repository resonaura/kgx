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
import { useTranslation, useLocalize, localizeItems } from '../../locale/i18n.js';
import { formatSystemNumber, useSystemTimeLocale } from '../../locale/system.js';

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
  const localize = useLocalize();
  const system = useSystemTimeLocale();
  const t = useTranslation();
  const wishes = useTerminalWishes(session);
  const command = useKeyStyle() === 'command';
  const change = (next: Partial<TerminalWishes>): void => session.change(next);
  return (
    <AlertDialog
      open
      title={t('Terminal Settings')}
      style={{ layout: { maxWidth: px(440) } }}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      actions={<Button onPress={onClose}>{t('Done')}</Button>}
    >
      <ScrollView style={{ layout: { maxHeight: px(360) } }}>
        <Stack gapPx={12}>
          <Section header={t('Look')}>
            <Picker<Colours>
              label={t('Colours')}
              selection={wishes.colours}
              options={localizeItems(COLOURS, localize)}
              onSelectionChange={(colours) => change({ colours })}
            />
            <Picker<Ground>
              label={t('Background')}
              selection={wishes.ground}
              options={localizeItems(GROUND_NAMES, localize)}
              onSelectionChange={(ground) => change({ ground })}
            />
            {wishes.ground !== 'solid' && (
              <Slider
                label={t('Density')}
                minLabel={t('Clear')}
                maxLabel={t('Dense')}
                min={0}
                max={1}
                step={0.01}
                value={wishes.cover}
                onChange={(cover) => change({ cover })}
              />
            )}
            <ValueStepper
              label={t('Size of the letters')}
              value={wishes.size}
              min={8}
              max={32}
              onChange={(size) => change({ size })}
            />
            <Picker<TerminalWishes['caret']>
              label={t('Caret')}
              selection={wishes.caret}
              options={localizeItems(CARETS, localize)}
              onSelectionChange={(caret) => change({ caret })}
            />
            <Toggle
              label={t('Bright colours for bold letters')}
              isOn={wishes.boldBright}
              onIsOnChange={(boldBright) => change({ boldBright })}
            />
          </Section>
          <Section header={t('Keyboard')}>
            <Toggle
              label={t('Alt is the Meta key')}
              isOn={wishes.altIsMeta ?? !command}
              onIsOnChange={(altIsMeta) => change({ altIsMeta })}
            />
          </Section>
          <Section header={t('Tabs')} footer={t('The number of lines counts for new tabs.')}>
            <Picker<string>
              label={t('Lines to go back')}
              selection={String(wishes.history)}
              options={HISTORIES.map((count) => ({
                value: String(count),
                label: formatSystemNumber(system, count),
              }))}
              onSelectionChange={(history) => change({ history: Number(history) })}
            />
            <Toggle
              label={t('Close a tab when its shell ends')}
              isOn={wishes.closeAtEnd}
              onIsOnChange={(closeAtEnd) => change({ closeAtEnd })}
            />
            <Toggle
              label={t('Ask before something that runs is ended')}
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
  const t = useTranslation();
  return (
    <AlertDialog
      open
      title={t(what === 'tab' ? 'Close this tab?' : 'Close this window?')}
      onOpenChange={(open) => {
        if (!open) onDone(false);
      }}
      actions={
        <>
          <Button variant="secondary" onPress={() => onDone(false)}>
            {t('Cancel')}
          </Button>
          <Button onPress={() => onDone(true)}>{t('Close')}</Button>
        </>
      }
    >
      <Text size={13}>
        {t('It ends what still runs in it: {names}.', { names: names.join(', ') })}
      </Text>
    </AlertDialog>
  );
}
