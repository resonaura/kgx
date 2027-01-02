/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useTranslation, useLocalize } from '../locale/i18n.js';
import * as React from 'react';
import { colorToken } from '@kgx/ir';
import { Button, KgxIcon, LabeledContent, Picker, Row, Section, Shortcut, Text } from '@kgx/ui';
import type { AppEntry } from '../core/ports.js';
import { changedKeys } from '../core/keys.js';
import type { FnKeyAction, Keyboard } from '../core/wishes.js';
import { ShortcutManager } from '../shortcuts/manager.js';
import { KeyboardShortcutsModal } from '../shortcuts/settings.js';
import type { PageProps } from './settings.js';

const STYLES: readonly { readonly value: Keyboard; readonly label: string }[] = [
  { value: 'auto', label: 'Automatic' },
  { value: 'command', label: 'Command' },
  { value: 'control', label: 'Control' },
];
const FN_ACTIONS: readonly { readonly value: FnKeyAction; readonly label: string }[] = [
  { value: 'input-source', label: 'Change Input Source' },
  { value: 'emoji', label: 'Show Emoji & Symbols' },
  { value: 'none', label: 'Do Nothing' },
];
const SAMPLES = [
  ['Copy', '⌘C'],
  ['New Folder', '⇧⌘N'],
  ['Get Info', '⌘I'],
] as const;

export interface KeyboardPageProps extends PageProps {
  readonly shortcuts?: ShortcutManager;
  readonly apps?: readonly AppEntry[];
}

export function KeyboardPage({
  state,
  change,
  shortcuts,
  apps = [],
}: KeyboardPageProps): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();

  const [fallback] = React.useState(() => new ShortcutManager());
  const manager = shortcuts ?? fallback;
  React.useEffect(() => {
    manager.setBase(changedKeys(state.wishes));
  }, [manager, state.wishes.keyboard, state.wishes.keys]);
  const snapshot = React.useSyncExternalStore(manager.subscribe, manager.state, manager.state);
  const [shortcutsOpen, setShortcutsOpen] = React.useState(false);
  const conflictCount = snapshot.conflicts.size;

  return (
    <>
      <Section
        footer={t('Programs take the Command key and the Control key for the same commands.')}
      >
        <Picker
          label={t('Main key')}
          selection={state.wishes.keyboard}
          options={STYLES.map((opt) => ({ ...opt, label: localize(opt.label) }))}
          onSelectionChange={(keyboard) => change({ wishes: { keyboard } })}
        />
        <Picker
          label={t('Press Fn (🌐) key to')}
          selection={state.wishes.fnKeyAction}
          options={FN_ACTIONS.map((opt) => ({ ...opt, label: localize(opt.label) }))}
          onSelectionChange={(fnKeyAction) => change({ wishes: { fnKeyAction } })}
        />
      </Section>

      <Section
        header={t('Keyboard Shortcuts')}
        footer={t(
          'Customize global shortcuts for system actions, screenshots, window management, and application menu overrides.',
        )}
      >
        <LabeledContent
          label={t('System & App Shortcuts')}
          description={
            conflictCount > 0
              ? t('keyConflicts', { count: conflictCount })
              : t('keyActive', { count: snapshot.items.filter((i) => i.enabled).length })
          }
        >
          <Row gapPx={8} align="center">
            {conflictCount > 0 && (
              <Row gapPx={4} align="center">
                <KgxIcon name="warning" size={14} color={colorToken('warning')} />
                <Text size={12} style={{ typography: { color: colorToken('warning') } }}>
                  {t('Conflicts')}
                </Text>
              </Row>
            )}
            <Button size="sm" onClick={() => setShortcutsOpen(true)}>
              {t('Keyboard Shortcuts…')}
            </Button>
          </Row>
        </LabeledContent>
      </Section>

      <Section header={t('In menus')}>
        {SAMPLES.map(([label, keys]) => (
          <LabeledContent key={label} label={label}>
            <Shortcut keys={keys} />
          </LabeledContent>
        ))}
      </Section>

      <KeyboardShortcutsModal
        open={shortcutsOpen}
        onOpenChange={setShortcutsOpen}
        manager={manager}
        apps={apps}
      />
    </>
  );
}
