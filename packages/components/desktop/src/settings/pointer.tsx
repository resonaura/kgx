/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Button, Picker, Row, Section, Slider, Toggle } from '@kgx/ui';
import { useTranslation } from '../locale/i18n.js';
import type { PageProps } from '../programs/settings.js';
import {
  MOUSE,
  POINTER_BUTTONS,
  TRACKPAD,
  TRACKPAD_SCROLL_METHODS,
  TRACKPAD_SECONDARY_CLICKS,
  type MouseWishes,
  type PointerButton,
  type TrackpadScrollMethod,
  type TrackpadSecondaryClick,
  type TrackpadWishes,
} from '../system/pointer.js';

const DOUBLE_CLICK_MIN = 200;
const DOUBLE_CLICK_MAX = 900;
const DOUBLE_CLICK_SUM = DOUBLE_CLICK_MIN + DOUBLE_CLICK_MAX;

const roundTo = (value: number, digits: number): number => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

const formatPercent = (factor: number): string => `${Math.round(factor * 100)}%`;

const formatSpeed = (speed: number): string => {
  const pct = Math.round(((speed + 1) / 2) * 100);
  return `${pct}%`;
};

const sameFields = <T extends object>(a: T, b: T): boolean =>
  (Object.keys(a) as (keyof T)[]).every((key) => a[key] === b[key]);

export function MousePage({ state, change }: PageProps): React.ReactElement {
  const t = useTranslation();
  const mouse = state.wishes.mouse;
  const set = (patch: Partial<MouseWishes>): void =>
    change({ wishes: { mouse: { ...mouse, ...patch } } });

  // Right = faster (shorter interval), left = slower (longer interval), matching macOS.
  const doubleClickSlider = Math.min(
    DOUBLE_CLICK_MAX,
    Math.max(DOUBLE_CLICK_MIN, DOUBLE_CLICK_SUM - mouse.doubleClickMs),
  );
  const modified = !sameFields(mouse, MOUSE);

  return (
    <>
      <Section header={t('pointAndClick')}>
        <Slider
          label={t('tracking')}
          min={-1}
          max={1}
          step={0.1}
          minLabel={t('slow')}
          maxLabel={t('fast')}
          valueLabel={formatSpeed(mouse.trackingSpeed)}
          value={mouse.trackingSpeed}
          onChange={(value) => set({ trackingSpeed: roundTo(value, 2) })}
        />
        <Slider
          label={t('doubleClickSpeed')}
          min={DOUBLE_CLICK_MIN}
          max={DOUBLE_CLICK_MAX}
          step={50}
          minLabel={t('slow')}
          maxLabel={t('fast')}
          valueLabel={`${mouse.doubleClickMs} ms`}
          value={doubleClickSlider}
          onChange={(value) => set({ doubleClickMs: Math.round(DOUBLE_CLICK_SUM - value) })}
        />
        <Toggle
          label={t('pointerAcceleration')}
          description={t('mouseAccelHint')}
          isOn={mouse.acceleration === 'adaptive'}
          onIsOnChange={(on) => set({ acceleration: on ? 'adaptive' : 'flat' })}
        />
        <Picker<PointerButton>
          label={t('primaryButton')}
          selection={mouse.primaryButton}
          options={POINTER_BUTTONS.map((value) => ({
            value,
            label: t(value === 'left' ? 'left' : 'right'),
          }))}
          onSelectionChange={(primaryButton) => set({ primaryButton })}
        />
        <Toggle
          label={t('middleClickEmulation')}
          description={t('middleClickHint')}
          isOn={mouse.middleClickEmulation}
          onIsOnChange={(middleClickEmulation) => set({ middleClickEmulation })}
        />
      </Section>

      <Section header={t('scrollingSection')} footer={t('mouseScrollHint')}>
        <Toggle
          label={t('natural')}
          description={t('mouseNaturalHint')}
          isOn={mouse.naturalScroll}
          onIsOnChange={(naturalScroll) => set({ naturalScroll })}
        />
        <Slider
          label={t('scrollingSpeed')}
          min={0.25}
          max={3}
          step={0.05}
          minLabel={t('slow')}
          maxLabel={t('fast')}
          valueLabel={formatPercent(mouse.scrollingSpeed)}
          value={mouse.scrollingSpeed}
          onChange={(value) => set({ scrollingSpeed: roundTo(value, 2) })}
        />
      </Section>

      {modified && (
        <Row justify="end">
          <Button size="sm" variant="ghost" onClick={() => change({ wishes: { mouse: MOUSE } })}>
            {t('resetDefaults')}
          </Button>
        </Row>
      )}
    </>
  );
}

export function TrackpadPage({ state, change }: PageProps): React.ReactElement {
  const t = useTranslation();
  const trackpad = state.wishes.trackpad;
  const set = (patch: Partial<TrackpadWishes>): void =>
    change({ wishes: { trackpad: { ...trackpad, ...patch } } });
  const modified = !sameFields(trackpad, TRACKPAD);

  return (
    <>
      <Section header={t('pointAndClick')}>
        <Slider
          label={t('tracking')}
          min={-1}
          max={1}
          step={0.1}
          minLabel={t('slow')}
          maxLabel={t('fast')}
          valueLabel={formatSpeed(trackpad.trackingSpeed)}
          value={trackpad.trackingSpeed}
          onChange={(value) => set({ trackingSpeed: roundTo(value, 2) })}
        />
        <Toggle
          label={t('click')}
          description={t('tapToClickHint')}
          isOn={trackpad.tapToClick}
          onIsOnChange={(tapToClick) => set({ tapToClick })}
        />
        <Toggle
          label={t('tapAndDrag')}
          description={t('tapAndDragHint')}
          isDisabled={!trackpad.tapToClick}
          isOn={trackpad.tapAndDrag}
          onIsOnChange={(tapAndDrag) => set({ tapAndDrag })}
        />
        <Toggle
          label={t('tapDragLock')}
          description={t('tapDragLockHint')}
          isDisabled={!trackpad.tapToClick || !trackpad.tapAndDrag}
          isOn={trackpad.tapDragLock}
          onIsOnChange={(tapDragLock) => set({ tapDragLock })}
        />
        <Picker<TrackpadSecondaryClick>
          label={t('secondaryClick')}
          selection={trackpad.secondaryClick}
          options={TRACKPAD_SECONDARY_CLICKS.map((value) => ({
            value,
            label: t(value === 'two-fingers' ? 'twoFingerClick' : 'bottomRightCorner'),
          }))}
          onSelectionChange={(secondaryClick) => set({ secondaryClick })}
        />
        <Toggle
          label={t('disableWhileTyping')}
          description={t('disableWhileTypingHint')}
          isOn={trackpad.disableWhileTyping}
          onIsOnChange={(disableWhileTyping) => set({ disableWhileTyping })}
        />
        <Toggle
          label={t('pointerAcceleration')}
          description={t('trackpadAccelHint')}
          isOn={trackpad.acceleration === 'adaptive'}
          onIsOnChange={(on) => set({ acceleration: on ? 'adaptive' : 'flat' })}
        />
        <Toggle
          label={t('swapPrimaryButton')}
          isOn={trackpad.swapPrimaryButton}
          onIsOnChange={(swapPrimaryButton) => set({ swapPrimaryButton })}
        />
      </Section>

      <Section header={t('scrollAndZoom')} footer={t('trackpadScrollHint')}>
        <Toggle
          label={t('natural')}
          description={t('trackpadNaturalHint')}
          isOn={trackpad.naturalScroll}
          onIsOnChange={(naturalScroll) => set({ naturalScroll })}
        />
        <Picker<TrackpadScrollMethod>
          label={t('scrollMethod')}
          selection={trackpad.scrollMethod}
          options={TRACKPAD_SCROLL_METHODS.map((value) => ({
            value,
            label: t(value === 'two-fingers' ? 'twoFingerScroll' : 'edgeScroll'),
          }))}
          onSelectionChange={(scrollMethod) => set({ scrollMethod })}
        />
        <Slider
          label={t('scrollingSpeed')}
          min={0.25}
          max={3}
          step={0.05}
          minLabel={t('slow')}
          maxLabel={t('fast')}
          valueLabel={formatPercent(trackpad.scrollingSpeed)}
          value={trackpad.scrollingSpeed}
          onChange={(value) => set({ scrollingSpeed: roundTo(value, 2) })}
        />
      </Section>

      {modified && (
        <Row justify="end">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => change({ wishes: { trackpad: TRACKPAD } })}
          >
            {t('resetDefaults')}
          </Button>
        </Row>
      )}
    </>
  );
}
