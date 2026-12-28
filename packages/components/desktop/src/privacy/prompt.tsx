/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, rgba, SolidMaterial, type ColorValue } from '@kgx/ir';
import { AppIcon } from '@kgx/shell';
import { Box, Button, Glass, KgxIcon, Row, Stack, Text } from '@kgx/ui';
import { useApps, usePort, useShell } from '../view/context.js';
import type { PermissionPromptRequest } from './ports.js';
import { categoryOfService, isElevatedService, permissionPromptCopy } from './types.js';
import { useTranslation } from '../locale/i18n.js';

const SCRIM: ColorValue = rgba(0, 0, 0, 0.34);

/**
 * 64×64 app icon with a crisp macOS category badge overlay in the bottom-right corner.
 */
function PermissionIconBadge({
  client,
  appName,
  iconName,
  tint,
}: {
  readonly client: string;
  readonly appName: string;
  readonly iconName: string;
  readonly tint: ReturnType<typeof colorToken>;
}): React.ReactElement {
  const apps = useApps();
  const app = apps.of(client);
  return (
    <Box
      style={{
        layout: {
          position: 'relative',
          width: px(64),
          height: px(64),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        },
      }}
    >
      {app.icon ? (
        <AppIcon icon={app.icon} size={60} name={appName} />
      ) : (
        <Box
          style={{
            layout: {
              width: px(58),
              height: px(58),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            },
            corners: corners(14, 'superellipse'),
            material: new SolidMaterial(colorToken('surfaceElevated')),
            border: { width: 1, style: 'solid', color: colorToken('border') },
          }}
        >
          <KgxIcon name="app-window" size={28} color={colorToken('textSecondary')} />
        </Box>
      )}
      <Box
        dataKind="tcc-category-badge"
        style={{
          layout: {
            position: 'absolute',
            inset: { right: px(-2), bottom: px(-2) },
            width: px(24),
            height: px(24),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          },
          corners: corners(12, 'round'),
          material: new SolidMaterial(tint),
          border: { width: 2, style: 'solid', color: colorToken('surface') },
        }}
      >
        <KgxIcon name={iconName} size={13} color={colorToken('accentForeground')} />
      </Box>
    </Box>
  );
}

/**
 * Centered, non-spoofable macOS-exact frosted-glass permission sheet rendered in the shell overlay
 * layer (`zIndex: 8200`) whenever a capability is triggered with `auth_value === 'unknown'`.
 */
export const PermissionPromptOverlay = React.memo(
  function PermissionPromptOverlay(): React.ReactElement | null {
    const shell = useShell();
    const privacyPort = shell.ports.privacy;
    if (!privacyPort) return null;
    return <ActivePermissionPrompt />;
  },
);

function ActivePermissionPrompt(): React.ReactElement | null {
  const t = useTranslation();
  const shell = useShell();
  const privacy = shell.ports.privacy;
  const state = usePort(privacy!);
  const prompt: PermissionPromptRequest | null = state.pendingPrompt;

  if (!prompt || !privacy) return null;

  const category = categoryOfService(prompt.service);
  const elevated = isElevatedService(prompt.service);
  const copy = permissionPromptCopy(prompt.service, prompt.appName, {
    translate: t,
    ...(prompt.usageDescription ? { usageDescription: prompt.usageDescription } : {}),
    ...(prompt.targetAppName ? { targetAppName: prompt.targetAppName } : {}),
  });

  const deny = (): void => {
    privacy.respond(prompt.id, { authValue: 'denied' });
  };

  const allow = (): void => {
    privacy.respond(prompt.id, { authValue: 'allowed' });
  };

  const openSettings = (): void => {
    // Elevated capabilities (Screen Recording, Accessibility, Input Monitoring) stay denied
    // until explicitly enabled by the user inside Settings -> Privacy & Security.
    privacy.respond(prompt.id, { authValue: 'denied', openSettings: true });
    privacy.openCategoryInSettings?.(category.id, prompt.client);
    shell.open('settings');
  };

  return (
    <Box
      role="alertdialog"
      ariaLabel={copy.title}
      dataKind="tcc-permission-scrim"
      style={{
        layout: {
          position: 'absolute',
          inset: insets(0),
          zIndex: 8200,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        },
        material: new SolidMaterial(SCRIM),
        pointerEvents: 'auto',
      }}
    >
      <Glass
        variant="regular"
        radiusPx={18}
        dataKind="tcc-permission-dialog"
        style={{
          layout: {
            width: px(312),
            padding: insets(22, 20, 18, 20),
            display: 'flex',
            direction: 'column',
            alignItems: 'center',
            gap: px(12),
          },
          corners: corners(18, 'superellipse'),
          shadows: [
            {
              offsetX: 0,
              offsetY: 24,
              blurRadius: 56,
              spreadRadius: 0,
              color: rgba(0, 0, 0, 0.42),
            },
          ],
        }}
      >
        <PermissionIconBadge
          client={prompt.client}
          appName={prompt.appName}
          iconName={category.icon}
          tint={colorToken(category.tint)}
        />
        <Stack gapPx={6} align="center" style={{ layout: { width: px(272) } }}>
          <Text
            size={14}
            weight={700}
            style={{ typography: { align: 'center', lineHeight: 1.32 } }}
          >
            {copy.title}
          </Text>
          <Text
            size={12}
            tone="secondary"
            style={{ typography: { align: 'center', lineHeight: 1.4 } }}
          >
            {copy.body}
          </Text>
        </Stack>
        <Stack gapPx={8} style={{ layout: { width: px(272), margin: insets(4, 0, 0, 0) } }}>
          {elevated ? (
            <>
              <Button variant="primary" size="md" onClick={openSettings}>
                {t('Open System Settings')}
              </Button>
              <Button variant="secondary" size="md" onClick={deny}>
                {t('Deny')}
              </Button>
            </>
          ) : (
            <Row gapPx={8} justify="center" style={{ layout: { width: px(272) } }}>
              <Box style={{ layout: { flexGrow: 1 } }}>
                <Button variant="secondary" size="md" onClick={deny}>
                  {t('Don’t Allow')}
                </Button>
              </Box>
              <Box style={{ layout: { flexGrow: 1 } }}>
                <Button variant="primary" size="md" onClick={allow}>
                  {t('Allow')}
                </Button>
              </Box>
            </Row>
          )}
        </Stack>
      </Glass>
    </Box>
  );
}

export interface QuitAndReopenSheetProps {
  readonly appName: string;
  readonly onQuitAndReopen: () => void;
  readonly onLater: () => void;
}

/**
 * macOS "Quit & Reopen" / "Later" modal displayed when enabling a restart-bound permission
 * (Screen Recording, Accessibility, Input Monitoring, Full Disk Access) for a running app.
 */
export function QuitAndReopenSheet({
  appName,
  onQuitAndReopen,
  onLater,
}: QuitAndReopenSheetProps): React.ReactElement {
  const t = useTranslation();
  return (
    <Box
      role="alertdialog"
      ariaLabel={t('Quit and reopen {app}', { app: appName })}
      dataKind="tcc-quit-reopen-scrim"
      style={{
        layout: {
          position: 'fixed',
          inset: insets(0),
          zIndex: 8250,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        },
        material: new SolidMaterial(SCRIM),
        pointerEvents: 'auto',
      }}
    >
      <Glass
        variant="regular"
        radiusPx={18}
        style={{
          layout: {
            width: px(320),
            padding: insets(20),
            display: 'flex',
            direction: 'column',
            alignItems: 'center',
            gap: px(12),
          },
          corners: corners(18, 'superellipse'),
          shadows: [
            { offsetX: 0, offsetY: 22, blurRadius: 50, spreadRadius: 0, color: rgba(0, 0, 0, 0.4) },
          ],
        }}
      >
        <KgxIcon name="shield-check" size={32} color={colorToken('accent')} />
        <Stack gapPx={6} align="center">
          <Text size={14} weight={700} style={{ typography: { align: 'center' } }}>
            {t('“{app}” will not be able to apply the new permission until it is quit.', {
              app: appName,
            })}
          </Text>
          <Text
            size={12}
            tone="secondary"
            style={{ typography: { align: 'center', lineHeight: 1.4 } }}
          >
            {t(
              'You can choose to quit and reopen the application now, or do it on your own later.',
            )}
          </Text>
        </Stack>
        <Row gapPx={8} style={{ layout: { width: px(280), margin: insets(4, 0, 0, 0) } }}>
          <Box style={{ layout: { flexGrow: 1 } }}>
            <Button variant="secondary" size="md" onClick={onLater}>
              {t('Later')}
            </Button>
          </Box>
          <Box style={{ layout: { flexGrow: 1 } }}>
            <Button variant="primary" size="md" onClick={onQuitAndReopen}>
              {t('Quit & Reopen')}
            </Button>
          </Box>
        </Row>
      </Glass>
    </Box>
  );
}
