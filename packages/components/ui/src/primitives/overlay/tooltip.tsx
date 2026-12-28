/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { resolveColorToCss } from '@kgx/host';
import { colorToken, corners, insets, px, type UiStyleSpec } from '@kgx/ir';
import { useRtl } from '../../adaptive/direction.js';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { useRetroLook } from '../../tokens/retro.js';
import { createGlassSurfaceMaterial } from '../../tokens/controls.js';
import { Box, Text, VectorGraphic } from '../elements.js';
import { GlassRim } from '../glass-rim.js';
import { useControllable } from '../kit/controllable.js';

export type TooltipPlacement = 'top' | 'bottom' | 'left' | 'right';

interface TooltipCtx {
  readonly id: string;
  readonly isOpen: boolean;
  readonly placement: TooltipPlacement;
  readonly offset: number;
  readonly showArrow: boolean;
  readonly isDisabled: boolean;
  readonly openSoon: () => void;
  readonly closeSoon: () => void;
  readonly closeNow: () => void;
}

const TooltipContext = React.createContext<TooltipCtx | null>(null);

export interface TooltipProps {
  readonly id?: string;
  readonly isOpen?: boolean;
  readonly defaultOpen?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly delay?: number;
  readonly closeDelay?: number;
  readonly placement?: TooltipPlacement;
  readonly offset?: number;
  readonly showArrow?: boolean;
  readonly isDisabled?: boolean;
  readonly shouldSkipAnimation?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function TooltipRoot({
  id: explicitId,
  isOpen: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  delay = 300,
  closeDelay = 120,
  placement = 'top',
  offset = 8,
  showArrow = false,
  isDisabled = false,
  className,
  style,
  children,
}: TooltipProps): React.ReactElement {
  const autoId = React.useId();
  const id = explicitId ?? autoId;
  const ctx = useKgxUi();
  const [isOpen, setIsOpen] = useControllable(controlledOpen, defaultOpen, onOpenChange);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = React.useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  React.useEffect(() => clearTimer, [clearTimer]);

  React.useEffect(() => {
    if (!isOpen) return undefined;
    return ctx.host.subscribeEscape?.(() => setIsOpen(false));
  }, [ctx.host, isOpen, setIsOpen]);

  const openSoon = React.useCallback(() => {
    if (isDisabled) return;
    clearTimer();
    if (delay <= 0) setIsOpen(true);
    else timerRef.current = setTimeout(() => setIsOpen(true), delay);
  }, [clearTimer, delay, isDisabled, setIsOpen]);

  const closeSoon = React.useCallback(() => {
    clearTimer();
    if (closeDelay <= 0) setIsOpen(false);
    else timerRef.current = setTimeout(() => setIsOpen(false), closeDelay);
  }, [clearTimer, closeDelay, setIsOpen]);

  const closeNow = React.useCallback(() => {
    clearTimer();
    setIsOpen(false);
  }, [clearTimer, setIsOpen]);

  return (
    <TooltipContext.Provider
      value={{
        id,
        isOpen,
        placement,
        offset,
        showArrow,
        isDisabled,
        openSoon,
        closeSoon,
        closeNow,
      }}
    >
      <Box
        className={className}
        dataKind="tooltip-root"
        style={composeStyles({ layout: { position: 'relative', display: 'inline-flex' } }, style)}
      >
        {children}
      </Box>
    </TooltipContext.Provider>
  );
}

export function TooltipTrigger({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const tip = React.useContext(TooltipContext);
  return (
    <Box
      ariaDescribedBy={tip?.isOpen ? `${tip.id}-content` : undefined}
      className={className}
      dataKind="tooltip-trigger"
      onPointerEnter={() => tip?.openSoon()}
      onPointerLeave={() => tip?.closeSoon()}
      onFocusCapture={() => tip?.openSoon()}
      onBlurCapture={() => tip?.closeNow()}
      style={composeStyles({ layout: { display: 'inline-flex' } }, style)}
    >
      {children}
    </Box>
  );
}

const TOOLTIP_TAIL_PATH = 'M 0 0 C 3.8 0 6.2 3.2 7.8 5.4 Q 9 6.8 10.2 5.4 C 11.8 3.2 14.2 0 18 0 Z';

export function TooltipArrow({
  placement = 'top',
  className,
  style,
}: {
  readonly placement?: TooltipPlacement;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const fill = resolveColorToCss(theme.color('surfaceElevated'), theme, false);
  const rotateDeg =
    placement === 'bottom' ? 180 : placement === 'left' ? -90 : placement === 'right' ? 90 : 0;
  return (
    <Box
      ariaHidden
      className={className}
      dataKind="tooltip-arrow"
      style={composeStyles(
        {
          layout: { width: px(18), height: px(7), flexShrink: 0 },
          ...(rotateDeg !== 0 ? { transform: { rotateDeg } } : {}),
          pointerEvents: 'none',
        },
        style,
      )}
    >
      <VectorGraphic
        ariaHidden
        viewWidth={18}
        viewHeight={7}
        width={18}
        height={7}
        fill={fill}
        paths={[{ d: TOOLTIP_TAIL_PATH }]}
      />
    </Box>
  );
}

export interface TooltipContentProps {
  readonly placement?: TooltipPlacement;
  readonly offset?: number;
  readonly showArrow?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

export function TooltipContent({
  placement: explicitPlacement,
  offset: explicitOffset,
  showArrow: explicitArrow,
  className,
  style,
  children,
}: TooltipContentProps): React.ReactElement | null {
  const { theme, viewport } = useKgxUi();
  const retro = useRetroLook();
  const rtl = useRtl();
  const tip = React.useContext(TooltipContext);
  if (!tip?.isOpen || tip.isDisabled) return null;
  const placement = explicitPlacement ?? tip.placement;
  const offset = explicitOffset ?? tip.offset;
  const showArrow = explicitArrow ?? tip.showArrow;

  const start = rtl ? { right: px(0) } : { left: px(0) };
  const posStyle: UiStyleSpec['layout'] =
    placement === 'bottom'
      ? { position: 'absolute', inset: { top: px(34 + offset), ...start }, zIndex: 400 }
      : placement === 'left'
        ? { position: 'absolute', inset: { right: px(34 + offset), top: px(0) }, zIndex: 400 }
        : placement === 'right'
          ? { position: 'absolute', inset: { left: px(34 + offset), top: px(0) }, zIndex: 400 }
          : { position: 'absolute', inset: { bottom: px(34 + offset), ...start }, zIndex: 400 };

  return (
    <Box
      id={`${tip.id}-content`}
      role="tooltip"
      className={className}
      dataKind="tooltip-content"
      onPointerEnter={() => tip.openSoon()}
      onPointerLeave={() => tip.closeSoon()}
      style={composeStyles(
        retro
          ? {
              layout: {
                ...posStyle,
                display: 'inline-flex',
                direction: 'column',
                alignItems: 'center',
                padding: insets(retro.kind === 'classic' ? 3 : 5, 8),
                maxWidth: px(280),
              },
              ...retro.tooltipSurface,
            }
          : {
              layout: {
                ...posStyle,
                display: 'inline-flex',
                direction: 'column',
                alignItems: 'center',
                padding: insets(6, 14),
                maxWidth: px(280),
              },
              material: createGlassSurfaceMaterial(theme, {
                variant: 'regular',
                rimPreset: 'none',
                reducedTransparency: viewport.reducedTransparency,
              }),
              corners: corners(999, 'round'),
              typography: {
                size: 12,
                weight: 500,
                color: colorToken('textPrimary'),
                whiteSpace: 'nowrap',
              },
            },
        style,
      )}
    >
      {typeof children === 'string' || typeof children === 'number' ? (
        <Text
          size={retro?.kind === 'classic' ? 11 : 12}
          weight={retro ? 400 : 500}
          style={retro ? { typography: { color: retro.tooltipTextColor } } : undefined}
        >
          {children}
        </Text>
      ) : (
        children
      )}
      {!retro && !viewport.reducedTransparency && (
        <GlassRim preset="pill" radiusPx={14} continuous={false} opacity={0.76} />
      )}
      {showArrow && <TooltipArrow placement={placement} />}
    </Box>
  );
}

export const Tooltip = Object.assign(TooltipRoot, {
  Trigger: TooltipTrigger,
  Content: TooltipContent,
  Arrow: TooltipArrow,
});
