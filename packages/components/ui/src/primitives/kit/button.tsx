/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  mixColor,
  pct,
  px,
  rgba,
  transparentColor,
  type ColorValue,
} from '@kgx/ir';
import { SolidMaterial } from '@kgx/ir';
import type { UiStyleSpec } from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import {
  CONTROL_SIZES,
  createControlGlassMaterial,
  parseColorInput,
  type ControlSize,
} from '../../tokens/controls.js';
import { useKgxUi } from '../context.js';
import { Box, Pressable, Text } from '../elements.js';
import { GlassRim } from '../glass-rim.js';
import { KgxSpinner } from '../spinner.js';
import { ButtonGroupContext, useControlSize } from './controllable.js';
import { useInteractivePress } from './press.js';
import { createSpring } from './spring.js';
import { groupRoot, groupSurface } from './button/context.js';
import { inkOn } from './button/contrast.js';
import { resolveButtonVariant, type ButtonVariant } from './button/variants.js';
import { ForegroundContext, useStableForegroundColor } from '../text/foreground.js';
import { designButton } from '../../design/button.js';
import { DecorationLayer } from '../../design/layer.js';

export interface ButtonRenderState {
  readonly isPressed: boolean;
  readonly isHovered: boolean;
  readonly isFocused: boolean;
  readonly isFocusVisible: boolean;
  readonly isDisabled: boolean;
  readonly isPending: boolean;
}

export interface ButtonProps {
  readonly deviceAction?: import('../../controls/haptics.js').DeviceHapticAction;
  readonly ref?: React.Ref<unknown>;
  readonly fullWidth?: boolean;
  readonly id?: string;
  /** Leading glyph; when `children` is omitted, renders a circular icon-only button. */
  readonly icon?: React.ReactNode;
  readonly variant?: ButtonVariant;
  readonly destructive?: boolean;
  readonly tint?: string | ColorValue;
  readonly loading?: boolean;
  readonly isPending?: boolean;
  readonly disabled?: boolean;
  readonly isDisabled?: boolean;
  readonly isIconOnly?: boolean;
  readonly size?: ControlSize;
  readonly type?: 'button' | 'submit' | 'reset';
  readonly form?: string;
  readonly title?: string;
  readonly 'aria-label'?: string;
  readonly 'aria-pressed'?: boolean;
  readonly 'aria-expanded'?: boolean;
  readonly 'aria-controls'?: string;
  readonly 'aria-haspopup'?: 'menu' | 'listbox' | 'tree' | 'grid' | 'dialog' | boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onClick?: () => void;
  readonly onPress?: () => void;
  readonly render?: (props: ButtonProps, state: ButtonRenderState) => React.ReactElement;
  readonly children?: React.ReactNode | ((state: ButtonRenderState) => React.ReactNode);
}

/**
 * Plain, Liquid Glass or accent-filled capsule button with spring-morphing
 * loading spinner, pointer radial sheen, and elastic drag pull.
 */
export function Button(props: ButtonProps): React.ReactElement {
  const {
    deviceAction,
    ref,
    fullWidth = false,
    id,
    icon: rawIcon,
    variant: rawVariant = 'plain',
    destructive: rawDestructive = false,
    tint,
    loading: rawLoading = false,
    isPending,
    disabled: rawDisabled = false,
    isDisabled,
    isIconOnly = false,
    size: explicitSize,
    type = 'button',
    form,
    title,
    'aria-label': ariaLabel,
    'aria-pressed': ariaPressed,
    'aria-expanded': ariaExpanded,
    'aria-controls': ariaControls,
    'aria-haspopup': ariaHasPopup,
    className,
    style,
    onClick,
    onPress,
    render,
    children: rawChildren,
  } = props;
  const resolvedVariant = resolveButtonVariant(rawVariant, rawDestructive);
  const variant = resolvedVariant.baseVariant;
  const destructive = resolvedVariant.destructive;
  const loading = isPending ?? rawLoading;
  const disabled = isDisabled ?? rawDisabled;
  const [focused, setFocused] = React.useState(false);
  const ctx = useKgxUi();
  const grouping = React.useContext(ButtonGroupContext);
  const grouped = Boolean(grouping);
  const groupLayout = typeof grouping === 'object' ? grouping : undefined;
  const resolvedSize = useControlSize(explicitSize, 'lg');
  const dim = CONTROL_SIZES[resolvedSize];
  const [interaction, setInteraction] = React.useState<'rest' | 'hover' | 'pressed'>('rest');
  const renderState: ButtonRenderState = {
    isPressed: interaction === 'pressed',
    isHovered: interaction === 'hover',
    isFocused: focused,
    isFocusVisible: focused,
    isDisabled: disabled,
    isPending: loading,
  };
  const resolvedChildNode =
    typeof rawChildren === 'function' ? rawChildren(renderState) : rawChildren;
  const icon = isIconOnly ? (rawIcon ?? resolvedChildNode) : rawIcon;
  const children = isIconOnly ? undefined : resolvedChildNode;
  const slides = icon == null && children != null;
  const iconOnly = isIconOnly || (icon != null && children == null);

  const [spinMode, setSpinMode] = React.useState<'in' | 'out' | null>(loading ? 'in' : null);
  const [spinAmount, setSpinAmount] = React.useState(loading ? 1 : 0);

  if (loading && spinMode !== 'in') setSpinMode('in');
  else if (!loading && spinMode === 'in') setSpinMode(slides ? 'out' : null);

  const reducedRef = React.useRef(ctx.viewport.reducedMotion);
  reducedRef.current = ctx.viewport.reducedMotion;

  React.useEffect(() => {
    if (!spinMode) {
      setSpinAmount(0);
      return undefined;
    }
    const target = spinMode === 'in' ? 1 : 0;
    const spring = createSpring(
      spinMode === 'in' ? 0 : 1,
      600,
      46,
      (val) => {
        const clamped = Math.max(0, Math.min(1, val));
        setSpinAmount(Number(clamped.toFixed(3)));
        if (spinMode === 'out' && clamped <= 0.02) {
          setSpinMode((cur) => (cur === 'out' ? null : cur));
        }
      },
      () => reducedRef.current,
    );
    spring.set(target);
    return () => spring.stop();
  }, [spinMode]);

  const press = useInteractivePress({
    active: !disabled && !loading && !groupLayout,
    disabled: disabled || loading,
    reducedMotion: ctx.viewport.reducedMotion,
    pressedScale: 0.96,
  });

  const resolvedTint =
    tint !== undefined
      ? parseColorInput(tint, ctx.theme.color('controlAccent'))
      : destructive
        ? colorToken('critical')
        : undefined;

  const filledLook = variant === 'filled' || destructive;
  const plain = variant === 'plain' && !filledLook;
  React.useEffect(() => {
    if (disabled || loading) setInteraction('rest');
  }, [disabled, loading]);
  const fillBase: ColorValue =
    variant === 'filled'
      ? (resolvedTint ?? colorToken('controlAccent'))
      : destructive
        ? mixColor(transparentColor, resolvedTint ?? colorToken('critical'), 0.86)
        : colorToken('glassField');

  const hoverFill = mixColor(fillBase, rgba(255, 255, 255, 1), 0.12);
  const pressedFill = mixColor(fillBase, rgba(0, 0, 0, 1), 0.15);
  const currentFill =
    disabled || loading
      ? fillBase
      : interaction === 'pressed'
        ? pressedFill
        : interaction === 'hover'
          ? hoverFill
          : fillBase;
  const labelColor = filledLook
    ? inkOn(currentFill, ctx.theme, fillBase)
    : (resolvedTint ?? colorToken('textPrimary'));

  const surfaceMaterial = React.useMemo(
    () =>
      plain
        ? new SolidMaterial(
            grouped
              ? transparentColor
              : ctx.viewport.reducedTransparency
                ? ctx.theme.color('controlFill')
                : mixColor(transparentColor, ctx.theme.color('textPrimary'), 0.1),
          )
        : filledLook
          ? new SolidMaterial(fillBase)
          : createControlGlassMaterial(
              ctx.theme,
              ctx.liquidGlass,
              ctx.viewport.reducedTransparency,
            ),
    [
      ctx.liquidGlass,
      ctx.theme,
      ctx.viewport.reducedTransparency,
      fillBase,
      filledLook,
      grouped,
      plain,
    ],
  );

  const kitSkin: UiStyleSpec = {
    layout: {
      position: 'relative',
      display: 'inline-flex',
      direction: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: px(8),
      height: px(dim.height),
      minHeight: px(dim.height),
      flexShrink: 0,
      ...(fullWidth ? { width: pct(100) } : {}),
      ...(iconOnly
        ? { width: px(dim.height), padding: insets(0) }
        : { padding: insets(0, dim.padX, 0, icon != null ? dim.padX - 4 : dim.padX) }),
      overflow: 'hidden',
    },
    material: surfaceMaterial,
    corners: corners(999, 'round'),
    border: {
      width: plain ? 0 : 0.5,
      style: 'solid',
      color: colorToken('materialEdge'),
    },
    typography: {
      fontFamily: 'sans',
      size: dim.fontSize,
      weight: 500,
      lineHeight: 1.2,
      whiteSpace: 'nowrap',
      color: labelColor,
    },
    opacity: disabled ? 0.35 : 1,
    cursor: disabled || loading ? 'default' : 'pointer',
    selectNone: true,
    transitionMs: 160,
    states:
      disabled || loading
        ? undefined
        : {
            hover: plain
              ? {
                  material: new SolidMaterial(
                    mixColor(transparentColor, ctx.theme.color('textPrimary'), 0.07),
                  ),
                }
              : filledLook
                ? {
                    material: new SolidMaterial(hoverFill),
                  }
                : {
                    material: style?.material ?? surfaceMaterial,
                  },
            pressed: filledLook
              ? {
                  material: new SolidMaterial(pressedFill),
                }
              : undefined,
            focus: {
              border: { width: 2, style: 'solid', color: colorToken('focusRing') },
            },
          },
  };
  const designed = ctx.design
    ? designButton({
        design: ctx.design,
        ui: ctx.theme,
        variant,
        size: resolvedSize,
        destructive,
        tint: resolvedTint,
        fullWidth,
        iconOnly,
        inactive: disabled || loading,
        disabled,
        kitSkin,
        grouped,
        kitRim:
          !filledLook && !(plain && grouped) && !ctx.viewport.reducedTransparency
            ? { preset: 'pill', radiusPx: Math.round(dim.height / 2), opacity: plain ? 0.42 : 0.6 }
            : null,
      })
    : undefined;
  const ink = useStableForegroundColor(designed ? designed.labelColor : labelColor) ?? labelColor;

  const leadingNode = spinMode ? (
    <Box
      ariaHidden
      style={{
        layout: {
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          ...(slides ? { margin: insets(0, Math.round((spinAmount - 1) * 20), 0, 0) } : {}),
        },
        opacity: spinAmount,
        transform: { scale: Number((0.5 + 0.5 * spinAmount).toFixed(3)) },
        pointerEvents: 'none',
      }}
    >
      <KgxSpinner size="sm" color={ink} />
    </Box>
  ) : icon ? (
    <Box
      ariaHidden
      style={{
        layout: {
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: px(20),
          height: px(20),
          flexShrink: 0,
        },
        typography: { color: ink },
        pointerEvents: 'none',
        ...designed?.leading,
      }}
    >
      {icon}
    </Box>
  ) : null;

  if (render) return render(props, renderState);

  return (
    <Box
      motionLayer={press.motionLayer}
      motionLayerRef={press.motionLayerRef}
      style={composeStyles(
        {
          layout: {
            display: 'inline-flex',
            position: 'relative',
            flexShrink: 0,
            ...(fullWidth ? { width: pct(100) } : {}),
          },
        },
        designed?.root,
        groupRoot(groupLayout),
      )}
      onLayout={press.onLayout}
      onPointerDownEvent={press.onPointerDownEvent}
      onPointerMoveEvent={press.onPointerMoveEvent}
      onPointerUpEvent={press.onPointerUpEvent}
      onPointerCancel={press.onPointerCancel}
    >
      <Pressable
        deviceAction={deviceAction}
        pressableRef={ref}
        id={id}
        type={type}
        form={form}
        title={title}
        ariaLabel={ariaLabel}
        ariaPressed={ariaPressed}
        ariaExpanded={ariaExpanded}
        ariaControls={ariaControls}
        ariaHasPopup={ariaHasPopup}
        ariaBusy={loading || undefined}
        disabled={disabled || loading}
        className={className}
        dataKind="button"
        dataVariant={variant}
        onKeyDown={press.onKeyDown}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setInteraction('rest');
          press.onBlur();
          press.onPressEnd();
        }}
        onPointerEnter={() =>
          setInteraction((current) => (current === 'pressed' ? current : 'hover'))
        }
        onPointerLeave={() => {
          setInteraction('rest');
          press.onPressEnd();
        }}
        onPointerDown={() => {
          setInteraction('pressed');
          press.onPressStart();
        }}
        onPointerUp={() => {
          setInteraction('hover');
          press.onPressEnd();
        }}
        onActivate={() => {
          if (loading || disabled) return;
          onClick?.();
          onPress?.();
        }}
        style={groupSurface(
          composeStyles(
            designed ? designed.surface : kitSkin,
            resolvedVariant.overrideStyle,
            style,
          ),
          groupLayout,
        )}
      >
        <ForegroundContext.Provider value={ink}>
          {leadingNode}
          {typeof children === 'string' || typeof children === 'number' ? (
            <Text
              style={
                designed
                  ? composeStyles(
                      {
                        typography: {
                          ...designed.surface.typography,
                          color: ink,
                        },
                        pointerEvents: 'none',
                      },
                      designed.label,
                    )
                  : {
                      typography: {
                        size: dim.fontSize,
                        weight: 500,
                        lineHeight: 1.2,
                        whiteSpace: 'nowrap',
                        color: labelColor,
                      },
                      pointerEvents: 'none',
                    }
              }
            >
              {children}
            </Text>
          ) : (
            children
          )}
        </ForegroundContext.Provider>
        {designed ? (
          <DecorationLayer decoration={designed.decoration} />
        ) : (
          !filledLook &&
          !(plain && grouped) &&
          !ctx.viewport.reducedTransparency && (
            <GlassRim
              preset="pill"
              radiusPx={Math.round(dim.height / 2)}
              opacity={plain ? 0.42 : 0.6}
            />
          )
        )}
      </Pressable>
    </Box>
  );
}
