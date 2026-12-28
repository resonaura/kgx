/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import {
  Box,
  Button,
  LabeledContent,
  Modal,
  Row,
  Section,
  Stack,
  Text,
  TextInput,
  Toggle,
} from '@kgx/ui';
import { useTranslation } from '../locale/i18n.js';
import {
  formatSystemDate,
  formatSystemNumber,
  formatSystemTime,
  formatMeasurement,
  formatTemperature,
  systemLocale,
  useSystemNow,
} from '../locale/system.js';
import {
  updateTimeLocale,
  CALENDARS,
  currencyOf,
  DATES,
  NUMBERS,
  REGIONS,
  validServer,
  type TimeLocale,
} from '../locale/state.js';
import { zones, wallDate, zoneOffset } from '../locale/zones.js';
import { readWall, momentOf, wallAt } from '../programs/calendar/time/zone.js';
import { WORLD_CITIES, formatUtcOffset } from '../programs/clock/cities.js';
import type { PageProps } from '../programs/settings.js';
import { Choice, OrderedList } from './controls.js';
import { COVERAGE, LanguagePicker } from './languages.js';
import { coverageOf, LANGUAGES, ownName } from '../locale/languages/list.js';

const aliases: Record<string, string> = {
  'America/Vancouver': 'Ванкувер Британская Колумбия BC British Columbia Victoria Vancouver Canada',
  'America/Winnipeg': 'Виннипег Манитоба',
  'America/Edmonton': 'Эдмонтон Калгари Альберта',
  'America/Toronto': 'Торонто Монреаль',
  'America/Los_Angeles': 'Лос-Анджелес Сиэтл',
  'Europe/Berlin': 'Берлин',
  'Asia/Tokyo': 'Токио',
  'Europe/Kyiv': 'Киев Київ',
  'Europe/Moscow': 'Москва',
  'Europe/London': 'Лондон',
  'America/New_York': 'Нью-Йорк',
  'Asia/Almaty': 'Алматы',
};
const cityName = (id: string) => id.split('/').at(-1)?.replaceAll('_', ' ') ?? id;
const cities = zones.map((id) => ({
  id,
  terms: [
    id,
    cityName(id),
    aliases[id],
    ...WORLD_CITIES.filter((c) => c.timezone === id).map((c) =>
      [c.name, c.country, c.code].join(' '),
    ),
  ]
    .join(' ')
    .toLowerCase(),
}));
export const searchZones = (query: string) =>
  cities
    .filter((c) =>
      query
        .toLowerCase()
        .trim()
        .split(/\s+/)
        .every((word) => c.terms.includes(word)),
    )
    .map((c) => c.id);

function useEditor({ state, change, applyTimeLocale }: PageProps) {
  const s = state.wishes.timeLocale;
  const [status, report] = React.useState<'applying' | 'systemError'>();
  const pending = React.useRef(false);
  const set = (patch: Partial<TimeLocale>) => {
    const next = updateTimeLocale(s, patch);
    const commit = (timeLocale: TimeLocale) => change({ wishes: { timeLocale } });
    if (!applyTimeLocale) return commit(next);
    if (pending.current) return;
    pending.current = true;
    report('applying');
    void applyTimeLocale(s, next)
      .then((value) => {
        commit(value);
        report(undefined);
      })
      .catch(() => report('systemError'))
      .finally(() => {
        pending.current = false;
      });
  };
  const t = useTranslation();
  return {
    s,
    set,
    t,
    now: useSystemNow(true),
    notice: status ? (
      <Text role={status === 'systemError' ? 'alert' : 'status'}>{t(status)}</Text>
    ) : null,
  };
}
export function DateTime(props: PageProps) {
  const { s, set, t, now, notice } = useEditor(props);
  const [modal, open] = React.useState<'server' | 'currentTime' | 'city'>();
  const [text, edit] = React.useState('');
  const [error, fail] = React.useState(false);
  const show = (key: typeof modal, value = '') => {
    open(key);
    edit(value);
    fail(false);
  };
  const save = () => {
    if (modal === 'server') {
      if (!validServer(text.trim())) return fail(true);
      set({ ntpServer: text.trim() });
    } else {
      const wall = readWall(text.trim().replace(' ', 'T'));
      if (wall === null) return fail(true);
      const moment = momentOf(wall, s.timeZone),
        offset = moment - Date.now();
      if (wallAt(moment, s.timeZone) !== wall || Math.abs(offset) > 3155760000000)
        return fail(true);
      set({ manualDateTimeOffsetMs: offset });
    }
    open(undefined);
  };
  const matching = React.useMemo(() => searchZones(text), [text]);
  const zone = s.timeZone;
  return (
    <>
      {notice}
      <Section footer={props.applyTimeLocale ? t('linuxTime') : t('demoTime')}>
        <Toggle
          label={t('autoTime')}
          isOn={s.autoTime}
          onIsOnChange={(autoTime) => set({ autoTime })}
        />
        <LabeledContent label={t('source')}>
          <Row gapPx={8}>
            <Text tone="secondary">{s.ntpServer}</Text>
            <Button size="sm" disabled={!s.autoTime} onClick={() => show('server', s.ntpServer)}>
              {t('set')}
            </Button>
          </Row>
        </LabeledContent>
      </Section>
      <Section>
        <LabeledContent label={t('currentTime')}>
          <Row gapPx={6}>
            <Text tone="secondary">
              {formatSystemDate(s, now) + '  ' + formatSystemTime(s, now, { seconds: true })}
            </Text>
            {!s.autoTime && (
              <Button
                size="sm"
                onClick={() =>
                  show(
                    'currentTime',
                    wallDate(now, zone).toISOString().slice(0, 16).replace('T', ' '),
                  )
                }
              >
                {t('set')}
              </Button>
            )}
          </Row>
        </LabeledContent>
        <Toggle
          label={t('hour24')}
          isOn={s.is24HourTime}
          onIsOnChange={(is24HourTime) => set({ is24HourTime })}
        />
        <Toggle
          label={t('lock24')}
          isOn={s.show24HourOnLockScreen}
          onIsOnChange={(show24HourOnLockScreen) => set({ show24HourOnLockScreen })}
        />
      </Section>
      <Section>
        <Toggle
          label={t('autoZone')}
          isOn={s.autoTimeZone}
          onIsOnChange={(autoTimeZone) => set({ autoTimeZone })}
        />
        <LabeledContent label={t('zone')}>
          <Text tone="secondary">
            {zone + ' · ' + formatUtcOffset(zoneOffset(now.getTime(), zone) / 60000)}
          </Text>
        </LabeledContent>
        <LabeledContent label={t('city')}>
          {s.autoTimeZone ? (
            <Text tone="secondary">{cityName(zone)}</Text>
          ) : (
            <Button size="sm" onClick={() => show('city')}>
              {cityName(zone) + '…'}
            </Button>
          )}
        </LabeledContent>
      </Section>
      {modal && (
        <Modal
          open
          title={t(modal)}
          onOpenChange={(v) => {
            if (!v) open(undefined);
          }}
          footer={
            <Row gapPx={8}>
              <Button onClick={() => open(undefined)}>{t('cancel')}</Button>
              {modal !== 'city' && (
                <Button variant="primary" onClick={save}>
                  {t('save')}
                </Button>
              )}
            </Row>
          }
        >
          <Stack gapPx={10}>
            <TextInput
              autoFocus
              ariaLabel={t(modal === 'city' ? 'zoneSearch' : modal)}
              placeholder={t(
                modal === 'city' ? 'zoneSearch' : modal === 'server' ? 'server' : 'manual',
              )}
              value={text}
              onChange={edit}
              onSubmit={() => {
                if (modal !== 'city') save();
              }}
            />
            {error && <Text role="alert">{t('invalid')}</Text>}
            {modal === 'city' && (
              <Box style={{ layout: { height: px(268), overflow: 'auto' } }}>
                <Stack gapPx={4}>
                  {!matching.length && <Text>{t('noResults')}</Text>}
                  {matching.map((id) => (
                    <Button
                      key={id}
                      size="sm"
                      variant={id === zone ? 'primary' : 'ghost'}
                      onClick={() => {
                        set({ timeZone: id });
                        open(undefined);
                      }}
                    >
                      {id + ' · ' + formatUtcOffset(zoneOffset(now.getTime(), id) / 60000)}
                    </Button>
                  ))}
                </Stack>
              </Box>
            )}
          </Stack>
        </Modal>
      )}
    </>
  );
}
export function LanguageRegion(props: PageProps) {
  const { s, set, t, now, notice } = useEditor(props);
  const locale = systemLocale(s);
  const names = React.useMemo(() => new Intl.DisplayNames(locale, { type: 'region' }), [locale]);
  const calendars = new Intl.DisplayNames(locale, { type: 'calendar' });
  const regions = React.useMemo(
    () => [...REGIONS].sort((a, b) => (names.of(a) ?? a).localeCompare(names.of(b) ?? b, locale)),
    [names, locale],
  );
  const currency = currencyOf(s.region);
  const [adding, add] = React.useState(false);
  return (
    <>
      {notice}
      {adding && (
        <LanguagePicker
          locale={locale}
          region={s.region}
          chosen={s.preferredLanguages}
          close={() => add(false)}
          select={(tag) => {
            set({ preferredLanguages: [...s.preferredLanguages, tag] });
            add(false);
          }}
        />
      )}
      <OrderedList
        primary
        title={t('languages')}
        items={LANGUAGES}
        values={s.preferredLanguages}
        change={(preferredLanguages) => set({ preferredLanguages })}
        name={ownName}
        detail={(id) => (coverageOf(id) === 'full' ? '' : t(COVERAGE[coverageOf(id)]))}
        onAdd={() => add(true)}
      />
      <Section>
        <Toggle
          label={t('loginLanguage')}
          isOn={s.applyLanguageToLoginWindow}
          onIsOnChange={(applyLanguageToLoginWindow) => set({ applyLanguageToLoginWindow })}
        />
      </Section>
      <Section>
        <Stack gapPx={3} align="center">
          <Text tone="secondary" size={12}>
            {formatSystemDate(s, now, { dateStyle: 'full' }) +
              '  ' +
              formatSystemTime(s, now, { seconds: true })}
          </Text>
          <Text tone="secondary" size={12}>
            {[
              formatSystemDate(s, now),
              currency && formatSystemNumber(s, 12345.67, { style: 'currency', currency }),
              formatSystemNumber(s, 4567.89),
            ]
              .filter(Boolean)
              .join('    ')}
          </Text>
          <Text tone="secondary" size={12}>
            {[
              formatTemperature(s, 20),
              formatMeasurement(s, 100, 'distance'),
              formatMeasurement(s, 50, 'speed'),
            ].join('    ')}
          </Text>
        </Stack>
        <Choice
          label={t('region')}
          value={s.region}
          items={regions}
          name={(r) => names.of(r) ?? r}
          select={(region) => set({ region })}
        />
        <Choice
          label={t('calendar')}
          value={s.calendar}
          items={CALENDARS}
          name={(v) => calendars.of(v) ?? v}
          select={(calendar) => set({ calendar })}
        />
        <Choice
          radio
          label={t('temperature')}
          value={s.temperatureUnit}
          items={['celsius', 'fahrenheit'] as const}
          name={t}
          select={(temperatureUnit) => set({ temperatureUnit })}
        />
        <Choice
          radio
          label={t('units')}
          value={s.measurementSystem}
          items={['metric', 'us', 'uk'] as const}
          name={(v) => t(v === 'us' ? 'usUnits' : v === 'uk' ? 'ukUnits' : 'metric')}
          select={(measurementSystem) => set({ measurementSystem })}
        />
        <Choice
          label={t('firstDay')}
          value={String(s.firstDayOfWeek)}
          items={['1', '6', '7']}
          name={(v) =>
            new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(
              Date.UTC(2026, 0, 4 + Number(v)),
            )
          }
          select={(v) => set({ firstDayOfWeek: v === '1' ? 1 : v === '6' ? 6 : 7 })}
        />
        <Choice
          label={t('dateFormat')}
          value={s.dateFormat}
          items={DATES}
          name={(dateFormat) => formatSystemDate({ ...s, dateFormat }, now)}
          select={(dateFormat) => set({ dateFormat })}
        />
        <Choice
          label={t('numberFormat')}
          value={s.numberFormat}
          items={NUMBERS}
          name={(numberFormat) => formatSystemNumber({ ...s, numberFormat }, 1234567.89)}
          select={(numberFormat) => set({ numberFormat })}
        />
      </Section>
    </>
  );
}
