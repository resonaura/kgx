/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  mixColor,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../../styles/sheet.js';
import { useKgxUi } from '../../context.js';
import { Box, Pressable, Row } from '../../elements.js';
import { useSay } from '../../provider/language.js';
export {
  EmptyState,
  EmptyStateContent,
  EmptyStateDescription,
  EmptyStateHeader,
  EmptyStateMedia,
  EmptyStateTitle,
  type EmptyStateProps,
} from './empty-state.js';

interface PressableFeedbackCtx {
  readonly isPressed: boolean;
  readonly isHovered: boolean;
  readonly isDisabled: boolean;
  readonly progress: number;
}

const PressableFeedbackContext = React.createContext<PressableFeedbackCtx>({
  isPressed: false,
  isHovered: false,
  isDisabled: false,
  progress: 0,
});

export interface PressableFeedbackProps {
  readonly id?: string;
  readonly isDisabled?: boolean;
  readonly minimumPressDuration?: number;
  readonly onPress?: () => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly render?: (
    props: PressableFeedbackProps,
    state: PressableFeedbackCtx,
  ) => React.ReactElement;
  readonly children?: React.ReactNode | ((state: PressableFeedbackCtx) => React.ReactNode);
}

function PressableFeedbackRoot(props: PressableFeedbackProps): React.ReactElement {
  const { id, isDisabled = false, onPress, className, style, render, children } = props;
  const [isHovered, setHovered] = React.useState(false);
  const [isPressed, setPressed] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const state: PressableFeedbackCtx = { isPressed, isHovered, isDisabled, progress };
  void setProgress;

  if (render)
    return (
      <PressableFeedbackContext.Provider value={state}>
        {render(props, state)}
      </PressableFeedbackContext.Provider>
    );

  return (
    <PressableFeedbackContext.Provider value={state}>
      <Pressable
        id={id}
        disabled={isDisabled}
        className={className}
        dataKind="pressable-feedback"
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => {
          setHovered(false);
          setPressed(false);
        }}
        onPointerDown={() => setPressed(true)}
        onPointerUp={() => setPressed(false)}
        onActivate={() => {
          if (!isDisabled) onPress?.();
        }}
        style={composeStyles(
          {
            layout: { position: 'relative', overflow: 'hidden' },
            material: new SolidMaterial(transparentColor),
            border: { width: 0, style: 'none', color: transparentColor },
            transform: isPressed && !isDisabled ? { scale: 0.98 } : undefined,
            opacity: isDisabled ? 0.5 : 1,
            transitionMs: 140,
            cursor: isDisabled ? 'default' : 'pointer',
          },
          style,
        )}
      >
        {typeof children === 'function' ? children(state) : children}
      </Pressable>
    </PressableFeedbackContext.Provider>
  );
}

export function PressableFeedbackHighlight({
  hoverOpacity = 0.08,
  pressedOpacity = 0.16,
  className,
  style,
}: {
  readonly hoverOpacity?: number;
  readonly pressedOpacity?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const ctx = React.useContext(PressableFeedbackContext);
  const opacity = ctx.isDisabled
    ? 0
    : ctx.isPressed
      ? pressedOpacity
      : ctx.isHovered
        ? hoverOpacity
        : 0;
  return (
    <Box
      ariaHidden
      className={className}
      dataKind="pressable-feedback-highlight"
      style={composeStyles(
        {
          layout: { position: 'absolute', inset: insets(0) },
          material: new SolidMaterial(colorToken('textPrimary')),
          opacity,
          pointerEvents: 'none',
          transitionMs: 120,
        },
        style,
      )}
    />
  );
}

export function PressableFeedbackRipple({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  return (
    <PressableFeedbackHighlight
      hoverOpacity={0.06}
      pressedOpacity={0.18}
      className={className}
      style={style}
    />
  );
}

export function PressableFeedbackHoldConfirm({
  duration = 900,
  resetOnComplete = false,
  onComplete,
  className,
  style,
  children,
}: {
  readonly duration?: number;
  readonly releaseDuration?: number;
  readonly sweep?: boolean;
  readonly resetOnComplete?: boolean;
  readonly onComplete?: () => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(PressableFeedbackContext);
  const [fillPct, setFillPct] = React.useState(0);
  const doneRef = React.useRef(false);

  React.useEffect(() => {
    if (!ctx.isPressed || ctx.isDisabled) {
      if (!doneRef.current || resetOnComplete) setFillPct(0);
      return undefined;
    }
    doneRef.current = false;
    const start = Date.now();
    const id = setInterval(() => {
      const pctVal = Math.min(100, ((Date.now() - start) / Math.max(100, duration)) * 100);
      setFillPct(pctVal);
      if (pctVal >= 100) {
        clearInterval(id);
        doneRef.current = true;
        onComplete?.();
        if (resetOnComplete) setFillPct(0);
      }
    }, 32);
    return () => clearInterval(id);
  }, [ctx.isDisabled, ctx.isPressed, duration, onComplete, resetOnComplete]);

  return (
    <Box
      ariaHidden
      className={className}
      dataKind="pressable-hold-confirm"
      style={composeStyles(
        {
          layout: {
            position: 'absolute',
            inset: { top: px(0), bottom: px(0), left: px(0) },
            width: pct(fillPct),
          },
          material: new SolidMaterial(mixColor(transparentColor, colorToken('accent'), 0.25)),
          pointerEvents: 'none',
        },
        style,
      )}
    >
      {children}
    </Box>
  );
}

export function PressableFeedbackProgress({
  duration = 1200,
  autoReset = true,
  resetDelay = 600,
  onComplete,
  onReset,
  className,
  style,
}: {
  readonly duration?: number;
  readonly sweep?: boolean;
  readonly autoReset?: boolean;
  readonly resetDelay?: number;
  readonly onComplete?: () => void;
  readonly onReset?: () => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  return (
    <PressableFeedbackHoldConfirm
      duration={duration}
      resetOnComplete={autoReset}
      onComplete={() => {
        onComplete?.();
        if (autoReset && onReset) setTimeout(onReset, resetDelay);
      }}
      className={className}
      style={style}
    />
  );
}

export const PressableFeedback = Object.assign(PressableFeedbackRoot, {
  Highlight: PressableFeedbackHighlight,
  Ripple: PressableFeedbackRipple,
  HoldConfirm: PressableFeedbackHoldConfirm,
  ProgressFeedback: PressableFeedbackProgress,
});

export interface ActionBarProps {
  readonly id?: string;
  readonly isOpen?: boolean;
  readonly isAttached?: boolean;
  readonly orientation?: 'horizontal' | 'vertical';
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function ActionBarRoot({
  id,
  isOpen = true,
  isAttached = false,
  orientation = 'horizontal',
  'aria-label': ownAriaLabel,
  className,
  style,
  children,
}: ActionBarProps): React.ReactElement | null {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Actions');
  const { theme } = useKgxUi();
  if (!isOpen) return null;
  return (
    <Box
      id={id}
      role="toolbar"
      ariaLabel={ariaLabel}
      className={className}
      dataKind="action-bar"
      style={composeStyles(
        {
          layout: {
            display: 'flex',
            direction: orientation === 'vertical' ? 'column' : 'row',
            alignItems: 'center',
            justifyContent: 'between',
            gap: px(12),
            padding: insets(10, 14),
            width: pct(100),
          },
          material: new SolidMaterial(colorToken('surfaceElevated')),
          corners: corners(isAttached ? 0 : theme.palette.radii.panel),
          border: { width: 1, style: 'solid', color: colorToken('border') },
        },
        style,
      )}
    >
      {children}
    </Box>
  );
}

export function ActionBarPrefix({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row align="center" gapPx={8} className={className} style={style}>
      {children}
    </Row>
  );
}

export function ActionBarContent({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row
      align="center"
      gapPx={8}
      className={className}
      style={composeStyles({ layout: { flexGrow: 1 } }, style)}
    >
      {children}
    </Row>
  );
}

export function ActionBarSuffix({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row align="center" gapPx={8} className={className} style={style}>
      {children}
    </Row>
  );
}

export const ActionBar = Object.assign(ActionBarRoot, {
  Prefix: ActionBarPrefix,
  Content: ActionBarContent,
  Suffix: ActionBarSuffix,
});
