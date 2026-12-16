/* SPDX-License-Identifier: Apache-2.0. */
import {
  colorToken,
  mixColor,
  parseColorInput,
  SolidMaterial,
  type BorderSpec,
  type ColorValue,
  type ShadowSpec,
  type UiStyleSpec,
} from '@kgx/ir';
import type { AgendaEventStatus } from './types.js';

export const AGENDA_TIME_COLUMN_WIDTH = 64;
export const AGENDA_EVENT_GAP = 2;

export function resolveEventAccent(color?: string | ColorValue): ColorValue {
  return parseColorInput(color, colorToken('accent'));
}

export function selectionRing(color: ColorValue): readonly ShadowSpec[] {
  return [{ offsetX: 0, offsetY: 0, blurRadius: 0, spreadRadius: 2, color }];
}

export function focusRingShadow(): readonly ShadowSpec[] {
  return [
    { offsetX: 0, offsetY: 0, blurRadius: 0, spreadRadius: 2, color: colorToken('focusRing') },
  ];
}

export function resolveTimedEventSurface(options: {
  readonly color?: string | ColorValue;
  readonly status: AgendaEventStatus;
  readonly isPast: boolean;
  readonly isSelected: boolean;
  readonly isHovered: boolean;
  readonly isDragging: boolean;
  readonly isResizing: boolean;
  readonly isFocused: boolean;
}): {
  readonly material: SolidMaterial;
  readonly border: BorderSpec;
  readonly shadows?: readonly ShadowSpec[];
  readonly titleColor: ColorValue;
  readonly accentColor: ColorValue;
  readonly opacity: number;
} {
  const accent = resolveEventAccent(options.color);
  const mutedAccent =
    options.isPast && !options.isSelected ? mixColor(accent, colorToken('surface'), 0.35) : accent;

  let baseBg: ColorValue = mixColor(colorToken('surfaceElevated'), accent, 0.22);
  let border: BorderSpec = {
    width: 1,
    style: 'solid',
    color: mixColor(colorToken('border'), mutedAccent, 0.38),
  };
  let titleColor: ColorValue = colorToken('textPrimary');

  if (options.status === 'unconfirmed') {
    baseBg = mixColor(colorToken('surface'), accent, 0.08);
    border = { width: 1, style: 'dashed', color: mutedAccent };
    titleColor = accent;
  } else if (options.status === 'declined') {
    baseBg = colorToken('surface');
    border = { width: 1, style: 'solid', color: mixColor(colorToken('border'), mutedAccent, 0.45) };
    titleColor = colorToken('textMuted');
  }

  if (options.isHovered) {
    baseBg = mixColor(baseBg, accent, 0.14);
  }

  let shadows: readonly ShadowSpec[] | undefined;
  if (options.isDragging) {
    shadows = [{ offsetX: 0, offsetY: 8, blurRadius: 20, color: colorToken('shadow', 0.24) }];
  } else if (options.isResizing || options.isSelected) {
    shadows = selectionRing(accent);
  } else if (options.isFocused) {
    shadows = focusRingShadow();
  }

  return {
    material: new SolidMaterial(baseBg),
    border,
    shadows,
    titleColor,
    accentColor: mutedAccent,
    opacity: options.isPast && !options.isSelected ? 0.72 : 1,
  };
}

function resolveSolidPillForeground(accent: ColorValue): ColorValue {
  if (accent.kind === 'token') {
    switch (accent.name) {
      case 'accent':
        return colorToken('accentForeground');
      case 'success':
        return colorToken('successForeground');
      case 'warning':
        return colorToken('warningForeground');
      case 'critical':
        return colorToken('criticalForeground');
      case 'info':
      default:
        return colorToken('infoForeground');
    }
  }
  return colorToken('infoForeground');
}

export function resolvePillEventSurface(options: {
  readonly kind: 'allDay' | 'monthSpanning' | 'monthCell';
  readonly color?: string | ColorValue;
  readonly status: AgendaEventStatus;
  readonly isPast: boolean;
  readonly isSelected: boolean;
}): {
  readonly style: UiStyleSpec;
  readonly textColor: ColorValue;
} {
  const accent = resolveEventAccent(options.color);
  const borderAccent =
    options.isPast && !options.isSelected ? mixColor(accent, colorToken('surface'), 0.35) : accent;
  const isSolid = options.kind !== 'monthCell';

  let bg: ColorValue = isSolid ? accent : mixColor(colorToken('surfaceElevated'), accent, 0.22);
  let border: BorderSpec | undefined;
  let textColor: ColorValue = isSolid
    ? resolveSolidPillForeground(accent)
    : colorToken('textPrimary');

  if (options.status === 'unconfirmed') {
    bg = mixColor(colorToken('surface'), accent, 0.08);
    border = { width: 1, style: 'dashed', color: borderAccent };
    textColor = accent;
  } else if (options.status === 'declined') {
    bg = colorToken('surface');
    border = {
      width: 1,
      style: 'solid',
      color: mixColor(colorToken('border'), borderAccent, 0.45),
    };
    textColor = colorToken('textMuted');
  }

  const hoverBg = mixColor(bg, accent, 0.14);

  return {
    textColor,
    style: {
      material: new SolidMaterial(bg),
      ...(border ? { border } : {}),
      ...(options.isSelected ? { shadows: selectionRing(accent) } : {}),
      opacity: options.isPast && !options.isSelected ? 0.72 : 1,
      states: {
        hover: { material: new SolidMaterial(hoverBg) },
        focus: { shadows: focusRingShadow() },
      },
    },
  };
}

export function weekendBackground(): SolidMaterial {
  return new SolidMaterial(mixColor(colorToken('surface'), colorToken('surfaceSecondary'), 0.4));
}
