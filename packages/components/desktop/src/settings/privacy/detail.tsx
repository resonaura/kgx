/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import { Box, Button, KgxIcon, Pressable, Row, Section, Stack, Text, Toggle } from '@kgx/ui';
import type { PrivacyPorts } from './index.js';
import { AddPrivacyAppModal } from './add-modal.js';
import { SensitiveAuthSheet } from '../../privacy/auth-gate.js';
import { QuitAndReopenSheet } from '../../privacy/prompt.js';
import {
  CATEGORY_BY_ID,
  FILES_FOLDER_LABELS,
  FILES_FOLDER_SCOPES,
  folderServiceOf,
  isEntryAllowed,
  requiresRestartService,
  type PrivacyCategoryId,
  type TccClientType,
  type TccEntry,
  type TccService,
} from '../../privacy/types.js';
import { usePort } from '../../view/context.js';
import { useLocalize, useTranslation } from '../../locale/i18n.js';
import { formatSystemDate, useSystemTimeLocale } from '../../locale/system.js';

export interface PrivacyCategoryDetailProps {
  readonly categoryId: PrivacyCategoryId;
  readonly highlightClient?: string;
  readonly ports: PrivacyPorts;
  readonly onBack: () => void;
}

interface PendingAction {
  readonly reason: string;
  readonly run: () => void;
}

function appTitleOf(entry: TccEntry, installed: readonly { id: string; name: string }[]): string {
  if (entry.appName) return entry.appName;
  return installed.find((app) => app.id === entry.client)?.name ?? entry.client;
}

function clientTypeBadge(clientType: TccClientType): 'Flatpak' | 'Executable' | 'App' {
  if (clientType === 'flatpak_id') return 'Flatpak';
  if (clientType === 'executable_path') return 'Executable';
  return 'App';
}

export function PrivacyCategoryDetail({
  categoryId,
  highlightClient,
  ports,
  onBack,
}: PrivacyCategoryDetailProps): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const { privacy } = ports;
  const state = usePort(privacy);
  const appsState = usePort(ports.apps);
  const spec = CATEGORY_BY_ID[categoryId];
  const category = localize(spec.title);
  const system = useSystemTimeLocale();

  const [selectedKey, setSelectedKey] = React.useState<string | null>(null);
  const [expandedApps, setExpandedApps] = React.useState<ReadonlySet<string>>(() => new Set());
  const [authAction, setAuthAction] = React.useState<PendingAction | null>(null);
  const [reopenTarget, setReopenTarget] = React.useState<{
    readonly client: string;
    readonly appName: string;
  } | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [addService, setAddService] = React.useState<TccService>(
    categoryId === 'files-and-folders' ? 'files:desktop' : categoryId,
  );

  const guardSensitive = React.useCallback(
    (reason: string, run: () => void): void => {
      if (!spec.requiresAuth) {
        run();
        return;
      }
      if (privacy.authenticate) {
        void privacy.authenticate(reason).then((ok) => {
          if (ok) run();
        });
        return;
      }
      setAuthAction({ reason, run });
    },
    [privacy, spec.requiresAuth],
  );

  const toggleEntry = React.useCallback(
    (entry: TccEntry, nextAllowed: boolean): void => {
      const appName = appTitleOf(entry, appsState.installed);
      const apply = (): void => {
        privacy.setPermission({
          service: entry.service,
          client: entry.client,
          clientType: entry.clientType,
          authValue: nextAllowed ? 'allowed' : 'denied',
          authReason: 'user_set',
          indirectObject: entry.indirectObject,
          appName,
        });
        if (
          nextAllowed &&
          requiresRestartService(entry.service) &&
          appsState.running.includes(entry.client)
        ) {
          setReopenTarget({ client: entry.client, appName });
        }
      };
      guardSensitive(
        t(
          nextAllowed
            ? 'Authorize to grant {category} access for “{app}”.'
            : 'Authorize to revoke {category} access for “{app}”.',
          { category, app: appName },
        ),
        apply,
      );
    },
    [appsState.installed, appsState.running, guardSensitive, privacy, category, t],
  );

  const removeSelected = React.useCallback((): void => {
    if (!selectedKey) return;
    const [svc, client, indirect = ''] = selectedKey.split('\0');
    if (!svc || !client) return;
    guardSensitive(
      t('Authorize to remove “{app}” from {category}.', { app: client, category }),
      () => {
        privacy.removePermission(svc as TccService, client, indirect);
        setSelectedKey(null);
      },
    );
  }, [guardSensitive, privacy, selectedKey, category, t]);

  const submitAdd = (specInput: {
    readonly client: string;
    readonly clientType: TccClientType;
    readonly target: string;
  }): void => {
    const known = appsState.installed.find((a) => a.id === specInput.client);
    const serviceToSet: TccService =
      categoryId === 'files-and-folders'
        ? addService
        : categoryId === 'screen-recording' && addService === 'system-audio-only'
          ? 'system-audio-only'
          : categoryId;
    const target = categoryId === 'automation' ? specInput.target : '';
    const appName = known?.name ?? specInput.client;
    setAdding(false);
    guardSensitive(t('Authorize to add “{app}” to {category}.', { app: appName, category }), () => {
      privacy.setPermission({
        service: serviceToSet,
        client: specInput.client,
        clientType: specInput.clientType,
        authValue: 'allowed',
        authReason: 'user_set',
        indirectObject: target,
        appName,
      });
    });
  };

  const mainEntries = state.entries.filter((e) => e.service === categoryId);
  const systemAudioEntries =
    categoryId === 'screen-recording'
      ? state.entries.filter((e) => e.service === 'system-audio-only')
      : [];
  const folderEntries =
    categoryId === 'files-and-folders'
      ? state.entries.filter((e) => e.service.startsWith('files:'))
      : [];
  const folderApps = React.useMemo(() => {
    const map = new Map<string, TccEntry[]>();
    for (const entry of folderEntries) {
      const list = map.get(entry.client) ?? [];
      list.push(entry);
      map.set(entry.client, list);
    }
    return [...map.entries()];
  }, [folderEntries]);

  const renderEntryRow = (entry: TccEntry): React.ReactElement => {
    const key = `${entry.service}\0${entry.client}\0${entry.indirectObject}`;
    const selected = selectedKey === key;
    const highlighted = highlightClient === entry.client;
    const name = appTitleOf(entry, appsState.installed);
    const allowed = isEntryAllowed(entry);
    const subtitle =
      entry.indirectObject !== ''
        ? t('Controls “{app}”', {
            app:
              appsState.installed.find((a) => a.id === entry.indirectObject)?.name ??
              entry.indirectObject,
          })
        : entry.expiresAt !== null
          ? t('Expires {date}', { date: formatSystemDate(system, new Date(entry.expiresAt)) })
          : `${localize(clientTypeBadge(entry.clientType))} · ${entry.client}`;
    return (
      <Pressable
        key={key}
        onActivate={() => setSelectedKey(selected ? null : key)}
        style={{
          layout: { padding: insets(4, 6) },
          corners: corners(8),
          ...(selected || highlighted
            ? {
                material: new SolidMaterial(colorToken('controlFill')),
                border: {
                  width: 1,
                  style: 'solid',
                  color: colorToken(highlighted ? 'accent' : 'border'),
                },
              }
            : {}),
        }}
      >
        <Row justify="between" align="center" gapPx={10}>
          <Row align="center" gapPx={10} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
            <Box
              style={{
                layout: {
                  width: px(28),
                  height: px(28),
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                },
                corners: corners(7, 'superellipse'),
                material: new SolidMaterial(colorToken('surfaceElevated')),
                border: { width: 1, style: 'solid', color: colorToken('border') },
              }}
            >
              <KgxIcon name="app-window" size={15} color={colorToken('textSecondary')} />
            </Box>
            <Stack gapPx={1} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
              <Text size={13} weight={500} style={{ typography: { truncate: true } }}>
                {name}
              </Text>
              <Text size={11} tone="secondary" style={{ typography: { truncate: true } }}>
                {subtitle}
              </Text>
            </Stack>
          </Row>
          <Toggle isOn={allowed} onIsOnChange={(on) => toggleEntry(entry, on)} />
        </Row>
      </Pressable>
    );
  };

  return (
    <>
      <Row align="center" gapPx={10} style={{ layout: { margin: insets(0, 0, 4, 0) } }}>
        <Button
          size="sm"
          variant="ghost"
          icon={<KgxIcon name="chevron-left" size={15} />}
          onClick={onBack}
        >
          {t('Privacy & Security')}
        </Button>
      </Row>

      <Section>
        <Row align="center" gapPx={12}>
          <Box
            style={{
              layout: {
                width: px(36),
                height: px(36),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              },
              corners: corners(9, 'superellipse'),
              material: new SolidMaterial(colorToken(spec.tint)),
            }}
          >
            <KgxIcon name={spec.icon} size={19} color={colorToken('accentForeground')} />
          </Box>
          <Stack gapPx={2} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
            <Text size={14} weight={600}>
              {category}
            </Text>
            <Text size={12} tone="secondary">
              {localize(spec.description)}
            </Text>
          </Stack>
        </Row>
      </Section>

      {spec.hasExternalIndicatorToggle && (
        <Section
          header={t('Indicators')}
          footer={t(
            'Privacy indicators are always displayed on your primary display when the camera or microphone is in use.',
          )}
        >
          <Toggle
            label={t('Privacy Indicators on External Displays')}
            description={t(
              'Show the privacy dot on secondary displays while an app is in full screen.',
            )}
            isOn={state.indicatorsOnExternalDisplays}
            onIsOnChange={privacy.setIndicatorsOnExternalDisplays}
          />
        </Section>
      )}

      {categoryId === 'files-and-folders' ? (
        <Section header={t('Applications')}>
          {folderApps.length === 0 ? (
            <Text size={12} tone="secondary">
              {t('No applications have requested access to individual folders.')}
            </Text>
          ) : (
            <Stack gapPx={8}>
              {folderApps.map(([client, entries]) => {
                const expanded = expandedApps.has(client) || highlightClient === client;
                const first = entries[0]!;
                const name = appTitleOf(first, appsState.installed);
                return (
                  <Stack key={client} gapPx={6}>
                    <Pressable
                      onActivate={() =>
                        setExpandedApps((prev) => {
                          const next = new Set(prev);
                          if (next.has(client)) next.delete(client);
                          else next.add(client);
                          return next;
                        })
                      }
                      style={{ layout: { padding: insets(4, 2) } }}
                    >
                      <Row justify="between" align="center">
                        <Row align="center" gapPx={8}>
                          <KgxIcon
                            name={expanded ? 'chevron-down' : 'chevron-right'}
                            size={14}
                            color={colorToken('textSecondary')}
                          />
                          <Text size={13} weight={600}>
                            {name}
                          </Text>
                        </Row>
                        <Text size={11} tone="secondary">
                          {t('{count} of {total} folders', {
                            count: entries.filter((e) => isEntryAllowed(e)).length,
                            total: FILES_FOLDER_SCOPES.length,
                          })}
                        </Text>
                      </Row>
                    </Pressable>
                    {expanded && (
                      <Stack gapPx={4} style={{ layout: { padding: insets(0, 0, 4, 22) } }}>
                        {FILES_FOLDER_SCOPES.map((scope) => {
                          const svc = folderServiceOf(scope);
                          const existing = entries.find((e) => e.service === svc);
                          const allowed = isEntryAllowed(existing);
                          return (
                            <Toggle
                              key={scope}
                              label={localize(FILES_FOLDER_LABELS[scope])}
                              isOn={allowed}
                              onIsOnChange={(on) =>
                                privacy.setPermission({
                                  service: svc,
                                  client,
                                  clientType: first.clientType,
                                  authValue: on ? 'allowed' : 'denied',
                                  authReason: 'user_set',
                                  appName: name,
                                })
                              }
                            />
                          );
                        })}
                      </Stack>
                    )}
                  </Stack>
                );
              })}
            </Stack>
          )}
        </Section>
      ) : (
        <Section
          header={
            categoryId === 'screen-recording'
              ? t('Screen & System Audio Recording')
              : t('Applications')
          }
        >
          {mainEntries.length === 0 ? (
            <Text size={12} tone="secondary">
              {t('No applications have requested access.')}
            </Text>
          ) : (
            <Stack gapPx={4}>{mainEntries.map(renderEntryRow)}</Stack>
          )}
          <Row gapPx={6} style={{ layout: { margin: insets(6, 0, 0, 0) } }}>
            <Button
              size="sm"
              variant="secondary"
              aria-label={t('Add application to {category}', { category })}
              icon={<KgxIcon name="plus" size={14} />}
              onClick={() => {
                setAddService(categoryId);
                setAdding(true);
              }}
            />
            <Button
              size="sm"
              variant="secondary"
              aria-label={t('Remove selected application from {category}', { category })}
              disabled={!selectedKey}
              icon={<KgxIcon name="minus" size={14} />}
              onClick={removeSelected}
            />
          </Row>
        </Section>
      )}

      {categoryId === 'screen-recording' && (
        <Section
          header={t('System Audio Recording Only')}
          footer={t(
            'These applications can capture system audio without recording the contents of your screen.',
          )}
        >
          {systemAudioEntries.length === 0 ? (
            <Text size={12} tone="secondary">
              {t('No applications have requested audio-only recording.')}
            </Text>
          ) : (
            <Stack gapPx={4}>{systemAudioEntries.map(renderEntryRow)}</Stack>
          )}
          <Row gapPx={6} style={{ layout: { margin: insets(6, 0, 0, 0) } }}>
            <Button
              size="sm"
              variant="secondary"
              aria-label={t('Add application to {category}', {
                category: t('System Audio Recording Only'),
              })}
              icon={<KgxIcon name="plus" size={14} />}
              onClick={() => {
                setAddService('system-audio-only');
                setAdding(true);
              }}
            />
          </Row>
        </Section>
      )}

      <AddPrivacyAppModal
        open={adding}
        categoryId={categoryId}
        categoryTitle={category}
        installed={appsState.installed}
        onClose={() => setAdding(false)}
        onSubmit={submitAdd}
      />

      <SensitiveAuthSheet
        open={authAction !== null}
        reason={authAction?.reason ?? ''}
        verify={ports.verify}
        onCancel={() => setAuthAction(null)}
        onAuthenticated={() => {
          const action = authAction;
          setAuthAction(null);
          action?.run();
        }}
      />

      {reopenTarget && (
        <QuitAndReopenSheet
          appName={reopenTarget.appName}
          onLater={() => setReopenTarget(null)}
          onQuitAndReopen={() => {
            const target = reopenTarget.client;
            setReopenTarget(null);
            ports.apps.quit(target);
            ports.apps.launch(target);
          }}
        />
      )}
    </>
  );
}
