/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, Button, Input, KgxIcon, Pressable, Row, Stack, Text, Toggle } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import type { LocatorSession } from './session.js';
import type { LocatorDevice, LocatorEntity, LocatorItem } from './types.js';

export type DetailSubPanel = 'none' | 'lost' | 'erase' | 'settings' | 'remove';

export function DetailSectionBox({
  children,
}: {
  readonly children: React.ReactNode;
}): React.ReactElement {
  return (
    <Box
      style={{
        layout: { width: pct(100), padding: insets(10, 12) },
        corners: corners(13, 'superellipse', 1.4),
        material: new SolidMaterial(colorToken('surfaceSecondary', 0.68)),
        border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
      }}
    >
      {children}
    </Box>
  );
}

/** Security, Lost Mode, Erase, Notification toggles, Settings & Remove cards for detail popover. */
export function EntitySecurityAndSettings({
  entity,
  session,
  panel,
  setPanel,
}: {
  readonly entity: LocatorEntity;
  readonly session: LocatorSession;
  readonly panel: DetailSubPanel;
  readonly setPanel: (next: DetailSubPanel) => void;
}): React.ReactElement {
  const t = useTranslation();
  const device = entity.kind === 'device' ? (entity as LocatorDevice) : null;
  const item = entity.kind === 'item' ? (entity as LocatorItem) : null;
  const tracked = device ?? item;

  const [lostPhone, setLostPhone] = React.useState('');
  const [lostMsg, setLostMsg] = React.useState(t('locLostDefaultMsg'));
  const [eraseText, setEraseText] = React.useState('');
  const [renameDraft, setRenameDraft] = React.useState(entity.name);
  const [beaconKeyDraft, setBeaconKeyDraft] = React.useState(tracked?.beacon?.publicKeyHex ?? '');

  React.useEffect(() => {
    setEraseText('');
    setRenameDraft(entity.name);
    setBeaconKeyDraft(tracked?.beacon?.publicKeyHex ?? '');
  }, [entity.id, entity.name, tracked?.beacon?.publicKeyHex]);

  return (
    <>
      {tracked && (
        <DetailSectionBox>
          <Stack gapPx={8}>
            <Toggle
              label={t('locNotifyFound')}
              isOn={tracked.notifyFound}
              onIsOnChange={(notifyFound) =>
                device
                  ? session.patchDevice(device.id, { notifyFound })
                  : session.patchItem(tracked.id, { notifyFound })
              }
            />
            <Toggle
              label={t('locNotifyLeftBehind')}
              isOn={tracked.notifyLeftBehind}
              onIsOnChange={(notifyLeftBehind) =>
                device
                  ? session.patchDevice(device.id, { notifyLeftBehind })
                  : session.patchItem(tracked.id, { notifyLeftBehind })
              }
            />
            {(!device || device.canLock) && (
              <Pressable
                ariaLabel={t('locLostMode')}
                onActivate={() => setPanel(panel === 'lost' ? 'none' : 'lost')}
                style={{
                  layout: { width: pct(100), padding: insets(7, 6) },
                  corners: corners(9, 'round'),
                  material: new SolidMaterial(transparentColor),
                  cursor: 'pointer',
                  states: { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
                }}
              >
                <Row justify="between" align="center" style={{ layout: { width: pct(100) } }}>
                  <Row gapPx={8} align="center">
                    <KgxIcon name="lock" size={14} color={colorToken('warning')} />
                    <Text size={12.5} weight={500}>
                      {tracked.lost.active ? t('locLostDisable') : t('locLostMode')}
                    </Text>
                  </Row>
                  <KgxIcon name="chevron-right" size={13} color={colorToken('textSecondary')} />
                </Row>
              </Pressable>
            )}

            {panel === 'lost' && (
              <Stack gapPx={6} style={{ layout: { padding: insets(4, 2) } }}>
                {tracked.lost.active ? (
                  <Button
                    size="sm"
                    onClick={() => {
                      void session.setLostMode(tracked.id, { active: false });
                      setPanel('none');
                    }}
                  >
                    {t('locLostDisable')}
                  </Button>
                ) : (
                  <>
                    <Input
                      aria-label={t('locLostPhone')}
                      placeholder={t('locLostPhone')}
                      value={lostPhone}
                      onChange={setLostPhone}
                    />
                    <Input
                      aria-label={t('locLostMessage')}
                      placeholder={t('locLostMessage')}
                      value={lostMsg}
                      onChange={setLostMsg}
                    />
                    <Button
                      size="sm"
                      variant="filled"
                      onClick={() => {
                        void session.setLostMode(tracked.id, {
                          active: true,
                          phone: lostPhone,
                          message: lostMsg,
                          lockedAt: Date.now(),
                        });
                        setPanel('none');
                      }}
                    >
                      {t('locActivateLost')}
                    </Button>
                  </>
                )}
              </Stack>
            )}

            {device?.canErase && !device.erased && (
              <>
                <Pressable
                  ariaLabel={t('locEraseDevice')}
                  onActivate={() => setPanel(panel === 'erase' ? 'none' : 'erase')}
                  style={{
                    layout: { width: pct(100), padding: insets(7, 6) },
                    corners: corners(9, 'round'),
                    cursor: 'pointer',
                    states: { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
                  }}
                >
                  <Row justify="between" align="center" style={{ layout: { width: pct(100) } }}>
                    <Row gapPx={8} align="center">
                      <KgxIcon name="shield-alert" size={14} color={colorToken('critical')} />
                      <Text size={12.5} weight={500} tone="critical">
                        {t('locEraseDevice')}
                      </Text>
                    </Row>
                    <KgxIcon name="chevron-right" size={13} color={colorToken('textSecondary')} />
                  </Row>
                </Pressable>
                {panel === 'erase' && (
                  <Stack gapPx={6} style={{ layout: { padding: insets(4, 2) } }}>
                    <Text size={11} tone="secondary">
                      {t('locEraseWarn')}
                    </Text>
                    <Input
                      aria-label="ERASE"
                      placeholder="ERASE"
                      value={eraseText}
                      onChange={setEraseText}
                    />
                    <Button
                      size="sm"
                      disabled={eraseText.trim() !== 'ERASE'}
                      onClick={() => {
                        void session.eraseDevice(device.id, eraseText.trim());
                        setPanel('none');
                      }}
                    >
                      {t('locEraseConfirmBtn')}
                    </Button>
                  </Stack>
                )}
              </>
            )}
          </Stack>
        </DetailSectionBox>
      )}

      <DetailSectionBox>
        <Stack gapPx={6}>
          {tracked && (
            <>
              <Pressable
                ariaLabel={t('locSettings')}
                onActivate={() => setPanel(panel === 'settings' ? 'none' : 'settings')}
                style={{
                  layout: { width: pct(100), padding: insets(6, 4) },
                  corners: corners(8, 'round'),
                  cursor: 'pointer',
                  states: { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
                }}
              >
                <Row justify="between" align="center" style={{ layout: { width: pct(100) } }}>
                  <Row gapPx={8} align="center">
                    <KgxIcon name="settings" size={14} color={colorToken('textSecondary')} />
                    <Text size={12.5} weight={500}>
                      {t('locSettings')}
                    </Text>
                  </Row>
                  <KgxIcon name="chevron-right" size={13} color={colorToken('textSecondary')} />
                </Row>
              </Pressable>
              {panel === 'settings' && (
                <Stack gapPx={6} style={{ layout: { padding: insets(4, 2) } }}>
                  <Input
                    aria-label={t('locRename')}
                    placeholder={t('locRename')}
                    value={renameDraft}
                    onChange={setRenameDraft}
                  />
                  <Toggle
                    label={t('locOfflineBeacon')}
                    isOn={tracked.beacon?.offlineFallback === true}
                    onIsOnChange={(offlineFallback) =>
                      session.updateBeacon(tracked.id, {
                        enabled: offlineFallback,
                        offlineFallback,
                        publicKeyHex: beaconKeyDraft,
                        format: tracked.beacon?.format ?? 'openhaystack',
                      })
                    }
                  />
                  <Input
                    aria-label={t('locBeaconKey')}
                    placeholder={t('locBeaconKey')}
                    value={beaconKeyDraft}
                    onChange={setBeaconKeyDraft}
                  />
                  <Button
                    size="sm"
                    onClick={() => {
                      if (device)
                        session.patchDevice(device.id, { name: renameDraft.trim() || device.name });
                      else if (item)
                        session.patchItem(item.id, { name: renameDraft.trim() || item.name });
                      if (beaconKeyDraft.trim()) {
                        session.updateBeacon(tracked.id, {
                          enabled: true,
                          offlineFallback: tracked.beacon?.offlineFallback ?? true,
                          publicKeyHex: beaconKeyDraft.trim(),
                          format: tracked.beacon?.format ?? 'openhaystack',
                        });
                      }
                      setPanel('none');
                    }}
                  >
                    {t('locSave')}
                  </Button>
                </Stack>
              )}
            </>
          )}

          <Pressable
            ariaLabel={t('locRemove')}
            onActivate={() =>
              panel === 'remove' ? session.removeEntity(entity.id) : setPanel('remove')
            }
            style={{
              layout: { width: pct(100), padding: insets(6, 4) },
              corners: corners(8, 'round'),
              cursor: 'pointer',
              states: { hover: { material: new SolidMaterial(colorToken('critical', 0.14)) } },
            }}
          >
            <Row gapPx={8} align="center">
              <KgxIcon name="trash" size={14} color={colorToken('critical')} />
              <Text size={12.5} weight={600} tone="critical">
                {panel === 'remove' ? t('locRemoveConfirm') : t('locRemove')}
              </Text>
            </Row>
          </Pressable>
        </Stack>
      </DetailSectionBox>
    </>
  );
}
