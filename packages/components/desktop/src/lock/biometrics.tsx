/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useTranslation, useLocalize } from '../locale/i18n.js';
import * as React from 'react';
import { FaceSettingsPane } from './face/wizard.js';
import { Button, Input, Modal, Row, Section, Stack, Text } from '@kgx/ui';
import { enroll, platformAvailable, type Passkey } from './webauthn.js';
import type { WebPlatformLockAdapter } from './web.js';

function FingerprintEnrollmentWizard({
  platform,
  keys,
  selected,
  close,
}: {
  platform: WebPlatformLockAdapter;
  keys: readonly Passkey[];
  selected?: Passkey;
  close: () => void;
}) {
  const t = useTranslation();
  const localize = useLocalize();

  const [name, rename] = React.useState(selected?.name ?? t('This device'));
  const [password, enter] = React.useState('');
  const [busy, wait] = React.useState(false);
  const [message, report] = React.useState('');
  const pending = React.useRef<AbortController | null>(null);
  React.useEffect(() => () => pending.current?.abort(), []);
  async function apply(remove = false) {
    const attempt = new AbortController();
    pending.current = attempt;
    wait(true);
    try {
      await platform.authorize(password);
      attempt.signal.throwIfAborted();
      const next = selected
        ? keys.flatMap((k) => (k !== selected ? [k] : remove ? [] : [{ ...k, name }]))
        : [...keys, await enroll(name, keys, attempt.signal)];
      attempt.signal.throwIfAborted();
      await platform.saveKeys(password, next);
      close();
    } catch {
      report('Could not update the passkey. Check your password and try again.');
    } finally {
      wait(false);
      enter('');
    }
  }
  return (
    <Modal
      open
      title={selected ? t('Edit Passkey') : t('Add a Passkey')}
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <Stack gapPx={10}>
        <Input aria-label={t('Passkey name')} value={name} onChange={rename} maxLength={40} />
        <Input
          type="password"
          aria-label={t('Current password')}
          placeholder={t('Current password')}
          value={password}
          onChange={enter}
        />
        <Row>
          {selected && (
            <Button disabled={busy || !password} destructive onClick={() => void apply(true)}>
              {t('Remove')}
            </Button>
          )}
          <Button
            variant="primary"
            loading={busy}
            disabled={!name.trim() || !password}
            onClick={() => void apply()}
          >
            {selected ? t('Save') : t('Continue')}
          </Button>
        </Row>
        {message && <Text>{localize(message)}</Text>}
      </Stack>
    </Modal>
  );
}
export function BiometricsSettings({ platform }: { platform: WebPlatformLockAdapter }) {
  const t = useTranslation();

  const [supported, set] = React.useState(false);
  const [editing, edit] = React.useState<Passkey | null>();
  const keys = React.useSyncExternalStore(
    platform.credentials.subscribe,
    platform.credentials.state,
  );
  React.useEffect(() => {
    void platformAvailable().then(set, () => set(false));
  }, []);
  return (
    <>
      {(supported || keys.length > 0) && (
        <Section
          header={t('Device Passkeys')}
          footer={t(
            'Your device manages fingerprints, face recognition or PIN. Removing a passkey here only disconnects it from this demo.',
          )}
        >
          {keys.map((k) => (
            <Button key={k.id} onClick={() => edit(k)}>
              {k.name}
            </Button>
          ))}
          {supported && <Button onClick={() => edit(null)}>{t('Add a Passkey…')}</Button>}
        </Section>
      )}
      {platform.face && <FaceSettingsPane platform={platform} face={platform.face} />}
      {editing !== undefined && (
        <FingerprintEnrollmentWizard
          platform={platform}
          keys={keys}
          selected={editing ?? undefined}
          close={() => edit(undefined)}
        />
      )}
    </>
  );
}
