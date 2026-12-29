/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, Button, Input, KgxIcon, Pressable, ScrollView, Select, Slider, Text } from '@kgx/ui';
import type { Triple } from '../../../core/color/matrix.js';
import { labToXyz, xyzToRgb } from '../../../core/color/spaces.js';
import { INTENTS, type Intent } from '../../../core/icc/transform.js';
import { useTranslation } from '../../../locale/i18n.js';
import { CHANNELS_OF, hexOf, MODELS, shown, valuesOfHex, type Model } from '../model/convert.js';
import { INTENT_NAMES, MODEL_NAMES } from '../names.js';
import type { ColorSession, Side } from '../session.js';
import { LINE, PILE, useColors, useLook } from './parts.js';

/** A colour as this screen shows it. */
export function swatchOf(lab: Triple | null) {
  const [r, g, b] = lab ? xyzToRgb('srgb', labToXyz(lab)) : [0, 0, 0];
  const part = (one: number): number => Math.round(Math.min(1, Math.max(0, one)) * 255);
  return rgba(part(r), part(g), part(b), lab ? 1 : 0);
}

function Swatch({ lab, label }: { readonly lab: Triple | null; readonly label: string }) {
  return (
    <Box
      role="img"
      ariaLabel={label}
      style={{
        layout: { width: pct(100), height: px(64), flexShrink: 0 },
        corners: corners(12, 'superellipse', 1.4),
        material: new SolidMaterial(swatchOf(lab)),
        border: { width: 1, color: colorToken('border') },
      }}
    />
  );
}

/** A number that is written: it counts from its first letter, and is put right when one leaves. */
function Field({
  label,
  value,
  onChange,
  width,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange?: (text: string) => void;
  readonly width: number;
}): React.ReactElement {
  const [text, setText] = React.useState<string | null>(null);
  return (
    <Box style={{ layout: { width: px(width), flexShrink: 0 } }}>
      <Input
        fullWidth
        aria-label={label}
        value={text ?? value}
        readOnly={!onChange}
        onChange={(next) => {
          setText(next);
          onChange?.(next);
        }}
        onBlur={() => setText(null)}
        onSubmit={() => setText(null)}
      />
    </Box>
  );
}

function Half({
  session,
  title,
  side,
  set,
  children,
  width,
}: {
  readonly session: ColorSession;
  readonly title: string;
  readonly side: Side;
  readonly set: (patch: Partial<Side>) => void;
  readonly children: React.ReactNode;
  readonly width: number;
}): React.ReactElement {
  const t = useTranslation();
  const profiles = session.fitting(side);
  const profile = session.profileOf(side);
  return (
    <Box
      role="group"
      ariaLabel={title}
      style={{ layout: { ...PILE, gap: px(10), width: px(width) } }}
    >
      <Box style={{ layout: { ...LINE, gap: px(8), width: pct(100) } }}>
        <Select<Model>
          size="sm"
          aria-label={title}
          value={side.model}
          items={MODELS.map((value) => ({ value, label: MODEL_NAMES[value] }))}
          onChange={(model) => set({ model })}
        />
        <Box style={{ layout: { flexGrow: 1, width: px(0) } }}>
          {profiles.length > 0 ? (
            <Select<string>
              size="sm"
              fullWidth
              aria-label={t('Profile')}
              value={profile?.id ?? null}
              items={profiles.map(({ id, name }) => ({ value: id, label: name }))}
              onChange={(next) => set({ profile: next })}
            />
          ) : (
            <Text size={12} tone="muted">
              D50
            </Text>
          )}
        </Box>
      </Box>
      {children}
    </Box>
  );
}

/** What a colour of one space is in another. */
export function Calculator({
  session,
  width,
}: {
  readonly session: ColorSession;
  readonly width: number;
}): React.ReactElement {
  const t = useTranslation();
  const { from, to, values, intent, trouble } = useLook(session);
  useColors(session);
  const { lab, converted, distance } = session;
  const body = width - 36;
  const two = body >= 560;
  const half = two ? (body - 56) / 2 : body;
  const channels = CHANNELS_OF[from.model];
  const copied = (): string =>
    !converted
      ? ''
      : to.model === 'hex'
        ? hexOf(converted.values)
        : CHANNELS_OF[to.model].map((one, at) => shown(converted.values[at] ?? 0, one)).join(', ');
  return (
    <ScrollView
      style={{ layout: { width: pct(100), height: pct(100), padding: insets(4, 18, 20, 18) } }}
    >
      <Box style={{ layout: { ...PILE, gap: px(16), width: pct(100) } }}>
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: two ? 'row' : 'column',
              gap: px(12),
              width: pct(100),
              alignItems: two ? 'start' : 'center',
            },
          }}
        >
          <Half
            session={session}
            title={t('From')}
            side={from}
            set={(patch) => session.setFrom(patch)}
            width={half}
          >
            <Swatch lab={lab} label={t('Color')} />
            {from.model === 'hex' ? (
              <Field
                label="Hex"
                width={half}
                value={hexOf(values)}
                onChange={(text) => {
                  const next = valuesOfHex(text);
                  if (next) session.set({ values: next });
                }}
              />
            ) : (
              channels.map((one, at) => (
                <Box key={one.name} style={{ layout: { ...LINE, gap: px(8), width: pct(100) } }}>
                  <Box style={{ layout: { flexGrow: 1, width: px(0) } }}>
                    <Slider
                      label={one.name}
                      min={one.least}
                      max={one.most}
                      step={one.places === 0 ? 1 : 0.1}
                      value={values[at] ?? 0}
                      onChange={(value) => session.setValue(at, value)}
                    />
                  </Box>
                  <Field
                    label={one.name}
                    width={74}
                    value={shown(values[at] ?? 0, one)}
                    onChange={(text) => {
                      if (text.trim() !== '') session.setValue(at, Number(text.replace(',', '.')));
                    }}
                  />
                </Box>
              ))
            )}
            {session.port.pick && (
              <Box style={{ layout: { display: 'flex', direction: 'row' } }}>
                <Button size="sm" onClick={() => session.attempt(() => session.pick())}>
                  {t('Pick a Color from the Screen')}
                </Button>
              </Box>
            )}
          </Half>
          <Pressable
            ariaLabel={t('Swap')}
            title={t('Swap')}
            onActivate={() => session.swap()}
            style={{
              layout: {
                ...LINE,
                justifyContent: 'center',
                width: px(32),
                height: px(32),
                flexShrink: 0,
              },
              corners: corners(16, 'round'),
              states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
            }}
          >
            <KgxIcon name={two ? 'chevron-right' : 'chevron-down'} size={17} />
          </Pressable>
          <Half
            session={session}
            title={t('To')}
            side={to}
            set={(patch) => session.set({ to: { ...to, ...patch } })}
            width={half}
          >
            <Swatch lab={converted && session.back} label={t('Result')} />
            {!converted && (
              <Text size={12} tone="muted">
                {t('This profile cannot be used in this way.')}
              </Text>
            )}
            {converted && to.model === 'hex' && (
              <Text size={20} weight={600} style={{ typography: { fontFamily: 'mono' } }}>
                {hexOf(converted.values)}
              </Text>
            )}
            {converted &&
              to.model !== 'hex' &&
              CHANNELS_OF[to.model].map((one, at) => (
                <Box key={one.name} style={{ layout: { ...LINE, gap: px(10), height: px(28) } }}>
                  <Text size={13} tone="secondary" style={{ layout: { width: px(28) } }}>
                    {one.name}
                  </Text>
                  <Text size={17} weight={600} style={{ typography: { tabularNums: true } }}>
                    {shown(converted.values[at] ?? 0, one)}
                  </Text>
                </Box>
              ))}
            {converted?.outside && (
              <Text size={12} tone="critical">
                {t('This space does not have the color. The nearest one is shown.')}
              </Text>
            )}
            {distance !== null && (
              <Text size={12} tone="muted" style={{ typography: { tabularNums: true } }}>
                {`ΔE ${distance.toFixed(2)}`}
              </Text>
            )}
            {converted && (
              <Box style={{ layout: { display: 'flex', direction: 'row' } }}>
                <Button size="sm" onClick={() => session.host.copy(copied())}>
                  {t('Copy')}
                </Button>
              </Box>
            )}
          </Half>
        </Box>
        <Box style={{ layout: { ...LINE, gap: px(10) } }}>
          <Text size={12} tone="secondary">
            {t('Rendering Intent')}
          </Text>
          <Select<Intent>
            size="sm"
            aria-label={t('Rendering Intent')}
            value={intent}
            items={INTENTS.map((value) => ({ value, label: t(INTENT_NAMES[value]) }))}
            onChange={(next) => session.set({ intent: next })}
          />
        </Box>
        {trouble !== null && typeof trouble === 'string' && (
          <Text size={12} tone="critical" role="status">
            {trouble}
          </Text>
        )}
      </Box>
    </ScrollView>
  );
}
