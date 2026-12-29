/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useTranslation } from '../locale/i18n.js';
import * as React from 'react';
import {
  formatSystemNumber,
  useSystemNow,
  formatSystemTime,
  useSystemTimeLocale,
} from '../locale/system.js';
import { corners, px } from '@kgx/ir';
import {
  Box,
  Button,
  Form,
  LabeledContent,
  Modal,
  Picker,
  Row,
  Section,
  Slider,
  Stack,
  Text,
  TextInput,
  Toggle,
  useResolvedWallpaper,
} from '@kgx/ui';
import type { PageProps } from '../programs/settings.js';
import { clockHeight, LiquidGlassClock, LockWallpaperLayer } from './clock.js';
import { TintPicker } from './avatar.js';
import { SWATCHES } from './colors.js';
import { FACES, GRACE, MATERIALS, TIMES, type LockPreferences } from './preferences.js';

export function useTimeLabel() {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  return (seconds: number) =>
    seconds < 0
      ? t('Never')
      : seconds === 0
        ? t('Immediately')
        : formatSystemNumber(
            system,
            seconds < 60 ? seconds : seconds < 3600 ? seconds / 60 : seconds / 3600,
            { style: 'unit', unit: seconds < 60 ? 'second' : seconds < 3600 ? 'minute' : 'hour' },
          );
}
const timers = [
  ['saver', 'Start Screen Saver when inactive', TIMES],
  ['battery', 'Turn display off on battery when inactive', TIMES],
  ['mains', 'Turn display off on power adapter when inactive', TIMES],
  ['grace', 'Require password after screen saver begins or display is turned off', GRACE],
] as const;
const options = [
  ['hints', 'Show password hints'],
  ['power', 'Show Sleep, Restart and Shut Down buttons'],
  ['showUser', 'Show user name and photo'],
  ['media', 'Show Now Playing on Lock Screen'],
  ['accessibility', 'Show Accessibility menu'],
] as const;
export const access = [
  ['reducedMotion', 'Reduce Motion'],
  ['opaque', 'Reduce Transparency'],
  ['contrast', 'Increase Contrast'],
  ['zoom', 'Enlarge clock'],
  ['keyboard', 'On-Screen Keyboard'],
] as const;
interface Editor {
  prefs: LockPreferences;
  set: (patch: Partial<LockPreferences>) => void;
  close: () => void;
}

function ClockVisibility({ prefs: p, set }: Pick<Editor, 'prefs' | 'set'>) {
  const t = useTranslation();
  return (
    <Picker
      label={t('Show large clock')}
      selection={p.clock}
      options={[
        { value: 'always', label: t('On Screen Saver and Lock Screen') },
        { value: 'locked', label: t('On Lock Screen Only') },
        { value: 'never', label: t('Never') },
      ]}
      onSelectionChange={(clock) => set({ clock })}
    />
  );
}
export function ClockAppearanceCustomizer({
  prefs: p,
  set,
  close,
  wallpaper,
}: Editor & { wallpaper: string }) {
  const t = useTranslation();

  const sample = formatSystemTime(useSystemTimeLocale(), useSystemNow(), {
    lock: true,
    period: false,
  });
  const image = useResolvedWallpaper(wallpaper);
  return (
    <Modal
      open
      size="lg"
      title={t('Clock Appearance')}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      footer={
        <Button variant="primary" onClick={close}>
          {t('Done')}
        </Button>
      }
    >
      <Stack gapPx={10}>
        <Box
          style={{
            layout: {
              height: px(118),
              position: 'relative',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
            },
            corners: corners(14, 'round'),
          }}
        >
          <LockWallpaperLayer wallpaper={image} />
          <LiquidGlassClock
            size={78}
            wallpaper={image}
            prefs={p}
            surface={{ width: 560, height: 118, top: (118 - clockHeight(78)) / 2 }}
          />
        </Box>
        {[0, 3].map((start) => (
          <Row key={start} justify="center" gapPx={9}>
            {FACES.slice(start, start + 3).map((family) => (
              <Button
                key={family}
                aria-label={family}
                aria-pressed={p.family === family}
                variant={p.family === family ? 'primary' : 'glass'}
                onClick={() => set({ family })}
              >
                <Text size={17} style={{ typography: { fontFamilyName: family } }}>
                  {sample}
                </Text>
              </Button>
            ))}
          </Row>
        ))}
        <Form formStyle="grouped">
          <Section>
            <ClockVisibility prefs={p} set={set} />
            <Slider
              label={t('Weight')}
              min={100}
              max={900}
              step={1}
              value={p.weight}
              onChange={(weight) => set({ weight })}
            />
            <Picker
              label={t('Material')}
              options={MATERIALS.map((value) => ({
                value,
                label: t(value === 'Clear' ? 'glassClear' : value),
              }))}
              selection={p.material}
              onSelectionChange={(material) => set({ material })}
            />
            {p.material !== 'Solid' && (
              <>
                {p.material !== 'Frosted' && (
                  <Slider
                    label={t('Refraction')}
                    min={0}
                    max={1}
                    step={0.01}
                    value={p.refraction}
                    onChange={(refraction) => set({ refraction })}
                  />
                )}
                <Slider
                  label={t('Opacity')}
                  min={0.15}
                  max={1}
                  step={0.01}
                  value={p.opacity}
                  onChange={(opacity) => set({ opacity })}
                />
                <Slider
                  label={t('Blur')}
                  min={0}
                  max={32}
                  step={1}
                  value={p.blur}
                  onChange={(blur) => set({ blur })}
                />
              </>
            )}
            {p.material !== 'Clear' && (
              <LabeledContent label={t('Tint')}>
                <TintPicker colours={SWATCHES} value={p.tint} change={(tint) => set({ tint })} />
              </LabeledContent>
            )}
            <Toggle
              label={t('Depth Effect')}
              isOn={p.depth}
              onIsOnChange={(depth) => set({ depth })}
            />
          </Section>
        </Form>
      </Stack>
    </Modal>
  );
}
export function LockScreenSettings({
  state: { wishes },
  change,
  preview,
  customize,
}: PageProps & { preview?: () => void; customize?: () => void }) {
  const t = useTranslation();

  const p = wishes.lock;
  const set = (patch: Partial<LockPreferences>) => change({ wishes: { lock: { ...p, ...patch } } });
  const timeLabel = useTimeLabel();
  const [modal, show] = React.useState<'clock' | 'access' | 'message'>();
  const [draft, edit] = React.useState('');
  const close = () => show(undefined);
  return (
    <>
      <Section header={t('Screen Saver & Display')}>
        {timers.map(([key, label, times]) => (
          <Picker
            key={key}
            label={t(label)}
            selection={String(p[key])}
            options={times.map((t) => ({ value: String(t), label: timeLabel(t) }))}
            onSelectionChange={(value) => set({ [key]: Number(value) })}
          />
        ))}
      </Section>
      <Section header={t('Appearance')}>
        <ClockVisibility prefs={p} set={set} />
        <LabeledContent label={t('Clock Appearance')}>
          <Button size="sm" onClick={customize ?? (() => show('clock'))}>
            {t('Customize…')}
          </Button>
        </LabeledContent>
        <Toggle
          label={t('Show message when locked')}
          isOn={p.showMessage}
          onIsOnChange={(showMessage) => set({ showMessage })}
        />
        <LabeledContent label={t('Lock message')}>
          <Button
            size="sm"
            disabled={!p.showMessage}
            onClick={() => {
              edit(p.message);
              show('message');
            }}
          >
            {t('Set…')}
          </Button>
        </LabeledContent>
      </Section>
      <Section header={t('Login Window')}>
        <Picker
          label={t('Login window shows')}
          pickerStyle="radioGroup"
          selection={p.identify ? 'name' : 'users'}
          options={[
            { value: 'users', label: t('List of users') },
            { value: 'name', label: t('Name and password') },
          ]}
          onSelectionChange={(value) => set({ identify: value === 'name' })}
        />
        {options.map(([key, label]) => (
          <Toggle
            key={key}
            label={t(label)}
            isOn={p[key]}
            onIsOnChange={(v) => set({ [key]: v })}
          />
        ))}
        <LabeledContent label={t('Accessibility Options')}>
          <Button size="sm" onClick={() => show('access')}>
            {t('Options…')}
          </Button>
        </LabeledContent>
      </Section>
      <Row justify="end">
        <Button variant="primary" disabled={!preview} onClick={preview}>
          {t('Preview Lock Screen')}
        </Button>
      </Row>
      {modal === 'clock' && (
        <ClockAppearanceCustomizer prefs={p} set={set} wallpaper={wishes.wallpaper} close={close} />
      )}
      {modal === 'access' && (
        <Modal
          open
          title={t('Accessibility Options')}
          onOpenChange={(v) => {
            if (!v) close();
          }}
        >
          <Form formStyle="grouped">
            <Section>
              {access.map(([key, label]) => (
                <Toggle
                  key={key}
                  label={t(label)}
                  isOn={p[key]}
                  onIsOnChange={(v) => set({ [key]: v })}
                />
              ))}
            </Section>
          </Form>
        </Modal>
      )}
      {modal === 'message' && (
        <Modal
          open
          title={t('Lock Message')}
          onOpenChange={(v) => {
            if (!v) close();
          }}
          footer={
            <Button
              variant="primary"
              onClick={() => {
                set({ message: draft });
                close();
              }}
            >
              {t('Save')}
            </Button>
          }
        >
          <TextInput
            autoFocus
            ariaLabel={t('Lock message')}
            maxLength={160}
            value={draft}
            onChange={edit}
          />
        </Modal>
      )}
    </>
  );
}
