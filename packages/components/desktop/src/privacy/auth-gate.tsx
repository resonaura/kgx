/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, Button, Glass, KgxIcon, Row, Stack, Text, TextInput } from '@kgx/ui';
import type { LockPlatform } from '../lock/ports.js';
import { useTranslation } from '../locale/i18n.js';

export interface SensitiveAuthSheetProps {
  readonly open: boolean;
  readonly reason: string;
  readonly platform?: LockPlatform;
  readonly onAuthenticated: () => void;
  readonly onCancel: () => void;
}

/**
 * Reusable system password / biometric authentication modal for sensitive TCC modifications
 * (`Full Disk Access`, `Screen Recording`, `Accessibility`, `Input Monitoring`).
 * Reuses `LockPlatform` (`auth.verify` + `biometrics.scan`) when supplied.
 */
export function SensitiveAuthSheet({
  open,
  reason,
  platform,
  onAuthenticated,
  onCancel,
}: SensitiveAuthSheetProps): React.ReactElement | null {
  const t = useTranslation();
  const [password, setPassword] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [hasBiometric, setHasBiometric] = React.useState(false);

  React.useEffect(() => {
    if (!open) {
      setPassword('');
      setError(null);
      setBusy(false);
      return;
    }
    const adapters = platform?.biometrics() ?? [];
    setHasBiometric(adapters.length > 0);
  }, [open, platform]);

  if (!open) return null;

  const submitPassword = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (platform) {
        const user = platform.profile.state();
        const res = await platform.auth.verify(user.id, password, new AbortController().signal);
        if (res.ok) {
          onAuthenticated();
          return;
        }
        setError(t('Incorrect password. Try again.'));
        return;
      }
      if (password.trim().length > 0) {
        onAuthenticated();
      } else {
        setError(t('Enter your password or use Touch ID to authorize.'));
      }
    } catch {
      setError(t('Authentication failed.'));
    } finally {
      setBusy(false);
    }
  };

  const submitBiometric = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const adapter = platform?.biometrics()[0];
      if (adapter) {
        const res = await adapter.scan(new AbortController().signal, () => undefined);
        if (res.ok) {
          onAuthenticated();
          return;
        }
        setError(t('Biometric verification did not match. Enter your password.'));
        return;
      }
      onAuthenticated();
    } catch {
      setError(t('Biometric verification unavailable.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box
      role="dialog"
      ariaLabel={t('System Settings Authentication')}
      dataKind="tcc-auth-sheet"
      style={{
        layout: {
          position: 'fixed',
          inset: insets(0),
          zIndex: 8240,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        },
        material: new SolidMaterial(rgba(0, 0, 0, 0.36)),
        pointerEvents: 'auto',
      }}
    >
      <Glass
        variant="regular"
        radiusPx={18}
        style={{
          layout: {
            width: px(340),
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
              color: rgba(0, 0, 0, 0.44),
            },
          ],
        }}
      >
        <Box
          style={{
            layout: {
              width: px(48),
              height: px(48),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            },
            corners: corners(24, 'round'),
            material: new SolidMaterial(colorToken('controlFill')),
          }}
        >
          <KgxIcon
            name={hasBiometric ? 'fingerprint' : 'lock'}
            size={24}
            color={colorToken('accent')}
          />
        </Box>
        <Stack gapPx={4} align="center" style={{ layout: { width: px(296) } }}>
          <Text size={14} weight={700} style={{ typography: { align: 'center' } }}>
            {t('Settings is trying to modify Privacy & Security.')}
          </Text>
          <Text
            size={12}
            tone="secondary"
            style={{ typography: { align: 'center', lineHeight: 1.4 } }}
          >
            {reason}
          </Text>
        </Stack>
        <Box style={{ layout: { width: px(296) } }}>
          <TextInput
            ariaLabel={t('Password')}
            placeholder={t('Password')}
            inputType="password"
            value={password}
            onChange={setPassword}
            onSubmit={() => void submitPassword()}
            style={{
              layout: { height: px(32), padding: insets(0, 10) },
              corners: corners(8),
              material: new SolidMaterial(colorToken('controlFill')),
              border: { width: 1, style: 'solid', color: colorToken('border') },
            }}
          />
        </Box>
        {error && (
          <Text role="alert" size={12} style={{ typography: { color: colorToken('hueRed') } }}>
            {error}
          </Text>
        )}
        <Stack gapPx={8} style={{ layout: { width: px(296) } }}>
          <Row gapPx={8}>
            <Box style={{ layout: { flexGrow: 1 } }}>
              <Button variant="secondary" size="md" disabled={busy} onClick={onCancel}>
                {t('Cancel')}
              </Button>
            </Box>
            <Box style={{ layout: { flexGrow: 1 } }}>
              <Button
                variant="primary"
                size="md"
                disabled={busy}
                onClick={() => void submitPassword()}
              >
                {t('Modify Settings')}
              </Button>
            </Box>
          </Row>
          {(hasBiometric || !platform) && (
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              icon={<KgxIcon name="fingerprint" size={15} />}
              onClick={() => void submitBiometric()}
            >
              {t('Use Touch ID / Fingerprint')}
            </Button>
          )}
        </Stack>
      </Glass>
    </Box>
  );
}
