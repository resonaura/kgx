/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { corners, insets, pct, px } from '@kgx/ir';
import {
  Box,
  Button,
  Canvas,
  ColorPicker,
  Input,
  KgxIcon,
  Slider,
  Text,
  Toggle,
  ScrollView,
} from '@kgx/ui';
import type { Triple } from '../../../core/color/matrix.js';
import { hslToRgb, toHex } from '../../../core/color/spaces.js';
import { useTranslation } from '../../../locale/i18n.js';
import { filterPixels, isBuiltIn, type ColorFilter } from '../../filters/filter.js';
import { useFilters } from '../../filters/select.js';
import type { ColorSession } from '../session.js';
import { Branch, Leaf, LINE, PILE, Side, useLook } from './parts.js';

const HUES = 36;
const LIGHTS = 12;
const HIGH = 132;

/** All hues from dark to light and the greys below them, before the filter or after it. */
function Chart({
  filter,
  width,
  label,
}: {
  readonly filter: ColorFilter | null;
  readonly width: number;
  readonly label: string;
}): React.ReactElement {
  const pixels = React.useMemo(() => {
    const made = new Uint8Array(HUES * (LIGHTS + 1) * 4);
    for (let row = 0; row <= LIGHTS; row += 1)
      for (let column = 0; column < HUES; column += 1) {
        const color =
          row === LIGHTS
            ? hslToRgb([0, 0, column / (HUES - 1)])
            : hslToRgb([(column / HUES) * 360, 0.85, 0.94 - (row / LIGHTS) * 0.88]);
        made.set([...color.map((one) => Math.round(one * 255)), 255], (row * HUES + column) * 4);
      }
    if (filter) filterPixels(made, filter);
    return made;
  }, [filter]);
  const draw = React.useCallback(
    (ctx: CanvasRenderingContext2D) => {
      const [wide, high] = [width / HUES, HIGH / (LIGHTS + 1)];
      for (let at = 0; at < pixels.length; at += 4) {
        const place = at / 4;
        ctx.fillStyle = `rgb(${pixels[at]} ${pixels[at + 1]} ${pixels[at + 2]})`;
        ctx.fillRect(
          (place % HUES) * wide,
          Math.floor(place / HUES) * high,
          wide + 0.6,
          high + 0.6,
        );
      }
    },
    [pixels, width],
  );
  return (
    <Box style={{ layout: { ...PILE, gap: px(5) } }}>
      <Box
        role="img"
        ariaLabel={label}
        style={{
          layout: { width: px(width), height: px(HIGH), overflow: 'hidden' },
          corners: corners(12, 'superellipse', 1.4),
        }}
      >
        <Canvas width={width} height={HIGH} onDraw={draw} />
      </Box>
      <Text size={11} tone="muted" style={{ typography: { align: 'center' } }}>
        {label}
      </Text>
    </Box>
  );
}

const PICTURES = { longest: 1024, quality: 0.5 } as const;
const GREY: Triple = [0.5, 0.5, 0.5];

function Editor({
  session,
  filter,
  width,
}: {
  readonly session: ColorSession;
  readonly filter: ColorFilter;
  readonly width: number;
}): React.ReactElement {
  const t = useTranslation();
  const { nameOf } = useFilters(session.filters);
  const locked = isBuiltIn(filter);
  const { filters } = session;
  const change = (patch: Partial<Omit<ColorFilter, 'id'>>): void =>
    filters.change(filter.id, patch);
  const { tint, strength, light, pictures } = filter;
  const body = width - 36;
  const two = body >= 420;
  const wide = two ? (body - 12) / 2 : body;
  return (
    <ScrollView
      style={{ layout: { width: px(width), height: pct(100), padding: insets(4, 18, 20, 18) } }}
    >
      <Box style={{ layout: { ...PILE, gap: px(14), width: pct(100) } }}>
        {locked ? (
          <Text size={17} weight={700}>
            {nameOf(filter)}
          </Text>
        ) : (
          <Input
            fullWidth
            aria-label={t('Name')}
            value={filter.name}
            onChange={(name) => change({ name })}
          />
        )}
        <Box
          style={{ layout: { display: 'flex', direction: two ? 'row' : 'column', gap: px(12) } }}
        >
          <Chart filter={null} width={wide} label={t('Original')} />
          <Chart filter={filter} width={wide} label={t('With the Filter')} />
        </Box>
        {locked ? (
          <Text size={12} tone="secondary">
            {t('This filter comes with the system. Duplicate it to change it.')}
          </Text>
        ) : (
          <>
            <Box style={{ layout: { ...LINE, gap: px(10), justifyContent: 'between' } }}>
              <Toggle
                label={t('One Tone')}
                isOn={tint !== null}
                onIsOnChange={(on) => change({ tint: on ? GREY : null })}
              />
              {tint && (
                <ColorPicker
                  value={toHex(tint)}
                  onChange={(next) => {
                    const rgb = next.toFormat('rgb');
                    change({
                      tint: [
                        rgb.getChannelValue('red') / 255,
                        rgb.getChannelValue('green') / 255,
                        rgb.getChannelValue('blue') / 255,
                      ],
                    });
                  }}
                />
              )}
            </Box>
            {tint && (
              <Slider
                label={t('Strength')}
                valueLabel={`${Math.round(strength * 100)} %`}
                min={0}
                max={100}
                step={1}
                value={strength * 100}
                onChange={(value) => change({ strength: value / 100 })}
              />
            )}
            <Slider
              label={t('Lightness')}
              valueLabel={`${Math.round(light * 100)} %`}
              min={-100}
              max={100}
              step={1}
              value={light * 100}
              onChange={(value) => change({ light: value / 100 })}
            />
            <Toggle
              label={t('Make Pictures Smaller')}
              isOn={pictures !== null}
              onIsOnChange={(on) => change({ pictures: on ? PICTURES : null })}
            />
            {pictures && (
              <>
                <Slider
                  label={t('Longest Side')}
                  valueLabel={`${pictures.longest} px`}
                  min={256}
                  max={4096}
                  step={128}
                  value={pictures.longest}
                  onChange={(value) =>
                    change({ pictures: { ...pictures, longest: Math.round(value) } })
                  }
                />
                <Slider
                  label={t('Quality')}
                  valueLabel={`${Math.round(pictures.quality * 100)} %`}
                  min={5}
                  max={100}
                  step={1}
                  value={pictures.quality * 100}
                  onChange={(value) => change({ pictures: { ...pictures, quality: value / 100 } })}
                />
              </>
            )}
          </>
        )}
        <Text size={12} tone="secondary">
          {t('Viewer offers the filters when it exports, and every program when it prints.')}
        </Text>
        {session.host.filter && (
          <Box style={{ layout: { display: 'flex', direction: 'row' } }}>
            <Button onClick={() => session.attempt(() => session.applyTo(filter))}>
              {t('Apply to a File…')}
            </Button>
          </Box>
        )}
      </Box>
    </ScrollView>
  );
}

/** Filters for documents and pictures: those of the system, and the person's own. */
export function Filters({
  session,
  width,
}: {
  readonly session: ColorSession;
  readonly width: number;
}): React.ReactElement {
  const t = useTranslation();
  const look = useLook(session);
  const { all, nameOf } = useFilters(session.filters);
  const chosen = all.find(({ id }) => id === look.filter) ?? all[0];
  const side = Math.min(230, Math.round(width * 0.36));
  const add = (from?: ColorFilter): void =>
    session.set({
      filter: session.filters.add(
        from ? t('{name} copy', { name: nameOf(from) }) : t('New Filter'),
        from,
      ),
    });
  const group = (label: string, own: readonly ColorFilter[]) =>
    own.length > 0 && (
      <Branch label={label} open toggle={() => undefined}>
        {own.map((one) => (
          <Leaf
            key={one.id}
            label={nameOf(one)}
            on={one.id === chosen?.id}
            select={() => session.set({ filter: one.id })}
          />
        ))}
      </Branch>
    );
  return (
    <Box
      style={{ layout: { display: 'flex', direction: 'row', width: pct(100), height: pct(100) } }}
    >
      <Side
        width={side}
        label={t('Filters')}
        foot={
          <>
            <Button size="sm" aria-label={t('New Filter')} onClick={() => add()}>
              <KgxIcon name="plus" size={14} />
            </Button>
            <Button
              size="sm"
              aria-label={t('Delete Filter')}
              disabled={!chosen || isBuiltIn(chosen)}
              onClick={() => chosen && session.filters.remove(chosen.id)}
            >
              <KgxIcon name="minus" size={14} />
            </Button>
            <Button size="sm" disabled={!chosen} onClick={() => add(chosen)}>
              {t('Duplicate')}
            </Button>
          </>
        }
      >
        {group(t('System'), all.filter(isBuiltIn))}
        {group(
          t('User'),
          all.filter((one) => !isBuiltIn(one)),
        )}
      </Side>
      {chosen && <Editor key={chosen.id} session={session} filter={chosen} width={width - side} />}
    </Box>
  );
}
