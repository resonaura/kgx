/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import {
  AlertDialog,
  Button,
  Picker,
  ScrollView,
  Section,
  Stack,
  Text,
  TextInput,
  Toggle,
  useKeyStyle,
  type FileSidebarSection,
} from '@kgx/ui';
import type { VolumesPort } from '../../core/ports.js';
import type { FilesSession, FilesWishes } from './session.js';

const field: UiStyleSpec = {
  layout: { width: px(280), height: px(30), padding: insets(0, 9) },
  corners: corners(7),
  material: new SolidMaterial(colorToken('controlFill')),
  border: { width: 1, style: 'solid', color: colorToken('border') },
  typography: { size: 13 },
};

/** Asks for the address of a server, and for a name and a password where the server wants them. */
export function ConnectDialog({
  volumes,
  onDone,
}: {
  readonly volumes: VolumesPort;
  /** Where the files are, or null when the person gave up. */
  readonly onDone: (path: string | null) => void;
}): React.ReactElement {
  const [address, setAddress] = React.useState('smb://');
  const [user, setUser] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [failure, fail] = React.useState<string>();
  const [busy, setBusy] = React.useState(false);
  const connect = (): void => {
    if (busy) return;
    setBusy(true);
    fail(undefined);
    volumes
      .connect(address.trim(), user === '' ? undefined : { user, password })
      .then(onDone, (error: unknown) => {
        setBusy(false);
        fail(error instanceof Error ? error.message : String(error));
      });
  };
  return (
    <AlertDialog
      open
      title="Connect to Server"
      description="Leave the name empty to come as a guest."
      onOpenChange={(open) => {
        if (!open) onDone(null);
      }}
      actions={
        <>
          <Button variant="secondary" onPress={() => onDone(null)}>
            Cancel
          </Button>
          <Button onPress={connect} isDisabled={busy}>
            {busy ? 'Connecting…' : 'Connect'}
          </Button>
        </>
      }
    >
      <Stack gapPx={8}>
        <TextInput
          ariaLabel="Address"
          autoFocus
          value={address}
          onChange={setAddress}
          onSubmit={connect}
          style={field}
        />
        <TextInput
          ariaLabel="Name"
          placeholder="Name"
          value={user}
          onChange={setUser}
          onSubmit={connect}
          style={field}
        />
        <TextInput
          ariaLabel="Password"
          placeholder="Password"
          inputType="password"
          value={password}
          onChange={setPassword}
          onSubmit={connect}
          style={field}
        />
        {failure !== undefined && (
          <Text size={12} role="alert">
            {failure}
          </Text>
        )}
      </Stack>
    </AlertDialog>
  );
}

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
  const wishes = useFilesWishes(session);
  const command = useKeyStyle() === 'command';
  const change = (next: Partial<FilesWishes>): void => session.change(next);
  const all = places.flatMap(({ items }) => items);
  return (
    <AlertDialog
      open
      title="Files Settings"
      style={{ layout: { maxWidth: px(440) } }}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      actions={<Button onPress={onClose}>Done</Button>}
    >
      <ScrollView style={{ layout: { maxHeight: px(360) } }}>
        <Stack gapPx={12}>
          <Section header="General">
            <Picker<string>
              label="New windows show"
              selection={wishes.first ?? first}
              options={all.map(({ id, label }) => ({ value: id, label }))}
              onSelectionChange={(id) => change({ first: id })}
            />
            <Picker<'open' | 'rename'>
              label="The Return key"
              selection={wishes.returnKey ?? (command ? 'rename' : 'open')}
              options={[
                { value: 'open', label: 'Opens' },
                { value: 'rename', label: 'Renames' },
              ]}
              onSelectionChange={(returnKey) => change({ returnKey })}
            />
          </Section>
          <Section header="Names">
            <Toggle
              label="Show hidden files"
              isOn={wishes.hidden}
              onIsOnChange={(hidden) => change({ hidden })}
            />
            <Toggle
              label="Show the endings of names"
              isOn={wishes.endings}
              onIsOnChange={(endings) => change({ endings })}
            />
            <Toggle
              label="Keep folders on top"
              isOn={wishes.foldersFirst}
              onIsOnChange={(foldersFirst) => change({ foldersFirst })}
            />
          </Section>
          <Section header="Window">
            <Toggle
              label="Show the path bar"
              isOn={wishes.pathBar}
              onIsOnChange={(pathBar) => change({ pathBar })}
            />
            <Toggle
              label="Ask before the Trash is emptied"
              isOn={wishes.confirmEmpty}
              onIsOnChange={(confirmEmpty) => change({ confirmEmpty })}
            />
          </Section>
          <Section header="Show in the sidebar">
            {all.map(({ id, label }) => (
              <Toggle
                key={id}
                label={label}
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
            <Toggle label="Tags" isOn={wishes.tags} onIsOnChange={(tags) => change({ tags })} />
          </Section>
        </Stack>
      </ScrollView>
    </AlertDialog>
  );
}
