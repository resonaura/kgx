/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  GradientMaterial,
  insets,
  px,
  type SemanticColorToken,
} from '@kgx/ir';
import { Box, KgxIcon, Pressable, Row, Section, Stack, Text, type SemanticIconName } from '@kgx/ui';
import { say, SPOKEN, translate, useTranslation } from '../locale/i18n.js';

export const groups = [
  ['Wi-Fi', 'Bluetooth', 'Network', 'Battery'],
  ['General', 'Accessibility', 'Appearance', 'Dock', 'Displays', 'Menu Bar', 'Search', 'Wallpaper'],
  ['Notifications', 'Sound', 'Focus'],
  ['Lock Screen', 'Privacy', 'Biometrics', 'Users & Groups'],
  ['Internet Accounts', 'Apple Integration'],
  ['Keyboard', 'Mouse', 'Trackpad'],
] as const;
export const general = [
  ['About', 'Software Update', 'Storage'],
  ['Nearby & Casting', 'Date & Time', 'Language & Region', 'Login Items & Extensions'],
  ['Transfer or Reset'],
] as const;
export const nested = [
  'Glass',
  'Windows',
  'Caret',
  'input',
  'clockOptions',
  'batteryOptions',
  'clockAppearance',
  'screenSaver',
] as const;
/** Opened from the picture of the person, above the list. */
export const alone = ['Account'] as const;
export const routes = [...groups.flat(), ...general.flat(), ...nested, ...alone];
export type Route = (typeof routes)[number];
export const isRoute = (id: string): id is Route => routes.some((r) => r === id);
export function parent(id: string) {
  if (general.flat().some((v) => v === id)) return 'General';
  if (id === 'clockAppearance' || id === 'screenSaver') return 'Wallpaper';
  if (id === 'batteryOptions' || id === 'clockOptions') return 'Menu Bar';
  if (id === 'Glass') return 'Appearance';
  if (id === 'input') return 'Keyboard';
  return id;
}
type TileIcon = readonly [SemanticIconName | (string & {}), SemanticColorToken];
const icons: Record<Route, TileIcon> = {
  'Wi-Fi': ['wifi', 'hueBlue'],
  Bluetooth: ['bluetooth', 'hueBlue'],
  Network: ['network', 'hueBlue'],
  Battery: ['flame', 'hueGreen'],
  General: ['settings', 'textMuted'],
  Accessibility: ['user', 'hueBlue'],
  Appearance: ['palette', 'textSecondary'],
  Dock: ['layout-grid', 'hueBlue'],
  Displays: ['monitor', 'hueCyan'],
  'Menu Bar': ['sliders', 'textMuted'],
  Search: ['search', 'hueBlue'],
  Wallpaper: ['image', 'hueTeal'],
  Notifications: ['bell', 'hueRed'],
  Sound: ['volume-2', 'hueRed'],
  Focus: ['moon', 'hueViolet'],
  'Lock Screen': ['lock', 'textMuted'],
  Privacy: ['shield-check', 'hueBlue'],
  Biometrics: ['unlock', 'hueRose'],
  'Users & Groups': ['users', 'textMuted'],
  'Internet Accounts': ['mail', 'hueBlue'],
  'Apple Integration': ['link', 'hueViolet'],
  Account: ['user', 'hueBlue'],
  Keyboard: ['keyboard', 'textMuted'],
  Mouse: ['mouse', 'textMuted'],
  Trackpad: ['touchpad', 'textMuted'],
  About: ['laptop', 'textMuted'],
  'Software Update': ['refresh', 'hueBlue'],
  Storage: ['hard-drive', 'textMuted'],
  'Nearby & Casting': ['radio', 'hueBlue'],
  'Date & Time': ['clock', 'hueBlue'],
  'Language & Region': ['globe', 'hueBlue'],
  'Login Items & Extensions': ['layers', 'textMuted'],
  'Transfer or Reset': ['arrow-left', 'textMuted'],
  Glass: ['layers', 'hueCyan'],
  Windows: ['app-window', 'hueBlue'],
  Caret: ['pencil', 'hueViolet'],
  input: ['keyboard', 'textMuted'],
  clockOptions: ['clock', 'textMuted'],
  batteryOptions: ['flame', 'hueGreen'],
  clockAppearance: ['clock', 'hueTeal'],
  screenSaver: ['image', 'hueBlue'],
};
const synonyms: Partial<Record<Route, string>> = {
  'Nearby & Casting':
    'airdrop handoff airplay receiver cast uxplay airshow приёмник повтор экрана трансляция',
  'Date & Time':
    'time zone timezone vancouver ntp 12h 24h 24-hour часовой пояс ванкувер часы время сервер формат',
  'Language & Region':
    'temperature celsius fahrenheit region measurement units metric imperial currency calendar date number language locale week язык регион единицы измерения температура цельсий фаренгейт календарь валюта неделя числа',
  'Users & Groups':
    'avatar profile password emoji user picture аватар пароль фото эмодзи имя профиль',
  'Internet Accounts': 'mail email imap jmap почта аккаунт учётная запись',
  Account: 'profile name password avatar picture аккаунт профиль имя пароль аватар',
  'Apple Integration':
    'airplay airpods beats find my icloud apple tv homepod continuity shared clipboard rapport hardware validation anisette эпл аирплей наушники локатор буфер обмена',
  Focus:
    'do not disturb dnd work sleep personal statuskit shortcuts qr webhook silence notifications фокус не беспокоить работа сон',
  Biometrics: 'fingerprint face unlock отпечаток лицо биометрия камера',
  input: 'keyboard layout раскладка клавиатура',
  clockOptions: 'clock time am pm seconds часы секунды',
  batteryOptions: 'percentage percent проценты заряд',
  clockAppearance: 'clock font tint depth часы шрифт цвет глубина',
  Appearance: 'liquid glass жидкое стекло размытие light dark accent светлое тёмное акцент цвет',
  Accessibility:
    'color filters invert daltonism grayscale colour blind дальтонизм фильтры инверсия reduce transparency motion contrast движение прозрачность контраст',
  Search: 'spotlight',
  'Lock Screen': 'login hint sleep password message вход пароль подсказка сон сообщение',
  Dock: 'widgets size magnification hot corners reveal виджеты размер увеличение горячие углы',
  Displays:
    'monitor arrange main screen resolution монитор основной расположение разрешение night shift warm brightness ночной режим тёплые цвета яркость',
  'Login Items & Extensions': 'autostart startup автозапуск автозагрузка',
  Sound: 'whisper transcription speech voice memos audio output volume микрофон звук виспер транскрипция расшифровка речь',
  Privacy: 'camera security камера безопасность',
  'Software Update':
    'software update os kernel drivers firmware fwupd nixos upgrade обновление ядро драйверы прошивка',
  Mouse:
    'mouse scroll wheel scrolling natural invert inverted speed tracking acceleration flat sensitivity pointer left handed primary button middle click double click мышь мышка прокрутка скролл колёсико инверсия естественная скорость указатель ускорение чувствительность левша кнопка',
  Trackpad:
    'trackpad touchpad tap click drag lock two fingers edge scroll natural scrolling palm rejection disable while typing acceleration speed secondary click трекпад тачпад касание нажатие перетаскивание прокрутка скролл естественная скорость жесты ладонь ускорение',
};
const normalize = (s: string) => s.toLocaleLowerCase().replaceAll('ё', 'е').replace(/[‑–-]/g, ' ');
export function matches(id: Route, q: string, languages: readonly string[] = []) {
  const terms = normalize(
    [...SPOKEN.map((language) => translate(language, id)), say(languages, id), synonyms[id]].join(
      ' ',
    ),
  );
  return normalize(q.trim())
    .split(/\s+/)
    .every((part) => terms.includes(part));
}
export function Tile({ id, icon, size = 20 }: { id?: Route; icon?: TileIcon; size?: number }) {
  const [name, tone] = icon ?? icons[id ?? 'General'];
  return (
    <Box
      style={{
        layout: {
          width: px(size),
          height: px(size),
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        },
        corners: corners(size * 0.27, 'superellipse'),
        glassRim: { preset: 'control' },
        material: new GradientMaterial(
          [
            { offset: 0, color: colorToken(tone) },
            { offset: 1, color: colorToken(tone, 0.72) },
          ],
          175,
        ),
      }}
    >
      <KgxIcon name={name} color={colorToken('infoForeground')} size={size * 0.72} />
    </Box>
  );
}
/** A row that opens something: another page, or a sheet. */
export function LinkRow({
  id,
  icon,
  label,
  value,
  onActivate,
}: {
  readonly id?: Route;
  readonly icon?: TileIcon;
  /** The name of the page, when it is not given. */
  readonly label?: string;
  readonly value?: string;
  readonly onActivate: () => void;
}) {
  const t = useTranslation();
  const name = label ?? (id === undefined ? '' : t(id));
  return (
    <Pressable
      ariaLabel={name}
      onActivate={onActivate}
      style={{ layout: { padding: insets(6, 0) } }}
    >
      <Row gapPx={10}>
        <Tile id={id} icon={icon} size={23} />
        <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
          <Text size={13}>{name}</Text>
        </Box>
        {value !== undefined && (
          <Text size={13} tone="secondary" style={{ typography: { truncate: true } }}>
            {value}
          </Text>
        )}
        <KgxIcon name="chevron-right" size={14} color={colorToken('textMuted')} />
      </Row>
    </Pressable>
  );
}
export const NavRow = ({ id, go }: { id: Route; go: (id: string) => void }) => (
  <LinkRow id={id} onActivate={() => go(id)} />
);
export function General({ go }: { go: (id: string) => void }) {
  const t = useTranslation();
  return (
    <>
      <Section>
        <Stack align="center" gapPx={7} paddingPx={10}>
          <Tile id="General" size={48} />
          <Text size={21} weight={700}>
            {t('General')}
          </Text>
          <Text size={13} tone="secondary" style={{ typography: { align: 'center' } }}>
            {t('summary')}
          </Text>
        </Stack>
      </Section>
      {general.map((g) => (
        <Section key={g[0]}>
          {g.map((id) => (
            <NavRow id={id} key={id} go={go} />
          ))}
        </Section>
      ))}
    </>
  );
}
