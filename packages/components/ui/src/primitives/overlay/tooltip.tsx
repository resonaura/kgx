/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import { useRtl } from '../../adaptive/direction.js';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { useRetroLook } from '../../tokens/retro.js';
import { Box, Text } from '../elements.js';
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

export function TooltipArrow({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  return (
    <Box
      ariaHidden
      className={className}
      dataKind="tooltip-arrow"
      style={composeStyles(
        {
          layout: { width: px(7), height: px(7) },
          material: new SolidMaterial(colorToken('surfaceElevated')),
          transform: { rotateDeg: 45 },
          pointerEvents: 'none',
        },
        style,
      )}
    />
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
  const { theme } = useKgxUi();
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
                padding: insets(6, 10),
                maxWidth: px(280),
              },
              material: new SolidMaterial(colorToken('surfaceElevated')),
              corners: corners(Math.min(10, theme.palette.radii.control)),
              border: { width: 1, style: 'solid', color: colorToken('border') },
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
      {showArrow && <TooltipArrow />}
    </Box>
  );
}

export const Tooltip = Object.assign(TooltipRoot, {
  Trigger: TooltipTrigger,
  Content: TooltipContent,
  Arrow: TooltipArrow,
});
