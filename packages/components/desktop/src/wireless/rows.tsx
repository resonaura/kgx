/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { LockIcon, WifiIcon, type WifiNetwork } from '@kgx/shell';
import { Box, Button, Dropdown, KgxIcon, Pressable, Row, Text } from '@kgx/ui';
import { useTranslation } from '../locale/i18n.js';

export interface MenuEntry {
  readonly id: string;
  readonly label: string;
  readonly checked?: boolean;
  readonly danger?: boolean;
  readonly act: () => void;
}

/** What can be done with one network. */
export function MoreMenu({
  name,
  entries,
}: {
  readonly name: string;
  readonly entries: readonly MenuEntry[];
}) {
  const t = useTranslation();
  return (
    <Dropdown>
      <Dropdown.Trigger>
        <Button
          size="sm"
          variant="ghost"
          aria-label={t('moreAbout', { name })}
          icon={<KgxIcon name="more-horizontal" size={15} />}
        />
      </Dropdown.Trigger>
      <Dropdown.Popover>
        <Dropdown.Menu aria-label={name}>
          {entries.map(({ id, label, checked, danger, act }) => (
            <Dropdown.Item
              key={id}
              id={id}
              textValue={label}
              variant={danger ? 'danger' : 'default'}
              onAction={act}
            >
              <Row gapPx={8} align="center">
                {entries.some((entry) => entry.checked !== undefined) && (
                  <Box ariaHidden style={{ layout: { width: px(13), flexShrink: 0 } }}>
                    {checked && <KgxIcon name="check" size={13} />}
                  </Box>
                )}
                <Text size={13}>{label}</Text>
              </Row>
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}

/** How a network is protected and how near it is. */
export function NetworkSigns({ network }: { readonly network: WifiNetwork }) {
  const t = useTranslation();
  return (
    <Row gapPx={10} align="center" style={{ layout: { flexShrink: 0 } }}>
      {network.secure && (
        <Box role="img" ariaLabel={t('Secured')}>
          <LockIcon color={colorToken('textSecondary')} />
        </Box>
      )}
      <Box role="img" ariaLabel={t('signalOf', { percent: Math.round(network.strength) })}>
        {network.hotspot ? (
          <KgxIcon name="link" size={16} />
        ) : (
          <WifiIcon strength={network.strength} size={17} />
        )}
      </Box>
    </Row>
  );
}

/** A network in a list. A press joins it. */
export function NetworkRow({
  network,
  entries,
  onJoin,
}: {
  readonly network: WifiNetwork;
  readonly entries: readonly MenuEntry[];
  readonly onJoin: () => void;
}) {
  return (
    <Row dataKind="wifi-network" gapPx={8} align="center" style={{ layout: { minHeight: px(30) } }}>
      <Pressable
        ariaLabel={network.name}
        ariaPressed={network.connected === true}
        onActivate={onJoin}
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(8),
            flexGrow: 1,
            minWidth: px(0),
            padding: insets(5, 6),
          },
          corners: corners(7, 'superellipse'),
          material: new SolidMaterial(transparentColor),
          states: { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
        }}
      >
        <Box ariaHidden style={{ layout: { width: px(14), flexShrink: 0 } }}>
          {network.connected && <KgxIcon name="check" size={14} strokeWidth={2.4} />}
        </Box>
        <Text size={13} style={{ typography: { truncate: true } }}>
          {network.name}
        </Text>
      </Pressable>
      <NetworkSigns network={network} />
      {entries.length > 0 && <MoreMenu name={network.name} entries={entries} />}
    </Row>
  );
}
