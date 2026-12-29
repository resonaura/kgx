/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import {
  AlertDialog,
  Button,
  Picker,
  ScrollView,
  Section,
  Stack,
  Toggle,
  useKeyStyle,
  type FileSidebarSection,
} from '@kgx/ui';
import type { FilesSession, FilesWishes } from './session.js';
import { useTranslation, useLocalize } from '../../locale/i18n.js';

export const useFilesWishes = ({ wishes }: FilesSession): FilesWishes =>
  React.useSyncExternalStore(wishes.subscribe, wishes.state, wishes.state);

/** The settings of the file manager. */
export function FilesSettings({
  session,
  places,
  first,
  onClose,
}: {
  readonly session: FilesSession;
  readonly places: readonly FileSidebarSection[];
  readonly first: string;
  readonly onClose: () => void;
}): React.ReactElement {
  const localize = useLocalize();
  const t = useTranslation();
  const wishes = useFilesWishes(session);
  const command = useKeyStyle() === 'command';
  const change = (next: Partial<FilesWishes>): void => session.change(next);
  const all = places.flatMap(({ items }) => items);
  return (
    <AlertDialog
      open
      title={t('Files Settings')}
      style={{ layout: { maxWidth: px(440) } }}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      actions={<Button onPress={onClose}>{t('Done')}</Button>}
    >
      <ScrollView style={{ layout: { maxHeight: px(360) } }}>
        <Stack gapPx={12}>
          <Section header={t('General')}>
            <Picker<string>
              label={t('New windows show')}
              selection={wishes.first ?? first}
              options={all.map(({ id, label }) => ({ value: id, label }))}
              onSelectionChange={(id) => change({ first: id })}
            />
            <Picker<'open' | 'rename'>
              label={t('The Return key')}
              selection={wishes.returnKey ?? (command ? 'rename' : 'open')}
              options={[
                { value: 'open', label: t('Opens') },
                { value: 'rename', label: t('Renames') },
              ]}
              onSelectionChange={(returnKey) => change({ returnKey })}
            />
          </Section>
          <Section header={t('Names')}>
            <Toggle
              label={t('Show hidden files')}
              isOn={wishes.hidden}
              onIsOnChange={(hidden) => change({ hidden })}
            />
            <Toggle
              label={t('Show the endings of names')}
              isOn={wishes.endings}
              onIsOnChange={(endings) => change({ endings })}
            />
            <Toggle
              label={t('Keep folders on top')}
              isOn={wishes.foldersFirst}
              onIsOnChange={(foldersFirst) => change({ foldersFirst })}
            />
          </Section>
          <Section header={t('Window')}>
            <Toggle
              label={t('Show the path bar')}
              isOn={wishes.pathBar}
              onIsOnChange={(pathBar) => change({ pathBar })}
            />
            <Toggle
              label={t('Ask before the Trash is emptied')}
              isOn={wishes.confirmEmpty}
              onIsOnChange={(confirmEmpty) => change({ confirmEmpty })}
            />
          </Section>
          <Section header={t('Show in the sidebar')}>
            {all.map(({ id, label }) => (
              <Toggle
                key={id}
                label={localize(label)}
                isOn={!wishes.without.includes(id)}
                onIsOnChange={(on) =>
                  change({
                    without: on
                      ? wishes.without.filter((one) => one !== id)
                      : [...wishes.without, id],
                  })
                }
              />
            ))}
            <Toggle
              label={t('Tags')}
              isOn={wishes.tags}
              onIsOnChange={(tags) => change({ tags })}
            />
          </Section>
        </Stack>
      </ScrollView>
    </AlertDialog>
  );
}
