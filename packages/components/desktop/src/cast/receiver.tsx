/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Input, Section, Text, Toggle } from '@kgx/ui';
import { useTranslation } from '../locale/i18n.js';
import { Choice } from '../settings/controls.js';
import { NavRow } from '../settings/navigation.js';
import { useCast } from './panels.js';
import type { CastPort } from './session.js';
import type { ReceiverPolicy } from './transport.js';

const POLICIES: readonly ReceiverPolicy[] = ['current_user', 'same_network', 'everyone'];

/**
 * macOS-parity `Settings -> General -> AirDrop & Handoff` AirPlay & Cast Receiver controls.
 * Detects installed external receivers (`uxplay` / `airshow`) on Linux and works interactively
 * in Web/demo mode without vendoring any proprietary binaries.
 */
export function AirPlayReceiverPage({
  cast,
  off,
}: {
  readonly cast?: CastPort;
  /** AirPlay is not wanted at all. This leads to where that is changed. */
  readonly off?: ((id: string) => void) | undefined;
}): React.ReactElement {
  const t = useTranslation();
  const state = useCast(cast);
  const { receiver } = state;
  const update = (patch: Partial<typeof receiver>): void => cast?.setReceiver(patch);

  const policyLabel = (policy: ReceiverPolicy): string =>
    policy === 'current_user'
      ? t('castCurrentUser')
      : policy === 'same_network'
        ? t('castSameNetwork')
        : t('castEveryone');

  if (off)
    return (
      <Section footer={t('AirPlay is turned off for the whole system.')}>
        <NavRow id="Apple Integration" go={off} />
      </Section>
    );
  return (
    <>
      <Section header={t('castReceiver')} footer={t('castReceiverDesc')}>
        <Toggle
          label={t('castReceiver')}
          isOn={receiver.airplayEnabled}
          onIsOnChange={(airplayEnabled) => update({ airplayEnabled })}
        />
        {receiver.airplayEnabled && (
          <>
            <Choice
              label={t('castAllowFor')}
              items={POLICIES}
              value={receiver.allowFor}
              name={policyLabel}
              select={(allowFor) => update({ allowFor })}
            />
            <Toggle
              label={t('castRequirePassword')}
              isOn={receiver.requirePassword}
              onIsOnChange={(requirePassword) => update({ requirePassword })}
            />
            {receiver.requirePassword && (
              <Input
                type="password"
                aria-label={t('castPassword')}
                placeholder={t('castPassword')}
                value={receiver.password}
                onChange={(password) => update({ password })}
              />
            )}
          </>
        )}
        {receiver.activeBackend ? (
          <Text size={11.5} tone="secondary">
            {t('castReceiverService', { name: receiver.activeBackend })}
          </Text>
        ) : state.source === 'linux' && receiver.backends.length === 0 ? (
          <Text size={11.5} tone="secondary">
            {t('castReceiverMissing')}
          </Text>
        ) : null}
      </Section>

      <Section header={t('castGoogleReceiver')} footer={t('castGoogleReceiverDesc')}>
        <Toggle
          label={t('castGoogleReceiver')}
          isOn={receiver.castEnabled}
          onIsOnChange={(castEnabled) => update({ castEnabled })}
        />
      </Section>
    </>
  );
}
