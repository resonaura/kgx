/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import {
  Button,
  EmojiPanel,
  FontSpecimen,
  FontWaterfall,
  GlyphRepertoire,
  Heading,
  KgxBadge,
  KgxIcon,
  Pressable,
  Row,
  SCRIPT_SAMPLES,
  Stack,
  Text,
  Toggle,
} from '@kgx/ui';
import type { FontRoles } from '../../core/fonts.js';
import type { FontsDetailTab, FontsSession } from './session.js';
import type { FontFamilyRecord } from './types.js';
import { useTranslation, useLocalize } from '../../locale/i18n.js';
import type { Message } from '../../locale/messages.js';
import { phrase } from '../../locale/phrase.js';

const CHOSEN: Readonly<Record<keyof FontRoles, Message>> = {
  ui: 'The interface is in “{name}” now.',
  mono: 'Monospaced text is in “{name}” now.',
  emoji: 'Emoji are in “{name}” now.',
};
export { GoogleCatalogView } from './google.js';

const DETAIL_TABS: readonly { readonly id: FontsDetailTab; readonly label: string }[] = [
  { id: 'sample', label: 'Sample' },
  { id: 'waterfall', label: 'Waterfall' },
  { id: 'repertoire', label: 'Repertoire' },
  { id: 'info', label: 'Info' },
];

export function FontDetailView({
  font,
  roles,
  session,
  detailTab,
  specimenSize,
  sampleText,
}: {
  readonly font: FontFamilyRecord;
  readonly roles: FontRoles;
  readonly session: FontsSession;
  readonly detailTab: FontsDetailTab;
  readonly specimenSize: number;
  readonly sampleText: string;
}): React.ReactElement {
  const localize = useLocalize();
  const t = useTranslation();
  const isUi = roles.ui === font.family;
  const isMono = roles.mono === font.family;
  const isEmoji = roles.emoji === font.family;
  const canSetEmoji = font.isEmoji === true || font.category === 'emoji';
  const canSetMono = font.category === 'mono';

  const applyRole = (role: keyof FontRoles): void => {
    void session.host.setRole(role, font.family).then(
      () => session.notify(phrase(CHOSEN[role], { name: font.family })),
      (err: unknown) => session.notify(String(err)),
    );
  };

  return (
    <Stack gapPx={16} style={{ layout: { width: pct(100), padding: insets(8, 22, 24, 22) } }}>
      {/* Hero header */}
      <Row align="center" justify="between" gapPx={12} wrap>
        <Stack gapPx={4}>
          <Row align="center" gapPx={8} wrap>
            <Heading level={2} size={24} style={{ typography: { fontFamilyName: font.family } }}>
              {font.family}
            </Heading>
            {isUi && <KgxBadge label={t('System UI')} tone="accent" />}
            {isMono && <KgxBadge label={t('System Mono')} tone="accent" />}
            {isEmoji && <KgxBadge label={t('Active Emoji')} tone="success" />}
            {font.isVariable && <KgxBadge label={t('Variable')} />}
          </Row>
          <Text size={12.5} tone="secondary">
            {font.designer} ·{' '}
            {font.faces.length === 1
              ? t('1 style')
              : t('{count} styles', { count: font.faces.length })}{' '}
            · {font.scripts.map((script) => localize(script)).join(', ')}
          </Text>
        </Stack>

        <Row align="center" gapPx={8} wrap>
          {canSetEmoji ? (
            <Button
              size="sm"
              variant={isEmoji ? 'plain' : 'filled'}
              disabled={isEmoji}
              onPress={() => applyRole('emoji')}
            >
              {isEmoji ? t('Active Emoji Font') : t('Use as System Emoji')}
            </Button>
          ) : canSetMono ? (
            <Button
              size="sm"
              variant={isMono ? 'plain' : 'filled'}
              disabled={isMono}
              onPress={() => applyRole('mono')}
            >
              {isMono ? t('Active Mono Font') : t('Use as System Mono')}
            </Button>
          ) : (
            <Button
              size="sm"
              variant={isUi ? 'plain' : 'filled'}
              disabled={isUi}
              onPress={() => applyRole('ui')}
            >
              {isUi ? t('Active System Font') : t('Use as System UI')}
            </Button>
          )}
          {font.source !== 'system' && (
            <Button
              size="sm"
              variant="plain"
              icon={<KgxIcon name="trash" size={13} />}
              onPress={() => {
                void session.host.uninstall(font.id).then(() => {
                  session.select(null);
                  session.notify(phrase('Removed “{name}”.', { name: font.family }));
                });
              }}
            >
              {t('Remove')}
            </Button>
          )}
        </Row>
      </Row>

      {/* Sub-view tabs + enable toggle */}
      <Row align="center" justify="between" gapPx={12} wrap>
        <Row
          align="center"
          gapPx={3}
          style={{
            layout: { padding: insets(3) },
            corners: corners(10, 'round'),
            material: new SolidMaterial(colorToken('segmentTrack')),
          }}
        >
          {DETAIL_TABS.map((tab) => {
            const active = detailTab === tab.id;
            return (
              <Pressable
                key={tab.id}
                ariaPressed={active}
                onActivate={() => session.setDetailTab(tab.id)}
                style={{
                  layout: { padding: insets(5, 12) },
                  corners: corners(8, 'round'),
                  material: new SolidMaterial(
                    active ? colorToken('segmentThumb') : transparentColor,
                  ),
                }}
              >
                <Text
                  size={12.5}
                  weight={active ? 600 : 400}
                  tone={active ? 'primary' : 'secondary'}
                >
                  {localize(tab.label)}
                </Text>
              </Pressable>
            );
          })}
        </Row>

        {font.source !== 'system' && (
          <Toggle
            label={font.enabled ? t('Enabled') : t('Disabled')}
            isOn={font.enabled}
            onIsOnChange={(next) => void session.host.setEnabled(font.id, next)}
          />
        )}
      </Row>

      {/* Tab content */}
      {detailTab === 'sample' && (
        <Stack gapPx={12}>
          <FontSpecimen
            fontFamily={font.family}
            fontSize={specimenSize}
            onFontSizeChange={(s) => session.setSpecimenSize(s)}
            text={canSetEmoji ? '😀🥳🚀🌈🔥✨🦊🍣🏔️🎸🇺🇦🇨🇦🇯🇵' : sampleText}
            onTextChange={(t) => session.setSampleText(t)}
          />
          <Row align="center" gapPx={6} wrap>
            {SCRIPT_SAMPLES.map((sample) => (
              <Pressable
                key={sample.id}
                onActivate={() => session.setSampleText(sample.text)}
                style={{
                  layout: { padding: insets(4, 10) },
                  corners: corners(999, 'round'),
                  material: new SolidMaterial(colorToken('controlFill')),
                  states: {
                    hover: { material: new SolidMaterial(colorToken('controlFillHover')) },
                  },
                }}
              >
                <Text size={11.5} tone="secondary">
                  {localize(sample.label)}
                </Text>
              </Pressable>
            ))}
          </Row>
        </Stack>
      )}

      {detailTab === 'waterfall' && (
        <FontWaterfall
          fontFamily={font.family}
          text={canSetEmoji ? '😀 🥳 🚀 🌈 🔥 ✨ 🦊 🍣 🇺🇦 🇨🇦 🇯🇵' : sampleText}
        />
      )}

      {detailTab === 'repertoire' && (
        <GlyphRepertoire
          fontFamily={font.family}
          defaultBlock={canSetEmoji ? 'emoji' : 'latin'}
          onCopyGlyph={session.host.copy}
          height={320}
        />
      )}

      {detailTab === 'info' && (
        <Stack
          gapPx={10}
          style={{
            layout: { padding: insets(16) },
            corners: corners(16, 'superellipse', 1.4),
            material: new SolidMaterial(colorToken('surfaceSecondary')),
            border: { width: 0.5, style: 'solid', color: colorToken('borderSubtle') },
          }}
        >
          {[
            ['Family', font.family],
            ['Category', localize(font.category)],
            ['Designer / Foundry', localize(font.designer)],
            ['License', localize(font.license)],
            ['Version', font.version ?? '1.0'],
            [
              'Source',
              font.source === 'system'
                ? t('Bundled System Font')
                : font.source === 'google'
                  ? 'Google Fonts'
                  : t('User Installed'),
            ],
            ['Scripts', font.scripts.map((script) => localize(script)).join(', ')],
            ...(font.tables && font.tables.length > 0
              ? [['OpenType Tables', font.tables.join(', ')]]
              : []),
            ...(font.path ? [['Location', font.path]] : []),
          ].map(([k, v]) => (
            <Row key={k} align="center" justify="between" gapPx={12}>
              <Text size={12.5} tone="muted">
                {localize(k)}
              </Text>
              <Text size={12.5} weight={500}>
                {v}
              </Text>
            </Row>
          ))}
          <Stack gapPx={6} style={{ layout: { padding: insets(8, 0, 0, 0) } }}>
            <Text size={11.5} weight={600} tone="muted" style={{ typography: { uppercase: true } }}>
              {t('Styles ({count})', { count: font.faces.length })}
            </Text>
            <Row gapPx={6} wrap>
              {font.faces.map((face) => (
                <KgxBadge key={`${face.weight}-${face.style}`} label={face.label} />
              ))}
            </Row>
          </Stack>
        </Stack>
      )}
    </Stack>
  );
}

/** Dedicated Emoji Studio view: switch/install system emoji font + live EmojiPanel tester. */
export function EmojiStudioView({
  families,
  roles,
  session,
}: {
  readonly families: readonly FontFamilyRecord[];
  readonly roles: FontRoles;
  readonly session: FontsSession;
}): React.ReactElement {
  const t = useTranslation();
  const emojiFonts = families.filter((f) => f.isEmoji || f.category === 'emoji');
  const [copied, setCopied] = React.useState<string | null>(null);

  return (
    <Stack gapPx={18} style={{ layout: { width: pct(100), padding: insets(8, 22, 24, 22) } }}>
      <Row
        align="center"
        justify="between"
        gapPx={12}
        wrap
        style={{
          layout: { padding: insets(16) },
          corners: corners(16, 'superellipse', 1.4),
          material: new SolidMaterial(colorToken('surfaceSecondary')),
          border: { width: 0.5, style: 'solid', color: colorToken('borderSubtle') },
        }}
      >
        <Stack gapPx={4} style={{ layout: { flexGrow: 1, minWidth: px(220) } }}>
          <Row align="center" gapPx={8}>
            <Text fontFamily="emoji" size={24} style={{ typography: { lineHeight: 1 } }}>
              🥳
            </Text>
            <Heading level={3} size={17}>
              {t('System Emoji Font')}
            </Heading>
            <KgxBadge label={roles.emoji} tone="accent" />
          </Row>
          <Text size={12.5} tone="secondary">
            {t(
              'Default uses Fluent Emoji (Modern) with automatic Twemoji fallback for country flags and missing glyphs. Install any custom color emoji font (e.g. Apple Color Emoji .ttc or Noto Color Emoji .ttf) to override system-wide on both Linux and Web.',
            )}
          </Text>
        </Stack>
        <Row align="center" gapPx={8}>
          <Button
            size="sm"
            variant="filled"
            icon={<KgxIcon name="upload" size={13} />}
            onPress={() => void session.installFromPicker(true)}
          >
            {t('Install Emoji Font…')}
          </Button>
          {roles.emoji !== 'Yuzu Color Emoji' && (
            <Button
              size="sm"
              variant="glass"
              onPress={() => void session.host.setRole('emoji', 'Yuzu Color Emoji')}
            >
              {t('Restore Default')}
            </Button>
          )}
        </Row>
      </Row>

      <Row align="start" gapPx={18} wrap>
        {/* Installed Emoji fonts list */}
        <Stack gapPx={8} style={{ layout: { flexGrow: 1, minWidth: px(260) } }}>
          <Text size={11.5} weight={600} tone="muted" style={{ typography: { uppercase: true } }}>
            {t('Installed Emoji Fonts ({count})', { count: emojiFonts.length })}
          </Text>
          {emojiFonts.map((font) => {
            const active = roles.emoji === font.family;
            return (
              <Row
                key={font.id}
                align="center"
                justify="between"
                gapPx={12}
                style={{
                  layout: { padding: insets(12, 14) },
                  corners: corners(14, 'superellipse', 1.4),
                  material: new SolidMaterial(
                    active ? colorToken('selectionHighlight') : colorToken('surfaceSecondary'),
                  ),
                  border: {
                    width: 0.5,
                    style: 'solid',
                    color: active ? colorToken('accent') : colorToken('borderSubtle'),
                  },
                }}
              >
                <Stack gapPx={3} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
                  <Row align="center" gapPx={8}>
                    <Text size={14} weight={600}>
                      {font.family}
                    </Text>
                    {active && <KgxBadge label={t('Active')} tone="success" />}
                  </Row>
                  <Text
                    fontFamilyName={font.family}
                    size={18}
                    style={{ typography: { lineHeight: 1.2 } }}
                  >
                    😀 🥳 🚀 🔥 🌈 🦊 🇺🇦 🇨🇦 🇯🇵
                  </Text>
                  <Text size={11.5} tone="muted">
                    {font.designer}
                  </Text>
                </Stack>
                <Row gapPx={6} align="center">
                  {!active && (
                    <Button
                      size="sm"
                      variant="glass"
                      onPress={() => void session.host.setRole('emoji', font.family)}
                    >
                      {t('Activate')}
                    </Button>
                  )}
                  {font.source !== 'system' && (
                    <Button
                      size="sm"
                      variant="plain"
                      icon={<KgxIcon name="trash" size={12} />}
                      onPress={() => void session.host.uninstall(font.id)}
                    />
                  )}
                </Row>
              </Row>
            );
          })}
        </Stack>

        {/* Live Emoji Picker Tester */}
        <Stack gapPx={8}>
          <Row align="center" justify="between">
            <Text size={11.5} weight={600} tone="muted" style={{ typography: { uppercase: true } }}>
              {t('Emoji Picker Preview')}
            </Text>
            {copied && (
              <Text size={11.5} tone="accent">
                {t('Copied {text}', { text: copied })}
              </Text>
            )}
          </Row>
          <EmojiPanel
            emojiFontFamily={roles.emoji}
            onSelect={(emoji) => {
              session.host.copy?.(emoji);
              setCopied(emoji);
            }}
          />
        </Stack>
      </Row>
    </Stack>
  );
}
