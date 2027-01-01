/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import {
  Box,
  Button,
  Input,
  InputOTP,
  LabeledContent,
  Row,
  Section,
  SecureField,
  Stack,
  Text,
} from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import type { NativeAppleAuthStatus, NativeAppleLocatorProvider } from './native-apple.js';
import type { LocatorSession } from './session.js';
import type { ProviderDiagnostics } from './types.js';

const OTP_LENGTH = 6;

function formatRenewed(iso: string | undefined): string {
  if (!iso) return '—';
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return iso;
  return new Date(parsed).toLocaleString();
}

/**
 * Native Apple GSA diagnostic & one-time 2FA sign-in panel shown inside
 * Locator -> Connected Networks. Never renders raw session or service tokens.
 */
export function AppleAuthDiagnosticsPanel({
  session,
  provider,
  diagnostics,
}: {
  readonly session: LocatorSession;
  readonly provider?: NativeAppleLocatorProvider;
  readonly diagnostics?: ProviderDiagnostics;
}): React.ReactElement | null {
  const t = useTranslation();
  const [status, setStatus] = React.useState<NativeAppleAuthStatus | null>(null);
  const [appleId, setAppleId] = React.useState(diagnostics?.appleId ?? '');
  const [password, setPassword] = React.useState('');
  const [otp, setOtp] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!provider) return;
    let active = true;
    void provider
      .authStatus()
      .then((next) => {
        if (!active) return;
        setStatus(next);
        if (next.apple_id) setAppleId((prev) => prev || next.apple_id);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      active = false;
    };
  }, [provider]);

  if (!provider && !diagnostics) return null;

  const diag = diagnostics;
  const adiProvisioned = diag?.adiProvisioned ?? status?.adi_provisioned ?? false;
  const tokenStatus =
    diag?.idmsTokenStatus ??
    (status?.state === 'signed_in'
      ? 'valid'
      : status?.state === 'reauth_required'
        ? 'reauth_required'
        : 'none');
  const silentRefreshes = diag?.silentRefreshCount ?? status?.silent_refresh_count ?? 0;
  const lastRenewed = diag?.lastRenewedAt ?? status?.last_renewed_at ?? undefined;
  const hosts = [diag?.fmipHost ?? status?.fmip_host, diag?.fmfHost ?? status?.fmf_host]
    .filter((h): h is string => Boolean(h))
    .join(' · ');

  const run = async (fn: () => Promise<void>): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = (): void => {
    if (!provider || busy || !appleId.trim() || !password) return;
    const pwd = password;
    setPassword('');
    void run(async () => {
      const next = await provider.login(appleId.trim(), pwd);
      setStatus(next);
      if (next.state === 'signed_in') await session.refresh();
    });
  };

  const handleSubmitOtp = (digits: string): void => {
    if (!provider || busy || digits.length < OTP_LENGTH) return;
    void run(async () => {
      const next = await provider.submit2fa(digits);
      setStatus(next);
      if (next.state === 'signed_in') {
        setOtp('');
        await session.refresh();
      } else {
        setOtp('');
      }
    });
  };

  const tokenLabel =
    tokenStatus === 'valid'
      ? t('locDiagValid')
      : tokenStatus === 'reauth_required'
        ? t('locDiagReauth')
        : t('locDiagNone');

  return (
    <Box
      style={{
        layout: { width: pct(100), padding: insets(12) },
        corners: corners(12, 'superellipse', 1.4),
        material: new SolidMaterial(colorToken('surfaceSecondary', 0.72)),
        border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
      }}
    >
      <Stack gapPx={10} style={{ layout: { width: pct(100) } }}>
        <Text size={13} weight={600}>
          {t('locDiagTitle')}
        </Text>

        <Section>
          <LabeledContent label={t('locDiagIdentity')}>
            <Text size={12} tone={adiProvisioned ? 'accent' : 'secondary'}>
              {adiProvisioned ? t('locDiagProvisioned') : t('locDiagPending')}
              {diag?.deviceIdPrefix ? ` (${diag.deviceIdPrefix})` : ''}
            </Text>
          </LabeledContent>
          <LabeledContent label={t('locDiagToken')}>
            <Text
              size={12}
              tone={
                tokenStatus === 'valid'
                  ? 'accent'
                  : tokenStatus === 'reauth_required'
                    ? 'critical'
                    : 'secondary'
              }
            >
              {tokenLabel}
            </Text>
          </LabeledContent>
          <LabeledContent label={t('locDiagRefreshes')}>
            <Text size={12} tone="secondary">
              {String(silentRefreshes)}
            </Text>
          </LabeledContent>
          <LabeledContent label={t('locDiagLastRenewed')}>
            <Text size={12} tone="secondary">
              {formatRenewed(lastRenewed)}
            </Text>
          </LabeledContent>
          <LabeledContent label={t('locDiagHosts')}>
            <Text size={12} tone="secondary">
              {hosts || '—'}
            </Text>
          </LabeledContent>
        </Section>

        {diag && !diag.clockOk && (
          <Text size={11.5} tone="critical" role="alert">
            {t('locDiagClockWarn')}
          </Text>
        )}

        {(error || diag?.lastError) && (
          <Text size={11.5} tone="critical" role="alert">
            {error ?? diag?.lastError}
          </Text>
        )}

        {provider && status?.state === 'needs_2fa' && (
          <Stack gapPx={10} align="center" style={{ layout: { width: pct(100) } }}>
            <Text size={12} weight={600}>
              {t('Two-Factor Authentication')}
            </Text>
            <InputOTP
              autoFocus
              maxLength={OTP_LENGTH}
              inputMode="numeric"
              pattern="^[0-9]+$"
              pasteTransformer={(raw) => raw.replaceAll(/\D/g, '')}
              aria-label={t('Verification Code')}
              value={otp}
              isDisabled={busy}
              onChange={setOtp}
              onComplete={handleSubmitOtp}
            />
            <Row gapPx={8} wrap justify="center">
              <Button
                size="sm"
                disabled={busy}
                onPress={() =>
                  void run(async () => {
                    setStatus(await provider.sendDevice2fa());
                  })
                }
              >
                {t('Send Again')}
              </Button>
              {status.phones.map((phone) => (
                <Button
                  key={phone.id}
                  size="sm"
                  disabled={busy}
                  onPress={() =>
                    void run(async () => {
                      setStatus(await provider.sendSms2fa(phone.id));
                    })
                  }
                >
                  {t('Text {number}', { number: phone.number })}
                </Button>
              ))}
            </Row>
          </Stack>
        )}

        {provider &&
          (status === null ||
            status.state === 'signed_out' ||
            status.state === 'reauth_required') && (
            <Stack gapPx={8} style={{ layout: { width: pct(100) } }}>
              <Input
                fullWidth
                aria-label={t('Email or Phone Number')}
                placeholder={t('Email or Phone Number')}
                value={appleId}
                disabled={busy}
                onChange={setAppleId}
              />
              <SecureField
                aria-label={t('Password')}
                placeholder={t('Password')}
                value={password}
                onChange={setPassword}
                onSubmit={handleLogin}
              />
              <Row justify="end" gapPx={8}>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={busy || !appleId.trim() || !password}
                  onPress={handleLogin}
                >
                  {t(busy ? 'Signing In…' : 'Sign In')}
                </Button>
              </Row>
            </Stack>
          )}

        {provider && status?.state === 'signed_in' && (
          <Stack gapPx={6} style={{ layout: { width: pct(100) } }}>
            <Row justify="between" align="center" gapPx={8}>
              <Text
                size={11.5}
                tone="secondary"
                style={{ layout: { minWidth: px(0), flexGrow: 1 } }}
              >
                {t('locDiagKeepAdi')}
              </Text>
              <Row gapPx={8}>
                <Button
                  size="sm"
                  disabled={busy}
                  onPress={() =>
                    void run(async () => {
                      await provider.refreshTokens();
                      setStatus(await provider.authStatus());
                      await session.refresh();
                    })
                  }
                >
                  {t('locDiagRefreshNow')}
                </Button>
                <Button
                  size="sm"
                  disabled={busy}
                  onPress={() =>
                    void run(async () => {
                      setStatus(await provider.logout(false));
                      await session.refresh();
                    })
                  }
                >
                  {t('Sign Out')}
                </Button>
              </Row>
            </Row>
          </Stack>
        )}
      </Stack>
    </Box>
  );
}
