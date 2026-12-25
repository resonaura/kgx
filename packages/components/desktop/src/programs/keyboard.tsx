/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { LabeledContent, Picker, Section, Shortcut } from '@kgx/ui';
import type { Keyboard } from '../core/wishes.js';
import type { PageProps } from './settings.js';

const STYLES: readonly { readonly value: Keyboard; readonly label: string }[] = [
  { value: 'auto', label: 'Automatic' },
  { value: 'command', label: 'Command' },
  { value: 'control', label: 'Control' },
];
const SAMPLES = [
  ['Copy', '⌘C'],
  ['New Folder', '⇧⌘N'],
  ['Get Info', '⌘I'],
] as const;

export function KeyboardPage({ state, change }: PageProps): React.ReactElement {
  return (
    <>
      <Section footer="Programs take the Command key and the Control key for the same commands.">
        <Picker
          label="Main key"
          selection={state.wishes.keyboard}
          options={STYLES}
          onSelectionChange={(keyboard) => change({ wishes: { keyboard } })}
        />
      </Section>
      <Section header="In menus">
        {SAMPLES.map(([label, keys]) => (
          <LabeledContent key={label} label={label}>
            <Shortcut keys={keys} />
          </LabeledContent>
        ))}
      </Section>
    </>
  );
}
