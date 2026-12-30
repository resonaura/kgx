/* SPDX-License-Identifier: Apache-2.0 */

import * as React from 'react';
import { Box, Button, Modal, Picker, Row, Stack, Text } from '@kgx/ui';
import { colorToken, px, SolidMaterial } from '@kgx/ir';
import { useTranslation } from '../locale/i18n.js';
import { useSystemTimeLocale } from '../locale/system.js';
import { calibrated, lengthLabel, type CalibrationResult } from './sync.js';
import { CalibrationSession } from './calibration.js';
import type { MultiVendorGroupEngine, Profile } from './studio.js';
export function Wizard({
  studio,
  p,
  close,
}: {
  studio: MultiVendorGroupEngine;
  p: Profile;
  close: () => void;
}) {
  const t = useTranslation(),
    locale = useSystemTimeLocale();
  const [original] = React.useState(p.members);
  const [results, set] = React.useState<CalibrationResult[]>([]);
  const [mic, pick] = React.useState('default'),
    [mics, list] = React.useState<MediaDeviceInfo[]>([]);
  const [floor, level] = React.useState<number>(),
    [busy, show] = React.useState(''),
    [error, fail] = React.useState(false);
  const current = React.useRef<CalibrationSession | undefined>(undefined);
  const names = new Map(studio.devices().map((d) => [d.id, d.name]));
  React.useEffect(() => {
    let live = true;
    if (typeof globalThis.navigator?.mediaDevices?.enumerateDevices === 'function')
      void navigator.mediaDevices
        .enumerateDevices()
        .then((ds) => {
          if (live)
            list(
              ds.filter((d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default'),
            );
        })
        .catch(() => {
          if (live) fail(true);
        });
    return () => {
      live = false;
      current.current?.close();
      current.current = undefined;
    };
  }, []);
  const measure = async () => {
    fail(false);
    set([]);
    level(undefined);
    let session: CalibrationSession | undefined;
    try {
      session = new CalibrationSession(studio.audio.context(), mic === 'simulation');
      current.current = session;
      show(t('audioFirst'));
      await session.start(mic === 'default' ? '' : mic);
      if (!session.simulated) {
        for (let i = 0; i < 8 && session === current.current; i++) {
          await new Promise((resolve) => setTimeout(resolve, 130));
          level(session.noise());
        }
      }
      const next: CalibrationResult[] = [];
      for (const m of original) {
        if (session !== current.current) return;
        show(names.get(m.id) ?? m.id);
        next.push(await session.measure(m, p.scene.listener));
        if (current.current === session) set([...next]);
        await new Promise((resolve) => setTimeout(resolve, 180));
      }
    } catch {
      if (current.current === session) fail(true);
    } finally {
      session?.close();
      if (current.current === session) {
        show('');
        current.current = undefined;
      }
    }
  };
  const complete = results.length === original.length && results.length > 0 && !busy;
  const after = calibrated(original, results),
    aligned = studio.sync.align(after, p.scene);
  const max = Math.max(1, ...results.map((r) => r.arrival));
  return (
    <Modal
      open
      title={t('audioCal')}
      onOpenChange={close}
      footer={
        <Row gapPx={8}>
          <Button onClick={close}>{t('cancel')}</Button>
          <Button
            onClick={() => {
              studio.editMembers(p, original);
              close();
            }}
          >
            {t('audioRevert')}
          </Button>
          <Button
            disabled={!complete}
            onClick={() => {
              studio.editMembers(p, after);
              close();
            }}
          >
            {t('audioApply')}
          </Button>
        </Row>
      }
    >
      <Stack gapPx={10}>
        <Text tone="secondary">{t('audioWarn')}</Text>
        {!busy && (
          <Picker
            label={t('audioFirst')}
            selection={mic}
            onSelectionChange={(id) => {
              pick(id);
              set([]);
            }}
            options={[
              { value: 'default', label: t('audioMic') },
              ...mics.map((m, i) => ({
                value: m.deviceId,
                label: m.label || t('audioChannel', { n: i + 1 }),
              })),
              { value: 'simulation', label: t('audioSim') },
            ]}
          />
        )}
        {floor !== undefined && (
          <Text>
            {t('audioFloor', { db: floor.toFixed(1) })} {floor > -35 ? t('audioNoise') : ''}
          </Text>
        )}
        {error && <Text role="alert">{t('audioMeasureError')}</Text>}
        <Button disabled={!!busy || !original.length} onClick={() => void measure()}>
          {busy || t(complete ? 'audioRetry' : 'audioMeasure')}
        </Button>
        {!!results.length && <Text weight={600}>{t('audioBefore')}</Text>}
        {results.map((r, i) => (
          <Stack key={r.id} gapPx={4}>
            <Text size={12}>
              {names.get(r.id)} · {t('audioMs', { n: r.arrival.toFixed(2) })} · {t('audioDistance')}{' '}
              {lengthLabel(locale, r.arrival * 0.343)} ·{' '}
              {t('audioDb', { n: after[i].trim.toFixed(1) })}
            </Text>
            <Box
              style={{
                layout: { height: px(13), position: 'relative' },
                material: new SolidMaterial(colorToken('surfaceHover')),
              }}
            >
              {[r.arrival, max].map((ms, j) => (
                <Box
                  key={j}
                  style={{
                    layout: {
                      position: 'absolute',
                      inset: { left: px((ms / max) * 240), top: px(j * 6) },
                      height: px(7),
                      width: px(3),
                    },
                    material: new SolidMaterial(colorToken(j ? 'success' : 'accent')),
                  }}
                />
              ))}
            </Box>
          </Stack>
        ))}
        {complete && (
          <>
            <Button onClick={() => studio.play(studio.audio.test(aligned, 'click'))}>
              {t('audioClick')}
            </Button>
            <Button onClick={() => studio.play(studio.audio.test(aligned, 'pan'))}>
              {t('audioPan')}
            </Button>
          </>
        )}
      </Stack>
    </Modal>
  );
}
