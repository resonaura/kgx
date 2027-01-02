/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import {
  Box,
  Button,
  Input,
  InputOTP,
  LabeledContent,
  Picker,
  Row,
  Section,
  Stack,
  Text,
  Toggle,
} from '@kgx/ui';
import type { ContinuityPort } from '../continuity/types.js';
import type {
  NativeAppleAuthRpc,
  NativeAppleAuthStatus,
} from '../programs/locator/native-apple.js';
import type { AppleAccount } from '../programs/sync/index.js';
import { useAppleAccount } from '../system/apple-account.js';
import { usePort } from '../view/context.js';

interface AuthDiagnostics {
  readonly adi_provisioned: boolean;
  readonly libs_installed: boolean;
  readonly idms_token_status: string;
  readonly silent_refresh_count: number;
  readonly fmip_host: string | null;
  readonly fmf_host: string | null;
  readonly offline_key_count: number;
  readonly last_error: string | null;
}

type OfflineForm = 'luggage' | 'backpack' | 'wallet' | 'keys' | 'tag';

function NativeAccountLinkRow({
  account,
  daemonState,
  busy,
  onLink,
}: {
  readonly account: AppleAccount;
  readonly daemonState: NativeAppleAuthStatus['state'];
  readonly busy: boolean;
  readonly onLink: () => void;
}): React.ReactElement {
  const accountState = useAppleAccount(account);
  const savedLogin = account.savedLogin();
  if (!savedLogin) {
    return (
      <Text size={12} tone="secondary">
        {accountState.step === 'in'
          ? 'Signed in above. Save credentials in the keyring to enable native GSA sync without re-entering your password.'
          : 'Sign in to your Apple Account above once — this daemon reuses the same credentials.'}
      </Text>
    );
  }
  const address = accountState.address || savedLogin.address;
  return (
    <Row justify="between" align="center" gapPx={10}>
      <Stack gapPx={2} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
        <Text size={12} weight={600}>
          {daemonState === 'reauth_required'
            ? 'Native session needs renewal'
            : 'Ready to link with your Apple Account'}
        </Text>
        <Text size={12} tone="secondary" style={{ typography: { truncate: true } }}>
          {`Uses saved credentials for ${address} (no password re-entry).`}
        </Text>
      </Stack>
      <Button variant="primary" size="sm" disabled={busy} onPress={onLink}>
        {busy ? 'Linking…' : 'Enable Native Sync'}
      </Button>
    </Row>
  );
}

function NativeAuthSection({
  rpc,
  account,
}: {
  readonly rpc: NativeAppleAuthRpc;
  readonly account?: AppleAccount | undefined;
}): React.ReactElement {
  const [status, setStatus] = React.useState<NativeAppleAuthStatus | null>(null);
  const [diag, setDiag] = React.useState<AuthDiagnostics | null>(null);
  const [code, setCode] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const autoTriedAddress = React.useRef<string | null>(null);
  const userSignedOut = React.useRef(false);
  const accountState = React.useSyncExternalStore(
    account ? account.state.subscribe : () => () => undefined,
    () => account?.state.state(),
    () => account?.state.state(),
  );

  const reload = React.useCallback(async () => {
    try {
      const [st, d] = await Promise.all([
        rpc.call<NativeAppleAuthStatus>('auth.status'),
        rpc.call<AuthDiagnostics>('auth.diagnostics'),
      ]);
      setStatus(st);
      setDiag(d);
      setError(st.last_error ?? '');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [rpc]);

  React.useEffect(() => {
    void reload();
  }, [reload]);

  const authorizeFromAccount = React.useCallback(async (): Promise<void> => {
    const creds = account?.savedLogin();
    if (!creds) {
      setError('Sign in to your Apple Account above first.');
      return;
    }
    userSignedOut.current = false;
    setBusy(true);
    setError('');
    try {
      const st = await rpc.call<NativeAppleAuthStatus>('auth.login', {
        apple_id: creds.address,
        password: creds.password,
      });
      setStatus(st);
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      await reload();
    } finally {
      setBusy(false);
    }
  }, [account, reload, rpc]);

  // Automatically link native GSA/Anisette sync once credentials are saved in the keyring,
  // unless the user explicitly clicked Sign Out or an attempt already ran for this account.
  React.useEffect(() => {
    if (busy || userSignedOut.current) return;
    if (!status || status.state !== 'signed_out') return;
    if (status.last_error) return;
    const creds = account?.savedLogin();
    if (!creds || accountState?.step !== 'in') return;
    if (autoTriedAddress.current === creds.address) return;
    autoTriedAddress.current = creds.address;
    void authorizeFromAccount();
  }, [account, accountState?.step, authorizeFromAccount, busy, status]);

  const submit2fa = async (digits: string): Promise<void> => {
    if (digits.length < 6) return;
    setBusy(true);
    setError('');
    try {
      const st = await rpc.call<NativeAppleAuthStatus>('auth.submit_2fa', { code: digits });
      setStatus(st);
      setCode('');
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  const state = status?.state ?? 'signed_out';
  return (
    <Section
      header="Native Account Daemon (GSA / Anisette v3)"
      footer="Reuses the single Apple Account stored in this computer’s encrypted keyring. Managed by yuzu-apple-authd with automatic Anisette provisioning."
    >
      {state === 'signed_in' ? (
        <Row justify="between" align="center" gapPx={10}>
          <Stack gapPx={2}>
            <Text size={13} weight={600}>
              {status?.full_name || status?.apple_id || 'Signed In'}
            </Text>
            <Text size={12} tone="secondary">
              {status?.apple_id ?? ''}
            </Text>
          </Stack>
          <Button
            size="sm"
            disabled={busy}
            onPress={() => {
              userSignedOut.current = true;
              setBusy(true);
              void rpc
                .call('auth.logout', { reset_device_identity: false })
                .then(reload)
                .finally(() => setBusy(false));
            }}
          >
            Sign Out
          </Button>
        </Row>
      ) : state === 'needs_2fa' ? (
        <Stack gapPx={10}>
          <Text size={12} tone="secondary">
            Enter the 6-digit verification code sent to your trusted device or phone.
          </Text>
          <InputOTP
            maxLength={6}
            inputMode="numeric"
            pattern="^[0-9]+$"
            aria-label="Two-factor code"
            value={code}
            isDisabled={busy}
            onChange={setCode}
            onComplete={(digits) => void submit2fa(digits)}
          />
          <Row gapPx={6} wrap>
            <Button
              size="sm"
              disabled={busy}
              onPress={() => void rpc.call('auth.send_2fa_device').catch(() => undefined)}
            >
              Resend to Device
            </Button>
            {(status?.phones ?? []).map((p) => (
              <Button
                key={p.id}
                size="sm"
                disabled={busy}
                onPress={() =>
                  void rpc.call('auth.send_2fa_sms', { phone_id: p.id }).catch(() => undefined)
                }
              >
                {`Text ${p.number}`}
              </Button>
            ))}
          </Row>
        </Stack>
      ) : account ? (
        <NativeAccountLinkRow
          account={account}
          daemonState={state}
          busy={busy}
          onLink={() => void authorizeFromAccount()}
        />
      ) : (
        <Text size={12} tone="secondary">
          Sign in to your Apple Account above once — this daemon reuses the same credentials.
        </Text>
      )}
      {diag && (
        <>
          <LabeledContent label="Anisette / ADI">
            <Text size={12} tone="secondary">
              {diag.adi_provisioned
                ? 'Provisioned (adi.pb ready)'
                : diag.libs_installed
                  ? 'Libraries ready, awaiting provisioning'
                  : 'Will auto-provision on first sign-in'}
            </Text>
          </LabeledContent>
          <LabeledContent label="Trust Token & Refreshes">
            <Text size={12} tone="secondary">
              {`${diag.idms_token_status} · ${diag.silent_refresh_count} silent refreshes · ${diag.offline_key_count} offline keys`}
            </Text>
          </LabeledContent>
          {(diag.fmip_host || diag.fmf_host) && (
            <LabeledContent label="Partition Hosts">
              <Text size={12} tone="secondary">
                {[diag.fmip_host, diag.fmf_host].filter(Boolean).join(' · ')}
              </Text>
            </LabeledContent>
          )}
        </>
      )}
      {error !== '' && (
        <Text size={12} tone="critical" role="alert">
          {error}
        </Text>
      )}
    </Section>
  );
}

export function ContinuitySettingsCard({
  continuity,
  account,
}: {
  readonly continuity: ContinuityPort;
  readonly account?: AppleAccount | undefined;
}): React.ReactElement {
  const state = usePort(continuity);
  const [rapportJson, setRapportJson] = React.useState('');
  const [hardwareCode, setHardwareCode] = React.useState('');
  const [keyName, setKeyName] = React.useState('');
  const [keyForm, setKeyForm] = React.useState<OfflineForm>('tag');
  const [keyB64, setKeyB64] = React.useState('');
  const [notice, setNotice] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const runAction = async (label: string, fn: () => Promise<void>): Promise<void> => {
    setBusy(true);
    setNotice('');
    try {
      await fn();
      setNotice(`${label} saved.`);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const healthSummary = [
    `authd: ${state.health.appleAuthd ? 'online' : 'offline'}`,
    `continuityd: ${state.health.continuityd ? 'online' : 'offline'}`,
    `msgd: ${state.health.msgd ? 'online' : 'offline'}`,
  ].join(' · ');

  return (
    <>
      {continuity.appleAuth && <NativeAuthSection rpc={continuity.appleAuth} account={account} />}

      <Section
        header="Continuity Bridge & Shared Clipboard"
        footer="Compositor-native lazy pull-on-paste over BLE Handoff, Rapport (_companion-link._tcp), and local Haus P2P with SHA-256 anti-echo suppression."
      >
        <Toggle
          label="Shared Clipboard"
          description="Automatically advertise local copies and lazily fetch remote clipboard items when pasting."
          isOn={state.clipboard.enabled}
          onIsOnChange={(enabled) => continuity.setClipboardEnabled(enabled)}
        />
        <LabeledContent label="Ecosystem Daemons">
          <Row gapPx={8} align="center">
            <Text size={12} tone="secondary">
              {healthSummary}
            </Text>
            <Button size="sm" disabled={busy} onPress={() => void continuity.refresh()}>
              Refresh
            </Button>
          </Row>
        </LabeledContent>
        <LabeledContent label="Shared Clipboard Telemetry">
          <Text size={12} tone="secondary">
            {`Rapport :${state.clipboard.rapportPort || '—'} · ${state.clipboard.broadcastsSent} sent · ${state.clipboard.pullsCompleted} pulled · ${state.clipboard.echoesSuppressed} echoes blocked`}
          </Text>
        </LabeledContent>
        {state.clipboard.activeRemotePeer && (
          <LabeledContent label="Active Remote Offer">
            <Text size={12} tone="secondary">
              {state.clipboard.activeRemotePeer}
            </Text>
          </LabeledContent>
        )}
      </Section>

      <Section
        header="Identity, Hardware Validation & Offline Keys"
        footer={`Stored privately in ${state.identity.dataDir}. Supports Continuity rapport_identity.json, one-time Mac hardware validation data for native messaging, and P-224 accessory keys.`}
      >
        <LabeledContent label="Continuity Identity">
          <Text size={12} tone="secondary">
            {`${state.identity.deviceName} · ${state.identity.rapportConfigured ? (state.identity.importedFromMac ? 'Imported' : 'Local generated') : 'Not configured'} · ${state.identity.peerCount} peers`}
          </Text>
        </LabeledContent>
        <LabeledContent label="Hardware Validation">
          <Text size={12} tone="secondary">
            {state.identity.hasHardwareValidation ? 'Imported & persisted' : 'Not imported yet'}
          </Text>
        </LabeledContent>

        <Row gapPx={8}>
          <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
            <Input
              fullWidth
              aria-label="Rapport identity JSON"
              placeholder='Paste rapport_identity.json ({ "device_id", "irk_hex", "peers": [...] })'
              value={rapportJson}
              disabled={busy}
              onChange={setRapportJson}
            />
          </Box>
          <Button
            size="sm"
            disabled={busy || !rapportJson.trim()}
            onPress={() =>
              void runAction('Continuity identity', async () => {
                await continuity.importRapport(rapportJson.trim());
                setRapportJson('');
              })
            }
          >
            Import Rapport
          </Button>
        </Row>

        <Row gapPx={8}>
          <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
            <Input
              fullWidth
              aria-label="Hardware validation payload"
              placeholder="Paste Mac hardware validation / OB: base64 code"
              value={hardwareCode}
              disabled={busy}
              onChange={setHardwareCode}
            />
          </Box>
          <Button
            size="sm"
            disabled={busy || !hardwareCode.trim()}
            onPress={() =>
              void runAction('Hardware validation', async () => {
                await continuity.importHardwareValidation(hardwareCode.trim());
                setHardwareCode('');
              })
            }
          >
            Import Validation
          </Button>
        </Row>

        <Row gapPx={8}>
          <Box style={{ layout: { width: px(130) } }}>
            <Input
              fullWidth
              aria-label="Accessory name"
              placeholder="Accessory name"
              value={keyName}
              disabled={busy}
              onChange={setKeyName}
            />
          </Box>
          <Box style={{ layout: { width: px(110) } }}>
            <Picker<OfflineForm>
              label=""
              selection={keyForm}
              options={[
                { value: 'tag', label: 'Tag' },
                { value: 'keys', label: 'Keys' },
                { value: 'wallet', label: 'Wallet' },
                { value: 'backpack', label: 'Backpack' },
                { value: 'luggage', label: 'Luggage' },
              ]}
              onSelectionChange={setKeyForm}
            />
          </Box>
          <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
            <Input
              fullWidth
              aria-label="P-224 private key base64"
              placeholder="Offline P-224 private key (base64)"
              value={keyB64}
              disabled={busy}
              onChange={setKeyB64}
            />
          </Box>
          <Button
            size="sm"
            disabled={busy || !keyName.trim() || !keyB64.trim()}
            onPress={() =>
              void runAction('Offline key', async () => {
                const id = keyName
                  .trim()
                  .toLowerCase()
                  .replace(/[^a-z0-9]+/g, '-');
                await continuity.importOfflineKey({
                  id: id || `key-${Date.now()}`,
                  name: keyName.trim(),
                  form: keyForm,
                  privateKeyB64: keyB64.trim(),
                });
                setKeyName('');
                setKeyB64('');
              })
            }
          >
            Add Key
          </Button>
        </Row>

        {notice !== '' && (
          <Text size={12} tone="secondary">
            {notice}
          </Text>
        )}
      </Section>
    </>
  );
}
