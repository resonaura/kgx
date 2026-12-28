/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useTranslation, useLocalize } from '../locale/i18n.js';
import * as React from 'react';
import { Box, Button, Glass, KgxIcon, Pressable, Row, Stack, Text, TextInput } from '@kgx/ui';
import {
  colorToken,
  corners,
  insets,
  px,
  SolidMaterial,
  transparentColor,
  type UiMotionSpec,
} from '@kgx/ir';
import { focusNode } from '@kgx/shell';
import type { LockScreenController, LockSnapshot } from './controller.js';
import type { LockPreferences } from './preferences.js';
import { shadow } from './clock.js';
import { DEMO_PASSWORD } from './web.js';

export const SHAKE: UiMotionSpec = {
  animate: { x: [0, -11, 10, -8, 6, -3, 1, 0] },
  durationMs: 420,
  ease: 'easeOut',
};
const centered = { layout: { alignItems: 'center' as const } };
const label = { typography: { color: colorToken('infoForeground'), shadows: shadow } };
const field = {
  layout: { width: px(154), height: px(32), padding: insets(0, 4) },
  material: new SolidMaterial(transparentColor),
  typography: { size: 14, color: colorToken('infoForeground') },
};
import { UserAvatar } from './avatar.js';
interface Props {
  controller: LockScreenController;
  state: LockSnapshot;
  prefs: LockPreferences;
}

function BiometricStatusPill({ controller, state, prefs }: Props) {
  const t = useTranslation();
  const localize = useLocalize();

  const methods = controller.platform.biometrics();
  if (!methods.length && !state.status) return null;
  return (
    <Row gapPx={6}>
      {methods
        .filter((m) => m.factor !== 'face' || !state.camera)
        .map((m) => (
          <Button
            key={m.factor}
            variant={prefs.opaque ? 'filled' : 'glass'}
            size="sm"
            onClick={() => controller.scan(m.factor)}
          >
            {m.factor === 'fingerprint' ? t('Fingerprint') : t('Retry Face Scan')}
          </Button>
        ))}
      {state.status && (
        <Text size={12} style={label}>
          {localize(state.status)}
        </Text>
      )}
    </Row>
  );
}

function Countdown({ until }: { until: number }) {
  const t = useTranslation();

  const [now, tick] = React.useState(Date.now);
  React.useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);
  return (
    <Text style={label}>
      {t('retryIn', { seconds: Math.max(1, Math.ceil((until - now) / 1000)) })}
    </Text>
  );
}
function PasswordPillInput({
  controller,
  state,
  prefs,
  password,
  change,
  submit,
  caps,
}: Props & {
  password: string;
  change: (text: string) => void;
  submit: () => void;
  caps: boolean;
}) {
  const t = useTranslation();

  const input = React.useRef<unknown>(null);
  const busy = state.phase === 'AUTH_VERIFYING';
  const error = state.phase === 'AUTH_ERROR';
  React.useLayoutEffect(() => {
    if (state.phase === 'LOCKED_INPUT' && !prefs.identify) focusNode(input.current);
  }, [state.phase, prefs.identify]);
  const contents = (
    <Row gapPx={3}>
      <TextInput
        id="lock-password"
        ariaLabel={t('Password')}
        autoFocus={!prefs.identify}
        autoComplete="off"
        spellCheck={false}
        inputType="password"
        inputRef={input}
        placeholder={t('Enter Password')}
        maxLength={256}
        value={password}
        readOnly={busy || error}
        onChange={change}
        onSubmit={submit}
        style={field}
      />
      {caps && (
        <Text size={14} style={label}>
          ⇪
        </Text>
      )}
      {password || busy ? (
        <Button
          aria-label={t('Unlock')}
          variant="glass"
          loading={busy}
          disabled={error}
          size="sm"
          onClick={submit}
          icon={<KgxIcon name="arrow-right" size={14} />}
        />
      ) : prefs.hints && controller.platform.profile.state().hint ? (
        <Button
          aria-label={t('Password hint')}
          size="sm"
          variant="glass"
          onClick={() => controller.hint()}
        >
          ?
        </Button>
      ) : (
        <Box style={{ layout: { width: px(24) } }} />
      )}
    </Row>
  );
  const style = {
    layout: { padding: insets(2, 7, 2, 12) },
    corners: corners(24, 'round'),
    // The rim of the glass is its outline. Only a wrong password draws a line of its own.
    ...(error
      ? { border: { style: 'solid' as const, width: 1.5, color: colorToken('critical') } }
      : {}),
  };
  return (
    <Box dataKind="lock-password-pill" motion={error && !prefs.reducedMotion ? SHAKE : undefined}>
      {prefs.opaque ? (
        <Box style={{ ...style, material: new SolidMaterial(colorToken('surface')) }}>
          {contents}
        </Box>
      ) : (
        <Glass variant="clear" radiusPx={24} blurPx={16} paddingPx={0} style={style}>
          {contents}
        </Glass>
      )}
    </Box>
  );
}

export function LoginUserCluster({ controller, state, prefs }: Props) {
  const t = useTranslation();
  const localize = useLocalize();

  const { profile } = controller.platform;
  const account = React.useSyncExternalStore(profile.subscribe, profile.state, profile.state);
  const [password, setPassword] = React.useState('');
  const [username, setUsername] = React.useState('');
  const [caps, setCaps] = React.useState(false);
  const { phase, hint } = state;
  const previous = React.useRef(phase);
  const idle = phase === 'LOCKED_IDLE' || phase === 'LOCKING';
  const active = phase === 'LOCKED_INPUT';
  const submit = () => controller.submit(password, prefs.identify ? username : account.id);
  React.useLayoutEffect(() => {
    if (phase !== 'AUTH_VERIFYING' && phase !== 'AUTH_ERROR' && phase !== 'LOCKED_INPUT')
      setPassword('');
    if (active && previous.current === 'AUTH_ERROR') setPassword('');
    previous.current = phase;
  }, [phase, active]);
  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const key = (e: KeyboardEvent) => {
      setCaps(e.getModifierState('CapsLock'));
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        controller.escape();
        return;
      }
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      const before = controller.state().phase;
      if (before !== 'LOCKED_IDLE' && before !== 'LOCKING') return;
      if (e.key === 'Enter' || Array.from(e.key).length === 1) {
        e.preventDefault();
        e.stopImmediatePropagation();
        controller.input();
        if (e.key !== 'Enter') {
          if (prefs.identify) setUsername(e.key);
          else setPassword(e.key);
        }
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [controller, prefs.identify]);
  const prompt = account.demo
    ? prefs.identify
      ? t('demoName')
      : t('demoPassword', { password: DEMO_PASSWORD })
    : t('Enter Password');
  const ready = phase === 'UNLOCKING';
  const showHint = prefs.hints && hint && account.hint;
  return (
    <Stack gapPx={8} style={centered}>
      {prefs.showMessage && prefs.message && (
        <Text
          size={14}
          weight={500}
          style={{
            layout: { maxWidth: px(310) },
            typography: { ...label.typography, align: 'center', maxLines: 3 },
          }}
        >
          {prefs.message}
        </Text>
      )}
      {!prefs.identify && prefs.showUser && (
        <Pressable
          ariaLabel={t('signIn', { name: account.name })}
          onActivate={() => controller.input()}
        >
          <Stack gapPx={8} style={centered}>
            <Box
              motion={
                prefs.reducedMotion
                  ? undefined
                  : ready
                    ? { animate: { scale: [1, 1.09, 1] }, durationMs: 180 }
                    : phase === 'AUTH_ERROR'
                      ? SHAKE
                      : undefined
              }
            >
              <UserAvatar onWallpaper account={account} still={prefs.reducedMotion} />
            </Box>
            <Text size={17} weight={600} style={label}>
              {account.name}
            </Text>
          </Stack>
        </Pressable>
      )}
      {ready ? (
        <KgxIcon name="unlock" size={24} />
      ) : phase === 'AUTH_LOCKOUT' ? (
        state.until ? (
          <Countdown until={state.until} />
        ) : null
      ) : idle ? (
        <Pressable ariaLabel={t('Enter password')} onActivate={() => controller.input()}>
          <Text size={13} weight={500} style={label}>
            {prompt}
          </Text>
        </Pressable>
      ) : (
        <>
          {prefs.identify && (
            <TextInput
              ariaLabel={t('Username')}
              value={username}
              autoFocus
              onChange={setUsername}
              placeholder={t('Username')}
              style={{
                ...field,
                layout: { ...field.layout, width: px(216), padding: insets(0, 14) },
                corners: corners(18, 'round'),
                material: new SolidMaterial(colorToken('surface', prefs.opaque ? 1 : 0.5)),
              }}
            />
          )}
          <PasswordPillInput
            {...{ controller, state, prefs, password, caps, submit }}
            change={setPassword}
          />
        </>
      )}
      {prefs.keyboard && active && (
        <Stack gapPx={1} style={centered}>
          {['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'].map((row) => (
            <Row gapPx={1} key={row}>
              {[...row].map((letter) => (
                <Button
                  size="sm"
                  key={letter}
                  variant="glass"
                  onClick={() => setPassword((v) => (v.length < 256 ? v + letter : v))}
                >
                  {letter}
                </Button>
              ))}
            </Row>
          ))}
          <Button size="sm" onClick={() => setPassword((v) => v.slice(0, -1))}>
            {t('Delete')}
          </Button>
        </Stack>
      )}
      {!ready && <BiometricStatusPill {...{ controller, state, prefs }} />}
      <Box
        role="status"
        style={{ layout: { height: px(22), alignItems: 'center', justifyContent: 'center' } }}
      >
        {showHint ? (
          <Text size={13} style={label}>
            {t('hintText', { hint: showHint })}
          </Text>
        ) : (
          <Text size={12} style={label}>
            {localize(state.message) || (!idle && !ready && account.demo ? prompt : '')}
          </Text>
        )}
      </Box>
    </Stack>
  );
}
