/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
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
import { useTranslation } from '../locale/i18n.js';
import { Face } from '../programs/mail/view/parts.js';
import type { AppleAccount, AppleAccountState, AppleProblem } from '../programs/sync/index.js';

const PROBLEMS = {
  password: 'The email address or the password is not right.',
  code: 'That code is not right. Try again.',
  locked: 'Apple has locked this account. Unlock it at iforgot.apple.com.',
  key: 'This account is protected by a security key, which is not supported yet.',
  terms: 'Apple wants you to confirm something first. Sign in once at icloud.com.',
  expired: 'The sign-in has run out. Sign in again.',
  busy: 'Apple asks to wait a little. Try again later.',
  network: 'Apple cannot be reached. Check the connection.',
  server: 'Apple did not answer as expected. Try again later.',
} as const satisfies Record<AppleProblem, string>;

export function AppleProblemText({
  problem,
}: {
  readonly problem: AppleProblem | undefined;
}): React.ReactElement | null {
  const t = useTranslation();
  return problem ? (
    <Text size={12} tone="critical" role="alert">
      {t(PROBLEMS[problem])}
    </Text>
  ) : null;
}

function SignIn({ account, state }: Parts) {
  const t = useTranslation();
  const [address, setAddress] = React.useState(state.address);
  const [password, setPassword] = React.useState('');
  const ready = !state.busy && /\S+@\S+|^\+?\d{6,}$/.test(address.trim()) && password !== '';
  const go = (): void => {
    if (!ready) return;
    // It leaves the field at once, whatever comes of it.
    setPassword('');
    void account.signIn(address, password);
  };
  return (
    <Section
      header={t('Apple Account')}
      footer={t(
        state.secureKeyring
          ? 'Sign-in details and trust tokens are stored encrypted in this computer’s keyring so your session renews automatically.'
          : 'The password is sent only to Apple, in a form that cannot be read, and is not kept. What keeps you signed in lies in the keyring of this computer.',
      )}
    >
      <Input
        fullWidth
        aria-label={t('Email or Phone Number')}
        placeholder={t('Email or Phone Number')}
        value={address}
        disabled={state.busy}
        onChange={setAddress}
      />
      <SecureField
        aria-label={t('Password')}
        placeholder={t('Password')}
        value={password}
        onChange={setPassword}
        onSubmit={go}
      />
      <Row justify="between" align="center" gapPx={12}>
        <Box style={{ layout: { flexGrow: 1, width: px(0) } }}>
          <AppleProblemText problem={state.problem} />
        </Box>
        <Row gapPx={8} align="center">
          {state.savedCredentials && password === '' && (
            <Button disabled={state.busy} onPress={() => void account.signInSaved()}>
              {t('Reconnect')}
            </Button>
          )}
          <Button variant="primary" disabled={!ready} onPress={go}>
            {t(state.busy ? 'Signing In…' : 'Sign In')}
          </Button>
        </Row>
      </Row>
    </Section>
  );
}

const CODE = 6;

function Code({ account, state }: Parts) {
  const t = useTranslation();
  const [code, setCode] = React.useState('');
  const { to, phones, busy, problem } = state;
  // Keep entered digits visible while verifying; clear only when Apple rejects the code.
  React.useEffect(() => {
    if (!busy && problem === 'code') setCode('');
  }, [busy, problem]);
  const enter = (digits: string): void => {
    if (busy || digits.length < CODE) return;
    void account.enter(digits);
  };
  return (
    <Section header={t('Two-Factor Authentication')}>
      <Stack
        gapPx={14}
        align="center"
        style={{ layout: { padding: { top: px(8), bottom: px(4) } } }}
      >
        <Text size={13} style={{ typography: { align: 'center' } }}>
          {t(
            to === 'phone'
              ? 'Enter the code that came to your phone in a message.'
              : 'Enter the code that is shown on your other Apple devices.',
          )}
        </Text>
        <InputOTP
          autoFocus
          maxLength={CODE}
          inputMode="numeric"
          pattern="^[0-9]+$"
          pasteTransformer={(raw) => raw.replaceAll(/\D/g, '')}
          aria-label={t('Verification Code')}
          value={code}
          isDisabled={busy}
          isInvalid={problem === 'code'}
          onChange={setCode}
          onComplete={enter}
        />
        <AppleProblemText problem={problem} />
      </Stack>
      <Row justify="between" align="center" gapPx={8}>
        <Row gapPx={8} wrap>
          <Button
            size="sm"
            disabled={busy}
            onPress={() => {
              setCode('');
              void account.again();
            }}
          >
            {t('Send Again')}
          </Button>
          {phones.map(({ id, number }) => (
            <Button
              key={id}
              size="sm"
              disabled={busy}
              onPress={() => {
                setCode('');
                void account.text(id);
              }}
            >
              {t('Text {number}', { number })}
            </Button>
          ))}
        </Row>
        <Button size="sm" onPress={() => account.cancel()}>
          {t('Cancel')}
        </Button>
      </Row>
    </Section>
  );
}

function Person({ account, state }: Parts) {
  const t = useTranslation();
  const { name, address } = state;
  return (
    <Section header={t('Apple Account')}>
      <Row gapPx={12} align="center" style={{ layout: { padding: { top: px(4), bottom: px(4) } } }}>
        <Face who={{ name: name || address, address }} />
        <Box style={{ layout: { flexGrow: 1, width: px(0) } }}>
          <Text size={14} weight={600} style={{ typography: { truncate: true } }}>
            {name || address}
          </Text>
          <Text size={12} tone="secondary" style={{ typography: { truncate: true } }}>
            {address}
          </Text>
        </Box>
        <Button disabled={state.busy} onPress={() => void account.signOut()}>
          {t('Sign Out')}
        </Button>
      </Row>
      <AppleProblemText problem={state.problem} />
    </Section>
  );
}

interface Parts {
  readonly account: AppleAccount;
  readonly state: AppleAccountState;
}

export function useAppleAccount(account: AppleAccount): AppleAccountState {
  const { subscribe, state } = account.state;
  return React.useSyncExternalStore(subscribe, state, state);
}

/** The Apple Account of the system. It is the same wherever it is shown. */
export function AppleAccountCard({
  account,
}: {
  readonly account: AppleAccount;
}): React.ReactElement {
  const t = useTranslation();
  const state = useAppleAccount(account);
  if (state.step === 'in') return <Person account={account} state={state} />;
  if (state.step === 'code') return <Code account={account} state={state} />;
  if (state.step === 'out') return <SignIn key={state.address} account={account} state={state} />;
  return (
    <Section header={t('Apple Account')}>
      <LabeledContent label={t('Waiting for the keyring…')}>{null}</LabeledContent>
    </Section>
  );
}
