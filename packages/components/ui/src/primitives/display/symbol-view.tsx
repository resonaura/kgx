/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  mixColor,
  px,
  SolidMaterial,
  transparentColor,
  type ColorValue,
  type SemanticColorToken,
  type TransformSpec,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Box } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import type { IconSource } from '../icons/types.js';
import { normalizeSystemIcon } from '../layout/style-context.js';

export type SymbolEffectType =
  'none' | 'bounce' | 'pulse' | 'wiggle' | 'breathe' | 'rotate' | 'variableColor';

export type SymbolRenderingMode = 'monochrome' | 'hierarchical' | 'palette' | 'multicolor';

export interface SymbolViewProps {
  readonly systemName: IconSource;
  readonly size?: number;
  readonly strokeWidth?: number;
  readonly color?: ColorValue | SemanticColorToken;
  readonly secondaryColor?: ColorValue | SemanticColorToken;
  readonly renderingMode?: SymbolRenderingMode;
  readonly effect?: SymbolEffectType;
  readonly isActive?: boolean;
  readonly trigger?: unknown;
  readonly label?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}

function toColorValue(c: ColorValue | SemanticColorToken | undefined): ColorValue | undefined {
  if (c === undefined) return undefined;
  return typeof c === 'string' ? colorToken(c) : c;
}

/**
 * Symbolic animated icon view over `KgxIcon`, supporting `renderingMode`
 * (`monochrome`, `hierarchical`, `palette`, `multicolor`) and `effect` animations
 * while honoring `reducedMotion`.
 */
export function SymbolView({
  systemName,
  size = 20,
  strokeWidth = 1.85,
  color,
  secondaryColor,
  renderingMode = 'monochrome',
  effect = 'none',
  isActive = true,
  trigger,
  label,
  className,
  style,
}: SymbolViewProps): React.ReactElement {
  const { viewport } = useKgxUi();
  const [step, setStep] = React.useState(0);
  const [discreteActive, setDiscreteActive] = React.useState(false);

  const isDiscrete = effect === 'bounce' || effect === 'wiggle';
  const prevTriggerRef = React.useRef(trigger);

  React.useEffect(() => {
    if (viewport.reducedMotion || effect === 'none') {
      setStep(0);
      setDiscreteActive(false);
      return undefined;
    }

    if (isDiscrete) {
      if (trigger === undefined || trigger === prevTriggerRef.current) return undefined;
      prevTriggerRef.current = trigger;
      setDiscreteActive(true);
      setStep(1);
      const t1 = setTimeout(() => setStep(2), 130);
      const t2 = setTimeout(() => {
        setStep(0);
        setDiscreteActive(false);
      }, 300);
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
      };
    }

    if (!isActive) {
      setStep(0);
      return undefined;
    }

    const period = effect === 'rotate' ? 220 : 520;
    const timer = setInterval(() => {
      setStep((prev) => (prev + 1) % 8);
    }, period);
    return () => clearInterval(timer);
  }, [effect, isActive, isDiscrete, trigger, viewport.reducedMotion]);

  const resolvedPrimary =
    toColorValue(color) ??
    (renderingMode === 'multicolor' ? colorToken('accent') : colorToken('textPrimary'));
  const resolvedSecondary =
    toColorValue(secondaryColor) ??
    (renderingMode === 'multicolor' ? colorToken('info') : resolvedPrimary);

  let transform: TransformSpec | undefined;
  let opacity = 1;

  if (!viewport.reducedMotion && effect !== 'none') {
    switch (effect) {
      case 'bounce':
        if (discreteActive) {
          transform = step === 1 ? { translateY: -4, scale: 1.18 } : { translateY: 1, scale: 0.94 };
        }
        break;
      case 'wiggle':
        if (discreteActive) {
          transform = step === 1 ? { rotateDeg: -14, scale: 1.08 } : { rotateDeg: 14, scale: 1.08 };
        }
        break;
      case 'pulse':
        if (isActive) {
          opacity = step % 2 === 0 ? 1 : 0.42;
        }
        break;
      case 'breathe':
        if (isActive) {
          const wide = step % 2 === 1;
          transform = { scale: wide ? 1.12 : 0.94 };
          opacity = wide ? 1 : 0.78;
        }
        break;
      case 'rotate':
        if (isActive) {
          transform = { rotateDeg: step * 45 };
        }
        break;
      case 'variableColor':
        if (isActive) {
          opacity = step % 3 === 0 ? 1 : step % 3 === 1 ? 0.68 : 0.45;
        }
        break;
      default:
        break;
    }
  }

  const activeColor =
    effect === 'variableColor' && !viewport.reducedMotion && isActive && step % 2 === 1
      ? resolvedSecondary
      : resolvedPrimary;

  const badgeSize = Math.round(size * 1.7);
  const showContainer =
    renderingMode === 'hierarchical' ||
    renderingMode === 'palette' ||
    renderingMode === 'multicolor';

  return (
    <Box
      className={className}
      dataKind="symbol-view"
      dataAttrs={{
        'rendering-mode': renderingMode,
        effect,
      }}
      style={composeStyles(
        {
          layout: {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            ...(showContainer ? { width: px(badgeSize), height: px(badgeSize) } : {}),
          },
          ...(showContainer
            ? {
                material: new SolidMaterial(
                  mixColor(
                    transparentColor,
                    renderingMode === 'hierarchical' ? resolvedPrimary : resolvedSecondary,
                    renderingMode === 'hierarchical' ? 0.14 : 0.18,
                  ),
                ),
                corners: corners(Math.round(badgeSize * 0.28), 'superellipse', 1.2),
                ...(renderingMode === 'palette'
                  ? {
                      border: {
                        width: 1,
                        style: 'solid',
                        color: mixColor(transparentColor, resolvedSecondary, 0.4),
                      },
                    }
                  : {}),
              }
            : {}),
          opacity,
          transform,
          transitionMs: effect === 'rotate' ? 210 : 180,
        },
        style,
      )}
    >
      <KgxIcon
        icon={normalizeSystemIcon(systemName)}
        size={size}
        strokeWidth={strokeWidth}
        color={activeColor}
        label={label}
      />
    </Box>
  );
}
