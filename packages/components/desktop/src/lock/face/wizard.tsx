/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useTranslation, useLocalize } from '../../locale/i18n.js';
import * as React from 'react';
import {
  Box,
  Button,
  Canvas,
  Input,
  Modal,
  Picker,
  Row,
  Section,
  Stack,
  Text,
  Toggle,
  useKgxUi,
} from '@kgx/ui';
import { resolveColorToCss } from '@kgx/host';
import { px, colorToken } from '@kgx/ir';
import type { WebPlatformLockAdapter } from '../web.js';
import type { Progress, WebFace } from './scan.js';

export function FaceEnrollmentWizard({ progress }: { progress: Progress }) {
  const t = useTranslation();
  const localize = useLocalize();

  const { theme } = useKgxUi();
  const { video, progress: amount, message } = progress;
  const draw = React.useCallback(
    (ctx: CanvasRenderingContext2D) => {
      const n = 184,
        r = n / 2;
      ctx.clearRect(0, 0, n, n);
      ctx.save();
      ctx.translate(r, r);
      if (video?.videoWidth && video.readyState >= 2) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, 78, 0, Math.PI * 2);
        ctx.clip();
        ctx.scale(-1, 1);
        const s = Math.min(video.videoWidth, video.videoHeight);
        ctx.drawImage(
          video,
          (video.videoWidth - s) / 2,
          (video.videoHeight - s) / 2,
          s,
          s,
          -78,
          -78,
          156,
          156,
        );
        ctx.restore();
      }
      for (let i = 0; i < 60; i++) {
        ctx.strokeStyle = resolveColorToCss(
          i / 60 < amount ? colorToken('success') : colorToken('textMuted', 0.6),
          theme,
          false,
        );
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, -83);
        ctx.lineTo(0, -89);
        ctx.stroke();
        ctx.rotate(Math.PI / 30);
      }
      ctx.restore();
    },
    [video, amount, progress, theme],
  );
  return (
    <Stack gapPx={10} style={{ layout: { alignItems: 'center' } }}>
      <Box style={{ layout: { width: px(184), height: px(184) } }}>
        <Canvas width={184} height={184} onDraw={draw} aria-label={t('Face scan progress')} />
      </Box>
      <Text role="status">{localize(message)}</Text>
    </Stack>
  );
}
export function FaceSettingsPane({
  platform,
  face,
}: {
  platform: WebPlatformLockAdapter;
  face: WebFace;
}) {
  const t = useTranslation();
  const localize = useLocalize();

  const p = React.useSyncExternalStore(face.settings.subscribe, face.settings.state);
  const [password, enter] = React.useState('');
  const [devices, list] = React.useState<MediaDeviceInfo[]>([]);
  const [progress, show] = React.useState<Progress>();
  const [message, report] = React.useState('');
  const [busy, wait] = React.useState(false);
  const cancel = React.useRef<AbortController | null>(null);
  React.useEffect(() => {
    const media = navigator.mediaDevices;
    const read = () => {
      if (media?.enumerateDevices)
        void media.enumerateDevices().then(
          (d) => list(d.filter((item) => item.kind === 'videoinput' && item.deviceId)),
          () => list([]),
        );
    };
    read();
    media?.addEventListener('devicechange', read);
    return () => {
      cancel.current?.abort();
      media?.removeEventListener('devicechange', read);
    };
  }, []);
  async function update(run: (signal: AbortSignal) => Promise<void> | void) {
    if (busy) return;
    const token = new AbortController();
    cancel.current = token;
    wait(true);
    report('');
    try {
      await platform.authorize(password);
      token.signal.throwIfAborted();
      await run(token.signal);
      report('Saved');
    } catch (e) {
      if (!token.signal.aborted)
        report(e instanceof Error ? e.message : t('Could not update Face Unlock.'));
    } finally {
      show(undefined);
      enter('');
      wait(false);
    }
  }
  const disabled = !password || busy;
  return (
    <Section
      header={t('Face Unlock · Web Demo')}
      footer={t(
        'Processing stays on this device. Only encrypted face templates are saved. RGB liveness is experimental.',
      )}
    >
      <Input
        type="password"
        autoComplete="off"
        aria-label={t('Confirm your password')}
        placeholder={
          platform.profile.state().demo
            ? t('Demo password · yuzu')
            : t('Enter password to edit Face Unlock')
        }
        value={password}
        onChange={enter}
      />
      {p.enrolled > 0 && (
        <Toggle
          label={t('Enable Face Unlock')}
          isOn={p.enabled}
          isDisabled={disabled}
          onIsOnChange={(enabled) => void update(() => face.configure({ enabled }))}
        />
      )}
      <Toggle
        label={t('Start camera on lock and wake')}
        isOn={p.automatic}
        isDisabled={disabled}
        onIsOnChange={(automatic) => void update(() => face.configure({ automatic }))}
      />
      <Picker
        label={t('Unlock check')}
        selection={p.security}
        options={[
          { value: 'balanced', label: t('Balanced · Hands-free') },
          { value: 'strict', label: t('Strict · Head turns') },
        ]}
        onSelectionChange={(v) =>
          void update(() => face.configure({ security: v === 'strict' ? 'strict' : 'balanced' }))
        }
      />
      <Toggle
        label={t('Require attention')}
        isOn={p.attention}
        isDisabled={disabled}
        onIsOnChange={(attention) => void update(() => face.configure({ attention }))}
      />
      <Picker
        label={t('Require password or fingerprint after')}
        selection={String(p.hours)}
        options={[1, 4, 8, 24].map((h) => ({ value: String(h), label: h + ' h' }))}
        onSelectionChange={(v) => void update(() => face.configure({ hours: Number(v) }))}
      />
      <Picker
        label={t('Camera')}
        selection={p.device}
        options={[
          { value: '', label: t('Automatic') },
          ...devices.map((d, i) => ({
            value: d.deviceId,
            label: d.label || t('Camera') + ' ' + (i + 1),
          })),
        ]}
        onSelectionChange={(device) => void update(() => face.configure({ device }))}
      />
      <Row>
        {p.enrolled < 2 && (
          <Button
            size="sm"
            disabled={disabled}
            variant="primary"
            onClick={() => void update((signal) => face.enroll(signal, show, p.enrolled > 0))}
          >
            {p.enrolled ? t('Set Up Alternate Appearance') : t('Set Up Face Unlock')}
          </Button>
        )}
        {p.enrolled > 0 && (
          <Button
            size="sm"
            destructive
            disabled={disabled}
            onClick={() => void update(() => face.reset())}
          >
            {t('Reset Face Data')}
          </Button>
        )}
      </Row>
      {message && <Text role="status">{localize(message)}</Text>}
      {progress && (
        <Modal
          open
          title={t('Set Up Face Unlock')}
          onOpenChange={(open) => {
            if (!open) cancel.current?.abort();
          }}
          footer={<Button onClick={() => cancel.current?.abort()}>{t('Cancel')}</Button>}
        >
          <FaceEnrollmentWizard progress={progress} />
        </Modal>
      )}
    </Section>
  );
}
