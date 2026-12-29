/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { LabeledContent, Section, Text } from '@kgx/ui';
import type { WifiPort } from '../core/ports.js';
import { useTranslation } from '../locale/i18n.js';
import { usePort } from '../view/context.js';

/** Everything that the computer is on a network by. */
export function NetworkPage({ port }: { readonly port: WifiPort }) {
  const t = useTranslation();
  const { cable, available, enabled, networks } = usePort(port);
  const wireless = networks.find(({ connected }) => connected)?.name;
  return (
    <>
      <Section header={t('interfaces')}>
        <LabeledContent
          label={t('Ethernet')}
          description={cable?.name}
          value={t(cable ? 'connected' : 'cableNone')}
        />
        <LabeledContent
          label={t('wifi')}
          value={!available ? t('unavailable') : enabled ? (wireless ?? t('cableNone')) : t('off')}
        />
      </Section>
      {cable && (
        <Section header={t('Ethernet')}>
          {cable.speed !== undefined && (
            <LabeledContent
              label={t('cableSpeed')}
              value={t('cableMbit', { speed: cable.speed })}
            />
          )}
          {cable.ip && <LabeledContent label={t('wifiIp')} value={cable.ip} />}
          {cable.router && <LabeledContent label={t('wifiRouter')} value={cable.router} />}
          {cable.dns && cable.dns.length > 0 && (
            <LabeledContent label={t('wifiDns')} value={cable.dns.join(', ')} />
          )}
          {cable.address && <LabeledContent label={t('cableAddress')} value={cable.address} />}
          {!cable.ip && (
            <Text size={12} tone="secondary">
              {t('cableNoAddress')}
            </Text>
          )}
        </Section>
      )}
    </>
  );
}
