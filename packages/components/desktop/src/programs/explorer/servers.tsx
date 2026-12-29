/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import { AlertDialog, Button, Stack, Text, TextInput } from '@kgx/ui';
import { StrangeServerError, type Volume, type VolumesPort } from '../../core/ports.js';
import { useTranslation } from '../../locale/i18n.js';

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
  const t = useTranslation();
  const [address, setAddress] = React.useState('smb://');
  const [user, setUser] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [failure, fail] = React.useState<string>();
  const [busy, setBusy] = React.useState(false);
  // What a server that nobody knows here says of itself.
  const [strange, setStrange] = React.useState<string>();
  const connect = (trusted?: boolean): void => {
    if (busy) return;
    setBusy(true);
    fail(undefined);
    volumes
      .connect(address.trim(), user === '' ? undefined : { user, password }, trusted)
      .then(onDone, (error: unknown) => {
        setBusy(false);
        if (error instanceof StrangeServerError) return setStrange(error.message);
        fail(error instanceof Error ? error.message : String(error));
      });
  };
  if (strange !== undefined)
    return (
      <AlertDialog
        open
        title={t('Do you trust this server?')}
        description={strange}
        onOpenChange={(open) => {
          if (!open) setStrange(undefined);
        }}
        actions={
          <>
            <Button variant="secondary" onPress={() => setStrange(undefined)}>
              {t('Cancel')}
            </Button>
            <Button
              onPress={() => {
                setStrange(undefined);
                connect(true);
              }}
            >
              {t('Connect Anyway')}
            </Button>
          </>
        }
      />
    );
  return (
    <AlertDialog
      open
      title={t('Connect to Server')}
      description={t('Leave the name empty to come as a guest.')}
      onOpenChange={(open) => {
        if (!open) onDone(null);
      }}
      actions={
        <>
          <Button variant="secondary" onPress={() => onDone(null)}>
            {t('Cancel')}
          </Button>
          <Button onPress={() => connect()} isDisabled={busy}>
            {busy ? t('Connecting…') : t('Connect')}
          </Button>
        </>
      }
    >
      <Stack gapPx={8}>
        <TextInput
          ariaLabel={t('Address')}
          autoFocus
          value={address}
          onChange={setAddress}
          onSubmit={() => connect()}
          style={field}
        />
        <TextInput
          ariaLabel={t('Name')}
          placeholder={t('Name')}
          value={user}
          onChange={setUser}
          onSubmit={() => connect()}
          style={field}
        />
        <TextInput
          ariaLabel={t('Password')}
          placeholder={t('Password')}
          inputType="password"
          value={password}
          onChange={setPassword}
          onSubmit={() => connect()}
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

/** Asks for the password of a disk that is locked. */
export function UnlockDialog({
  volume,
  volumes,
  onDone,
}: {
  readonly volume: Volume;
  readonly volumes: VolumesPort;
  /** Where the files are, or null when the person gave up. */
  readonly onDone: (path: string | null) => void;
}): React.ReactElement {
  const t = useTranslation();
  const [password, setPassword] = React.useState('');
  const [failure, fail] = React.useState<string>();
  const [busy, setBusy] = React.useState(false);
  const open = (): void => {
    if (busy || password === '') return;
    setBusy(true);
    fail(undefined);
    volumes.mount(volume.id, password).then(onDone, (error: unknown) => {
      setBusy(false);
      setPassword('');
      fail(error instanceof Error ? error.message : String(error));
    });
  };
  return (
    <AlertDialog
      open
      title={t('Unlock “{name}”', { name: volume.name })}
      description={t('What is on this disk is locked with a password.')}
      onOpenChange={(shown) => {
        if (!shown) onDone(null);
      }}
      actions={
        <>
          <Button variant="secondary" onPress={() => onDone(null)}>
            {t('Cancel')}
          </Button>
          <Button onPress={open} isDisabled={busy || password === ''}>
            {busy ? t('Unlocking…') : t('Unlock')}
          </Button>
        </>
      }
    >
      <Stack gapPx={8}>
        <TextInput
          ariaLabel={t('Password')}
          placeholder={t('Password')}
          inputType="password"
          autoFocus
          value={password}
          onChange={setPassword}
          onSubmit={open}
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
