/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Box, Grid, Pressable, Row, Stack, Text } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { Button } from '../kit/button.js';
import { useControllable } from '../kit/controllable.js';
import { Modal } from '../kit/modal.js';
import {
  buildMonthCells,
  CalendarDate,
  formatMonthHeading,
  getWeekdayLabels,
  isDateOutOfBounds,
  parseDateOptional,
  today,
  type DateValue,
} from '../date/model.js';
import { useSay } from '../provider/language.js';

export type EditModeState = 'inactive' | 'active';

interface EditModeCtx {
  readonly mode: EditModeState;
  readonly toggle: () => void;
  readonly setMode: (next: EditModeState) => void;
}

const EditModeContext = React.createContext<EditModeCtx | null>(null);

export function useEditMode(): EditModeCtx {
  const ctx = React.useContext(EditModeContext);
  const [fallback, setFallback] = React.useState<EditModeState>('inactive');
  return (
    ctx ?? {
      mode: fallback,
      setMode: setFallback,
      toggle: () => setFallback((m) => (m === 'active' ? 'inactive' : 'active')),
    }
  );
}

/** Provides shared `'inactive' | 'active'` edit mode state for lists and views. */
export function EditModeProvider({
  mode: controlled,
  defaultMode = 'inactive',
  onModeChange,
  children,
}: {
  readonly mode?: EditModeState;
  readonly defaultMode?: EditModeState;
  readonly onModeChange?: (mode: EditModeState) => void;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const [mode, setMode] = useControllable<EditModeState>(controlled, defaultMode, onModeChange);
  const value = React.useMemo<EditModeCtx>(
    () => ({
      mode,
      setMode,
      toggle: () => setMode(mode === 'active' ? 'inactive' : 'active'),
    }),
    [mode, setMode],
  );
  return <EditModeContext.Provider value={value}>{children}</EditModeContext.Provider>;
}

/** Standard toggle button switching containing `EditModeProvider` between Edit and Done. */
export function EditButton({
  editLabel: ownEditLabel,
  doneLabel: ownDoneLabel,
  onPress,
}: {
  readonly editLabel?: string;
  readonly doneLabel?: string;
  readonly onPress?: (next: EditModeState) => void;
}): React.ReactElement {
  const t = useSay();
  const editLabel = ownEditLabel ?? t('Edit');
  const doneLabel = ownDoneLabel ?? t('Done');
  const edit = useEditMode();
  const isEditing = edit.mode === 'active';
  return (
    <Button
      size="sm"
      variant={isEditing ? 'filled' : 'secondary'}
      onPress={() => {
        const next: EditModeState = isEditing ? 'inactive' : 'active';
        edit.setMode(next);
        onPress?.(next);
      }}
    >
      {isEditing ? doneLabel : editLabel}
    </Button>
  );
}

const RenameActionContext = React.createContext<(() => void) | null>(null);

/** Registers a contextual rename action invoked by descendant `RenameButton` controls. */
export function RenameActionProvider({
  onRename,
  children,
}: {
  readonly onRename: () => void;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return <RenameActionContext.Provider value={onRename}>{children}</RenameActionContext.Provider>;
}

/** Standard button triggering contextual rename mode. */
export function RenameButton({
  label: ownLabel,
  onRename,
}: {
  readonly label?: string;
  readonly onRename?: () => void;
}): React.ReactElement {
  const t = useSay();
  const label = ownLabel ?? t('Rename');
  const ctxAction = React.useContext(RenameActionContext);
  return (
    <Button
      size="sm"
      variant="secondary"
      icon={<KgxIcon name="wrench" size={14} />}
      onPress={() => (onRename ?? ctxAction)?.()}
    >
      {label}
    </Button>
  );
}

/** Clipboard paste control reading plain text via `navigator.clipboard` with safe fallback. */
export function PasteButton({
  label: ownLabel,
  fallbackText = '',
  onPaste,
}: {
  readonly label?: string;
  readonly fallbackText?: string;
  readonly onPaste: (text: string) => void;
}): React.ReactElement {
  const t = useSay();
  const label = ownLabel ?? t('Paste');
  const handlePaste = () => {
    const clip = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
    if (clip && typeof clip.readText === 'function') {
      void clip
        .readText()
        .then((text) => onPaste(text || fallbackText))
        .catch(() => onPaste(fallbackText));
      return;
    }
    onPaste(fallbackText);
  };
  return (
    <Button
      size="sm"
      variant="secondary"
      icon={<KgxIcon name="copy" size={14} />}
      onPress={handlePaste}
    >
      {label}
    </Button>
  );
}

/** Multi-date calendar picker allowing selection and deselection of multiple distinct dates. */
export function MultiDatePicker({
  label,
  values,
  defaultValues = [],
  minValue,
  maxValue,
  onChange,
  className,
  style,
}: {
  readonly label?: string;
  readonly values?: readonly DateValue[];
  readonly defaultValues?: readonly DateValue[];
  readonly minValue?: DateValue;
  readonly maxValue?: DateValue;
  readonly onChange?: (dates: readonly CalendarDate[]) => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const t = useSay();
  const [initialDates] = React.useState<readonly CalendarDate[]>(() =>
    defaultValues.map((d) => parseDateOptional(d)).filter((d): d is CalendarDate => d !== null),
  );
  const controlledDates = React.useMemo(
    () =>
      values
        ? values.map((d) => parseDateOptional(d)).filter((d): d is CalendarDate => d !== null)
        : undefined,
    [values],
  );
  const [selected, setSelected] = useControllable<readonly CalendarDate[]>(
    controlledDates,
    initialDates,
    onChange,
  );
  const anchor = selected[0] ?? today();
  const [focused, setFocused] = React.useState(
    () => new CalendarDate(anchor.year, anchor.month, 1),
  );
  const minD = parseDateOptional(minValue) ?? undefined;
  const maxD = parseDateOptional(maxValue) ?? undefined;
  const selectedKeys = React.useMemo(() => new Set(selected.map((d) => d.toString())), [selected]);
  const cells = React.useMemo(() => buildMonthCells(focused.year, focused.month, 'sun'), [focused]);
  const weekdays = React.useMemo(() => getWeekdayLabels('sun'), []);

  const shiftMonth = (delta: number) => {
    setFocused((f) => {
      const m = f.month + delta;
      if (m < 1) return new CalendarDate(f.year - 1, 12, 1);
      if (m > 12) return new CalendarDate(f.year + 1, 1, 1);
      return new CalendarDate(f.year, m, 1);
    });
  };

  const toggleDate = (date: CalendarDate) => {
    const key = date.toString();
    const next = selectedKeys.has(key)
      ? selected.filter((d) => d.toString() !== key)
      : [...selected, date].sort((a, b) => a.compare(b));
    setSelected(next);
  };

  return (
    <Stack
      gapPx={10}
      className={className}
      dataKind="multi-date-picker"
      style={composeStyles(
        {
          layout: { padding: insets(12), width: px(280) },
          material: new SolidMaterial(colorToken('surface')),
          border: { width: 1, style: 'solid', color: colorToken('border') },
          corners: corners(14, 'round'),
        },
        style,
      )}
    >
      {label ? (
        <Row justify="between" align="center">
          <Text size={13} weight={600}>
            {label}
          </Text>
          <Text size={12} tone="muted">
            {t('{count} selected', { count: selected.length })}
          </Text>
        </Row>
      ) : null}
      <Row justify="between" align="center">
        <Button
          size="sm"
          variant="ghost"
          aria-label={t('Previous month')}
          icon={<KgxIcon name="chevron-left" size={14} />}
          onPress={() => shiftMonth(-1)}
        />
        <Text size={13} weight={600}>
          {formatMonthHeading(focused.year, focused.month)}
        </Text>
        <Button
          size="sm"
          variant="ghost"
          aria-label={t('Next month')}
          icon={<KgxIcon name="chevron-right" size={14} />}
          onPress={() => shiftMonth(1)}
        />
      </Row>
      <Grid columns={7} gapPx={4}>
        {weekdays.map((day) => (
          <Text key={day} size={11} tone="muted" style={{ typography: { align: 'center' } }}>
            {day}
          </Text>
        ))}
        {cells.map((date) => {
          const key = date.toString();
          const active = selectedKeys.has(key);
          const disabled = isDateOutOfBounds(date, minD, maxD);
          const outside = date.month !== focused.month;
          return (
            <Pressable
              key={key}
              ariaLabel={key}
              disabled={disabled}
              onPress={() => toggleDate(date)}
              style={{
                layout: {
                  height: px(30),
                  alignItems: 'center',
                  justifyContent: 'center',
                },
                corners: corners(8, 'round'),
                material: new SolidMaterial(
                  active ? colorToken('accent') : colorToken('surface', 0),
                ),
                opacity: disabled ? 0.35 : outside ? 0.5 : 1,
                typography: {
                  size: 12,
                  weight: active ? 600 : 400,
                  color: active ? colorToken('accentForeground') : colorToken('textPrimary'),
                },
              }}
            >
              <Text size={12} weight={active ? 600 : 400}>
                {String(date.day)}
              </Text>
            </Pressable>
          );
        })}
      </Grid>
    </Stack>
  );
}

/** Full-viewport modal presentation covering the entire stage with a dismiss header. */
export function FullScreenCover({
  isPresented,
  onPresentedChange,
  title,
  children,
}: {
  readonly isPresented: boolean;
  readonly onPresentedChange: (open: boolean) => void;
  readonly title?: string;
  readonly children?: React.ReactNode;
}): React.ReactElement | null {
  const t = useSay();
  if (!isPresented) return null;
  return (
    <Modal
      open={isPresented}
      title={title ?? t('Details')}
      onOpenChange={onPresentedChange}
      size="lg"
      footer={
        <Button size="sm" variant="secondary" onPress={() => onPresentedChange(false)}>
          {t('Done')}
        </Button>
      }
    >
      <Box style={{ layout: { minHeight: px(360), width: pct(100) } }}>{children}</Box>
    </Modal>
  );
}

/** Multi-phase declarative state animator cycling through ordered phases on trigger changes. */
export function PhaseAnimator<T>({
  phases,
  trigger,
  intervalMs = 450,
  children,
}: {
  readonly phases: readonly T[];
  readonly trigger?: unknown;
  readonly intervalMs?: number;
  readonly children: (phase: T, index: number) => React.ReactNode;
}): React.ReactElement | null {
  const ctx = useKgxUi();
  const [index, setIndex] = React.useState(0);

  React.useEffect(() => {
    if (phases.length <= 1 || ctx.viewport.reducedMotion) {
      setIndex(0);
      return;
    }
    if (trigger === undefined) {
      const id = setInterval(
        () => setIndex((i) => (i + 1) % phases.length),
        Math.max(60, intervalMs),
      );
      return () => clearInterval(id);
    }
    let step = 1;
    setIndex(1 % phases.length);
    const id = setInterval(
      () => {
        step += 1;
        if (step >= phases.length) {
          setIndex(0);
          clearInterval(id);
        } else {
          setIndex(step);
        }
      },
      Math.max(60, intervalMs),
    );
    return () => clearInterval(id);
  }, [phases.length, trigger, intervalMs, ctx.viewport.reducedMotion]);

  if (phases.length === 0) return null;
  const current = phases[index % phases.length]!;
  return <>{children(current, index % phases.length)}</>;
}

/** Keyframe value animator interpolating numeric properties through ordered keyframe snapshots. */
export function KeyframeAnimator<T extends Record<string, number>>({
  initialValue,
  keyframes,
  trigger,
  durationMs = 600,
  children,
}: {
  readonly initialValue: T;
  readonly keyframes: readonly T[];
  readonly trigger?: unknown;
  readonly durationMs?: number;
  readonly children: (value: T) => React.ReactNode;
}): React.ReactElement {
  const phases = React.useMemo<readonly T[]>(
    () => [initialValue, ...keyframes],
    [initialValue, keyframes],
  );
  const stepMs = Math.max(60, Math.round(durationMs / Math.max(1, phases.length)));
  return (
    <PhaseAnimator phases={phases} trigger={trigger} intervalMs={stepMs}>
      {(value) => children(value)}
    </PhaseAnimator>
  );
}
