/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Button, Form, LabeledContent, Modal, Section, Toggle } from '@kgx/ui';
import type { PageProps } from '../programs/settings.js';
import { useTranslation } from '../locale/i18n.js';
import { changeTime } from '../locale/system.js';
import {
  DATE_MODES,
  HIDING,
  MODULES,
  VISIBILITY,
  layouts,
  type MenuPreferences,
} from './preferences.js';
import { Choice, OrderedList } from './controls.js';

export function Sources({ state, change }: PageProps) {
  const menu = state.wishes.menu;
  const t = useTranslation();
  return (
    <OrderedList
      title={t('input')}
      items={layouts}
      values={menu.sources}
      name={(id) => t(id)}
      change={(sources) => change({ wishes: { menu: { ...menu, sources } } })}
    />
  );
}
export function MenuSettings({
  state,
  change,
  initial,
}: { initial?: 'clockOptions' | 'batteryOptions' } & PageProps) {
  const { menu: m, timeLocale: s, bar } = state.wishes;
  const [modal, show] = React.useState(initial);
  const t = useTranslation();
  const set = (patch: Partial<MenuPreferences>) => change({ wishes: { menu: { ...m, ...patch } } });
  return (
    <>
      <Section>
        <Choice
          label={t('hide')}
          value={m.hide}
          items={HIDING}
          name={(v) => t(v)}
          select={(hide) => set({ hide })}
        />
        <Toggle
          label={t('background')}
          isOn={bar !== 'none'}
          onIsOnChange={(v) => change({ wishes: { bar: v ? 'glass' : 'none' } })}
        />
      </Section>
      <Section header={t('modules')}>
        {(['clock', 'battery'] as const).map((k) => (
          <LabeledContent label={t(k)} key={k}>
            <Button
              size="sm"
              onClick={() => show(k === 'clock' ? 'clockOptions' : 'batteryOptions')}
            >
              {t(k === 'clock' ? 'clockOptions' : 'batteryOptions')}
            </Button>
          </LabeledContent>
        ))}
        {MODULES.map((k) => (
          <Choice
            key={k}
            label={t(k)}
            items={VISIBILITY}
            value={m.modules[k]}
            name={(v) => t(v)}
            select={(v) => set({ modules: { ...m.modules, [k]: v } })}
          />
        ))}
      </Section>
      {modal && (
        <Modal
          open
          title={t(modal)}
          onOpenChange={(open) => {
            if (!open) show(undefined);
          }}
          footer={
            <Button variant="primary" onClick={() => show(undefined)}>
              {t('done')}
            </Button>
          }
        >
          <Form formStyle="grouped">
            {modal === 'clockOptions' ? (
              <>
                <Section header={t('date')}>
                  <Choice
                    label={t('showDate')}
                    items={DATE_MODES}
                    value={m.date}
                    name={(v) => t(v)}
                    select={(date) => set({ date })}
                  />
                  <Toggle
                    label={t('weekday')}
                    isOn={m.weekday}
                    onIsOnChange={(weekday) => set({ weekday })}
                  />
                </Section>
                <Section header={t('time')}>
                  <Choice
                    label={t('style')}
                    items={['digital', 'analog'] as const}
                    value={m.analog ? 'analog' : 'digital'}
                    name={(v) => t(v)}
                    select={(v) => set({ analog: v === 'analog' })}
                  />
                  <Toggle
                    label={t('hour24')}
                    isOn={s.is24HourTime}
                    onIsOnChange={(is24HourTime) => changeTime(change, s, { is24HourTime })}
                  />
                  {(['period', 'flash', 'seconds'] as const).map((k) => (
                    <Toggle
                      key={k}
                      label={t(k)}
                      isOn={m[k]}
                      isDisabled={m.analog || (k === 'period' && s.is24HourTime)}
                      onIsOnChange={(v) => set({ [k]: v })}
                    />
                  ))}
                </Section>
              </>
            ) : (
              <Section>
                {(['percent', 'controlPercent'] as const).map((k) => (
                  <Toggle key={k} label={t(k)} isOn={m[k]} onIsOnChange={(v) => set({ [k]: v })} />
                ))}
              </Section>
            )}
          </Form>
        </Modal>
      )}
    </>
  );
}
